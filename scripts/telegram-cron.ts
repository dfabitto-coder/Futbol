/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Redis } from '@upstash/redis';
import {
  calculateBinaryLogLoss,
  computeTelegramBenchmarkMetrics,
  evaluateSmartQuotaSchedule,
  getDefaultNotificationConfig,
  isNonPnlSecondaryMarket,
  NotificationScheduleConfig,
  PredictionSnapshot,
  sendTop2UpcomingToTelegram,
} from '../src/services/telegramNotifications';
import {
  fetchMatchesDirectlyFromEspn,
  hydrateMatchesWithLiveOddsApi,
  hydrateUpcomingMatchesWithEspnSummary,
} from '../src/services/espnDirect';
import {
  enrichMatchesWithEngine,
  evaluateFinishedMatchesAutomatically,
  evaluateSingleSelectionOutcome,
  formatActualResultDetail,
} from '../src/services/api';
import { classifyMarketCategory } from '../src/context/FilterContext';
import {
  calculateBrierScore,
  calculateLogLoss,
  calibrateWeights,
  DEFAULT_MODEL_WEIGHTS,
  runModelInference,
} from '../src/engine/quantitativeModel';
import { DEFAULT_BANKROLL } from '../src/engine/valueBetting';
import { Match, ModelWeights, QuantitativeFactors, SearchProfile } from '../src/types/football';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const MY_EMAIL = process.env.MY_EMAIL || 'default';
const SCHEDULE_KEY = `${MY_EMAIL}:telegram_schedule`;
const USER_DATA_KEY = `${MY_EMAIL}:user_data`;
const TELEGRAM_HISTORY_KEY = `${MY_EMAIL}:telegram_history`;
const TELEGRAM_METRICS_KEY = `${MY_EMAIL}:telegram_metrics`;
const PRE_MATCH_SNAPSHOTS_KEY = `${MY_EMAIL}:pre_match_snapshots`; // Legado (solo lectura/migración, nunca se borra)
const PRE_MATCH_SNAPSHOTS_INDEX_KEY = `${MY_EMAIL}:pre_match_snapshots:months`;
const getSnapshotMonthKey = (yearMonth: string) => `${MY_EMAIL}:pre_match_snapshots:${yearMonth}`;

function getSnapshotYearMonth(snap: { date?: string; capturedAt?: string }): string {
  for (const raw of [snap.date, snap.capturedAt]) {
    if (!raw) continue;
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      return `${y}-${m}`;
    }
  }
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

const MIN_PROSPECTIVE_SAMPLES = 200;
const MAX_STALE_CHALLENGER_SAMPLES = 400;
const MIN_BRIER_IMPROVEMENT = 0.002;

interface PreMatchMatchSnapshot {
  matchId: string;
  matchName: string;
  leagueId: string;
  leagueName: string;
  date: string;
  capturedAt: string;
  updatedAt: string;
  championVersion: string;
  challengerVersion: string;
  usedFactors: QuantitativeFactors;
  championSnapshot: PredictionSnapshot;
  challengerSnapshot: PredictionSnapshot;
  baselineSnapshot: PredictionSnapshot;
  marketFairProbs?: { p1: number; pX: number; p2: number };
  openingPickOdds?: Record<string, number>;
  closingPickOdds?: Record<string, number>;
  dataAvailability?: Match['dataAvailability'];
  evaluatedOutOfSample?: boolean;
  evaluatedAt?: string;
}

interface ChallengerValidationState {
  startedAt: string;
  sampleCount: number;
  championBrierSum: number;
  challengerBrierSum: number;
  baselineBrierSum: number;
  marketBrierSum: number;
  marketCount: number;
  championLogLossSum: number;
  challengerLogLossSum: number;
  baselineLogLossSum: number;
  marketLogLossSum: number;
  cornersSampleCount: number;
  championCornersSeSum: number;
  challengerCornersSeSum: number;
  baselineCornersSeSum: number;
  cardsSampleCount: number;
  championCardsSeSum: number;
  challengerCardsSeSum: number;
  baselineCardsSeSum: number;
  lastPromotedAt?: string;
  promotionsCount: number;
  lastDecision?: string;
}

function createEmptyValidationState(prev?: Partial<ChallengerValidationState>): ChallengerValidationState {
  return {
    startedAt: new Date().toISOString(),
    sampleCount: 0,
    championBrierSum: 0,
    challengerBrierSum: 0,
    baselineBrierSum: 0,
    marketBrierSum: 0,
    marketCount: 0,
    championLogLossSum: 0,
    challengerLogLossSum: 0,
    baselineLogLossSum: 0,
    marketLogLossSum: 0,
    cornersSampleCount: 0,
    championCornersSeSum: 0,
    challengerCornersSeSum: 0,
    baselineCornersSeSum: 0,
    cardsSampleCount: 0,
    championCardsSeSum: 0,
    challengerCardsSeSum: 0,
    baselineCardsSeSum: 0,
    lastPromotedAt: prev?.lastPromotedAt,
    promotionsCount: prev?.promotionsCount || 0,
    lastDecision: prev?.lastDecision,
  };
}

function buildSnapshotFromInference(
  inf: ReturnType<typeof runModelInference>
): PredictionSnapshot {
  return {
    homeProb: inf.dixonColes.homeProb,
    drawProb: inf.dixonColes.drawProb,
    awayProb: inf.dixonColes.awayProb,
    expectedHomeGoals: inf.lambda,
    expectedAwayGoals: inf.mu,
    over25Prob: inf.dixonColes.over25Prob,
    bttsProb: inf.dixonColes.bttsYesProb,
    expectedCorners: inf.expectedCorners,
    expectedCards: inf.expectedCards,
  };
}

function extractPickOddsMap(match: Match): Record<string, number> {
  const oddsMap: Record<string, number> = {};
  if (!match.marketAnalysis?.oddsAvailable) return oddsMap;
  for (const sig of match.prediction?.allSignals || []) {
    if (sig?.pick && typeof sig.bestOdds === 'number' && sig.bestOdds > 1.01) {
      oddsMap[sig.pick] = sig.bestOdds;
    }
  }
  return oddsMap;
}

function dataRichnessScore(da?: Match['dataAvailability']): number {
  if (!da) return 0;
  return (
    (da.hasStandings ? 1 : 0) +
    (da.hasRecentGames ? 2 : 0) +
    (da.hasLineups ? 3 : 0) +
    (da.hasRealXG ? 2 : 0) +
    (da.hasInjuries ? 2 : 0)
  );
}

const DEFAULT_CRON_PROFILE: SearchProfile = {
  id: 'profile_default',
  name: 'Estándar Multimercado (Dixon-Coles)',
  isDefault: true,
  minEdge: 3.5,
  minConfidence: 60,
  minOdds: 1.25,
  maxOdds: 5.5,
  selectedLeagues: [
    'col.1',
    'eng.1',
    'esp.1',
    'uefa.champions',
    'ita.1',
    'ger.1',
    'fra.1',
    'uefa.europa',
    'eng.2',
    'ned.1',
    'por.1',
    'bra.1',
    'arg.1',
    'mex.1',
    'usa.1',
    'uefa.conference',
    'copa.libertadores',
  ],
  selectedMarkets: [
    '1X2',
    'DoubleChance',
    'OverUnder15',
    'OverUnder25',
    'OverUnder35',
    'BTTS',
    'AsianHandicap',
    'Corners',
    'Cards',
    'DNB',
  ],
  top5Count: 5,
  filterObjective: 'VALUE',
  minProbability: 50,
  weights: DEFAULT_MODEL_WEIGHTS,
  createdAt: '2026-10-19T00:00:00Z',
  updatedAt: '2026-10-19T00:00:00Z',
};

async function runCloudCron() {
  const forceSend = process.env.FORCE_SEND === 'true';

  // 1. Leer configuración de horario
  let config: NotificationScheduleConfig = getDefaultNotificationConfig();
  try {
    const savedConfig = await redis.get<NotificationScheduleConfig>(SCHEDULE_KEY);
    if (savedConfig) config = { ...config, ...savedConfig };
  } catch (err: any) {
    console.warn('[Cloud Cron] Aviso leyendo Upstash (Schedule):', err?.message);
  }

  if (process.env.TELEGRAM_BOT_TOKEN) config.telegramBotToken = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.TELEGRAM_CHAT_ID) config.telegramChatId = process.env.TELEGRAM_CHAT_ID;

  // Verifica si corresponde enviar Telegram/consultar The Odds API; la auditoría y snapshots ESPN corren igual.
  const check = evaluateSmartQuotaSchedule(config, 45, new Date());
  const shouldSend = check.shouldTrigger || forceSend;
  const slotLabel = check.matchedSlot || `${check.localTimeInfo.timeHHMM} (Forzado)`;
  if (shouldSend) {
    console.log(`[Despertador Activo] Coincidencia: ${slotLabel}. Analizando picks...`);
  } else {
    console.log(`[Modo Auditoría] ${check.reason} — Solo ESPN (sin The Odds API ni envío a Telegram).`);
  }

  // 2. Leer datos del usuario
  let activeProfile: SearchProfile = config.activeProfile || DEFAULT_CRON_PROFILE;
  let bankroll = config.bankroll || DEFAULT_BANKROLL;
  let userData: any = null;

  try {
    userData = await redis.get<any>(USER_DATA_KEY);
    if (userData) {
      if (userData.bankroll) bankroll = userData.bankroll;
      if (userData.profiles && Array.isArray(userData.profiles) && userData.profiles.length > 0) {
        const appProfile =
          userData.profiles.find((p: any) => p.id === 'profile_default') || userData.profiles[0];
        if (appProfile) activeProfile = appProfile;
      }
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Aviso leyendo Upstash (UserData):', err?.message);
  }

  if (!userData) {
    userData = {
      weights: activeProfile.weights || DEFAULT_MODEL_WEIGHTS,
      records: [],
      versions: [],
      auditLog: [],
    };
  }

  // Modelo campeón (activo en producción) vs modelo retador (en sombra, solo se promueve si gana fuera de muestra)
  let championWeights: ModelWeights = {
    ...DEFAULT_MODEL_WEIGHTS,
    ...(userData.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS),
  };
  let candidateWeights: ModelWeights = {
    ...championWeights,
    ...(userData.candidateWeights || championWeights),
  };
  let validationState: ChallengerValidationState = {
    ...createEmptyValidationState(),
    ...(userData.challengerValidation || {}),
  };

  // 3. BUSCAR PARTIDOS, HIDRATAR DATOS REALES PRE-PARTIDO (ESPN SUMMARY), CUOTAS Y ENRIQUECER
  const oddsApiKey = shouldSend ? process.env.ODDS_API_KEY || config.oddsApiKey || '' : '';
  let rawMatches = await fetchMatchesDirectlyFromEspn('all', oddsApiKey);
  rawMatches = await hydrateUpcomingMatchesWithEspnSummary(rawMatches, activeProfile.selectedLeagues);
  if (oddsApiKey) {
    rawMatches = await hydrateMatchesWithLiveOddsApi(
      rawMatches,
      oddsApiKey,
      false,
      activeProfile.selectedLeagues
    );
  }

  let enrichedMatches = enrichMatchesWithEngine(
    rawMatches,
    championWeights,
    bankroll,
    activeProfile.top5Count || 5,
    activeProfile
  );

  // =========================================================================
  // 3.5. GUARDAR INSTANTÁNEAS PRE-PARTIDO PROSPECTIVAS (ANTES DEL INICIO)
  // =========================================================================
  const preMatchSnapshots: Record<string, PreMatchMatchSnapshot> = {};
  const knownMonths = new Set<string>();
  const dirtyMonths = new Set<string>();
  let indexChanged = false;

  // 1) Leer clave legada (sin borrarla ni sobrescribirla) para migración sin pérdida
  const legacySnaps: Record<string, PreMatchMatchSnapshot> = {};
  try {
    const savedLegacy = await redis.get<Record<string, PreMatchMatchSnapshot>>(PRE_MATCH_SNAPSHOTS_KEY);
    if (savedLegacy && typeof savedLegacy === 'object') {
      Object.assign(legacySnaps, savedLegacy);
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Error leyendo pre_match_snapshots legado:', err?.message);
  }

  // 2) Leer índice de meses y cargar cada clave mensual
  try {
    const savedMonths = await redis.get<string[]>(PRE_MATCH_SNAPSHOTS_INDEX_KEY);
    if (Array.isArray(savedMonths)) {
      for (const ym of savedMonths) {
        if (typeof ym === 'string' && /^\d{4}-\d{2}$/.test(ym)) {
          knownMonths.add(ym);
        }
      }
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Error leyendo índice mensual de pre_match_snapshots:', err?.message);
  }

  const shardMatchIds = new Set<string>();
  for (const ym of Array.from(knownMonths)) {
    try {
      const shard = await redis.get<Record<string, PreMatchMatchSnapshot>>(getSnapshotMonthKey(ym));
      if (shard && typeof shard === 'object') {
        for (const [id, snap] of Object.entries(shard)) {
          if (snap && typeof snap === 'object') {
            preMatchSnapshots[id] = snap;
            shardMatchIds.add(id);
          }
        }
      }
    } catch (err: any) {
      console.warn(`[Cloud Cron] Error leyendo shard mensual ${ym}:`, err?.message);
    }
  }

  // 3) Incorporar cualquier snapshot legado que aún no esté copiado en su shard mensual
  for (const [id, snap] of Object.entries(legacySnaps)) {
    if (!snap || typeof snap !== 'object') continue;
    if (!shardMatchIds.has(id)) {
      preMatchSnapshots[id] = snap;
      const ym = getSnapshotYearMonth(snap);
      if (!knownMonths.has(ym)) {
        knownMonths.add(ym);
        indexChanged = true;
      }
      dirtyMonths.add(ym);
    }
  }

  const markSnapshotDirty = (snap: PreMatchMatchSnapshot) => {
    const ym = getSnapshotYearMonth(snap);
    if (!knownMonths.has(ym)) {
      knownMonths.add(ym);
      indexChanged = true;
    }
    dirtyMonths.add(ym);
  };

  let userDataChanged = false;
  const nowMs = Date.now();
  const allowedLeaguesSet = new Set(activeProfile.selectedLeagues || []);

  for (const m of enrichedMatches) {
    if (m.status !== 'scheduled') continue;
    if (allowedLeaguesSet.size > 0 && !allowedLeaguesSet.has(m.leagueId)) continue;
    const kickoffMs = new Date(m.date).getTime();
    if (!Number.isFinite(kickoffMs) || kickoffMs <= nowMs) continue;

    const currentPickOdds = extractPickOddsMap(m);
    const ma = m.marketAnalysis;
    const o1 = ma?.pinnacleFairHome && ma.pinnacleFairHome > 1.01 ? ma.pinnacleFairHome : ma?.consensusHome;
    const oX = ma?.pinnacleFairDraw && ma.pinnacleFairDraw > 1.01 ? ma.pinnacleFairDraw : ma?.consensusDraw;
    const o2 = ma?.pinnacleFairAway && ma.pinnacleFairAway > 1.01 ? ma.pinnacleFairAway : ma?.consensusAway;
    let fairProbs: { p1: number; pX: number; p2: number } | undefined;
    if (o1 && oX && o2 && o1 > 1.01 && oX > 1.01 && o2 > 1.01) {
      const r1 = 1 / o1;
      const rX = 1 / oX;
      const r2 = 1 / o2;
      const sum = r1 + rX + r2;
      if (Number.isFinite(sum) && sum > 0) {
        fairProbs = {
          p1: Number((r1 / sum).toFixed(4)),
          pX: Number((rX / sum).toFixed(4)),
          p2: Number((r2 / sum).toFixed(4)),
        };
      }
    }

    const existingSnap = preMatchSnapshots[m.id];
    if (!existingSnap) {
      const challengerInf = runModelInference(m.homeTeam, m.awayTeam, candidateWeights, {
        name: m.refereeName,
        cardsAvg: m.refereeCardsAvg,
      });
      const baselineInf = runModelInference(m.homeTeam, m.awayTeam, DEFAULT_MODEL_WEIGHTS, {
        name: m.refereeName,
        cardsAvg: m.refereeCardsAvg,
      });
      const pred = m.prediction;
      preMatchSnapshots[m.id] = {
        matchId: m.id,
        matchName: `${m.homeTeam.name} vs ${m.awayTeam.name}`,
        leagueId: m.leagueId,
        leagueName: m.leagueName,
        date: m.date,
        capturedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        championVersion: championWeights.version || DEFAULT_MODEL_WEIGHTS.version || 'v2.7.0-prospectivo',
        challengerVersion:
          candidateWeights.version ||
          championWeights.version ||
          DEFAULT_MODEL_WEIGHTS.version ||
          'v2.7.0-prospectivo',
        usedFactors: pred.factors,
        championSnapshot: {
          homeProb: pred.homeProb,
          drawProb: pred.drawProb,
          awayProb: pred.awayProb,
          expectedHomeGoals: pred.expectedHomeGoals,
          expectedAwayGoals: pred.expectedAwayGoals,
          over25Prob: pred.over25Prob,
          bttsProb: pred.bttsProb ?? 0.5,
          expectedCorners: pred.expectedCorners,
          expectedCards: pred.expectedCards,
        },
        challengerSnapshot: buildSnapshotFromInference(challengerInf),
        baselineSnapshot: buildSnapshotFromInference(baselineInf),
        ...(fairProbs ? { marketFairProbs: fairProbs } : {}),
        openingPickOdds: currentPickOdds,
        closingPickOdds: currentPickOdds,
        ...(m.dataAvailability ? { dataAvailability: m.dataAvailability } : {}),
        evaluatedOutOfSample: false,
      };
      markSnapshotDirty(preMatchSnapshots[m.id]);
    } else if (!existingSnap.evaluatedOutOfSample) {
      // Antes del inicio: actualizar cuotas de cierre (para CLV real) y refrescar pronóstico solo si llegaron más datos reales (ej. alineaciones)
      existingSnap.closingPickOdds = { ...(existingSnap.closingPickOdds || {}), ...currentPickOdds };
      if (fairProbs) existingSnap.marketFairProbs = fairProbs;
      if (dataRichnessScore(m.dataAvailability) > dataRichnessScore(existingSnap.dataAvailability)) {
        const challengerInf = runModelInference(m.homeTeam, m.awayTeam, candidateWeights, {
          name: m.refereeName,
          cardsAvg: m.refereeCardsAvg,
        });
        const baselineInf = runModelInference(m.homeTeam, m.awayTeam, DEFAULT_MODEL_WEIGHTS, {
          name: m.refereeName,
          cardsAvg: m.refereeCardsAvg,
        });
        existingSnap.usedFactors = m.prediction.factors;
        existingSnap.championSnapshot = {
          homeProb: m.prediction.homeProb,
          drawProb: m.prediction.drawProb,
          awayProb: m.prediction.awayProb,
          expectedHomeGoals: m.prediction.expectedHomeGoals,
          expectedAwayGoals: m.prediction.expectedAwayGoals,
          over25Prob: m.prediction.over25Prob,
          bttsProb: m.prediction.bttsProb ?? 0.5,
          expectedCorners: m.prediction.expectedCorners,
          expectedCards: m.prediction.expectedCards,
        };
        existingSnap.challengerSnapshot = buildSnapshotFromInference(challengerInf);
        existingSnap.baselineSnapshot = buildSnapshotFromInference(baselineInf);
        existingSnap.dataAvailability = m.dataAvailability;
      }
      existingSnap.updatedAt = new Date().toISOString();
      markSnapshotDirty(existingSnap);
    }
  }

  // =========================================================================
  // 4. VALIDACIÓN PROSPECTIVA FUERA DE MUESTRA (WALK-FORWARD) + COMPUERTA DE PROMOCIÓN
  //    1) Primero mide Champion vs Challenger vs Baseline vs Mercado en partidos futuros no vistos.
  //    2) Después entrena SOLO al Challenger (sombra) con la instantánea pre-partido.
  //    3) Solo despliega (promueve) el Challenger a Champion si gana con muestra suficiente.
  // =========================================================================
  const finishedById = new Map<string, Match>(
    enrichedMatches.filter((m) => m.status === 'finished').map((m) => [m.id, m])
  );
  const shadowTrainedMatchIds = new Set<string>();
  let prospectiveEvaluatedNow = 0;

  for (const snap of Object.values(preMatchSnapshots)) {
    if (snap.evaluatedOutOfSample) {
      shadowTrainedMatchIds.add(snap.matchId);
      continue;
    }
    const finished = finishedById.get(snap.matchId);
    if (!finished || finished.homeScore === undefined || finished.awayScore === undefined) continue;

    const homeGoals = finished.homeScore;
    const awayGoals = finished.awayScore;
    const actualOutcome: '1' | 'X' | '2' =
      homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';
    const realCorners = finished.matchStats?.totalCorners;
    const realCards = finished.matchStats?.totalCards;

    // FASE A: Medición estrictamente fuera de muestra (antes de entrenar con este partido)
    const champProbs = {
      p1: snap.championSnapshot.homeProb,
      pX: snap.championSnapshot.drawProb,
      p2: snap.championSnapshot.awayProb,
    };
    const challProbs = {
      p1: snap.challengerSnapshot.homeProb,
      pX: snap.challengerSnapshot.drawProb,
      p2: snap.challengerSnapshot.awayProb,
    };
    const baseProbs = {
      p1: snap.baselineSnapshot.homeProb,
      pX: snap.baselineSnapshot.drawProb,
      p2: snap.baselineSnapshot.awayProb,
    };

    validationState.sampleCount += 1;
    validationState.championBrierSum += calculateBrierScore(champProbs, actualOutcome);
    validationState.challengerBrierSum += calculateBrierScore(challProbs, actualOutcome);
    validationState.baselineBrierSum += calculateBrierScore(baseProbs, actualOutcome);
    validationState.championLogLossSum += calculateLogLoss(champProbs, actualOutcome);
    validationState.challengerLogLossSum += calculateLogLoss(challProbs, actualOutcome);
    validationState.baselineLogLossSum += calculateLogLoss(baseProbs, actualOutcome);

    if (snap.marketFairProbs) {
      validationState.marketCount += 1;
      validationState.marketBrierSum += calculateBrierScore(snap.marketFairProbs, actualOutcome);
      validationState.marketLogLossSum += calculateLogLoss(snap.marketFairProbs, actualOutcome);
    }

    if (
      realCorners !== undefined &&
      realCorners > 0 &&
      snap.championSnapshot.expectedCorners !== undefined &&
      snap.challengerSnapshot.expectedCorners !== undefined &&
      snap.baselineSnapshot.expectedCorners !== undefined
    ) {
      validationState.cornersSampleCount += 1;
      validationState.championCornersSeSum += Math.pow(
        snap.championSnapshot.expectedCorners - realCorners,
        2
      );
      validationState.challengerCornersSeSum += Math.pow(
        snap.challengerSnapshot.expectedCorners - realCorners,
        2
      );
      validationState.baselineCornersSeSum += Math.pow(
        snap.baselineSnapshot.expectedCorners - realCorners,
        2
      );
    }

    if (
      realCards !== undefined &&
      realCards > 0 &&
      snap.championSnapshot.expectedCards !== undefined &&
      snap.challengerSnapshot.expectedCards !== undefined &&
      snap.baselineSnapshot.expectedCards !== undefined
    ) {
      validationState.cardsSampleCount += 1;
      validationState.championCardsSeSum += Math.pow(snap.championSnapshot.expectedCards - realCards, 2);
      validationState.challengerCardsSeSum += Math.pow(
        snap.challengerSnapshot.expectedCards - realCards,
        2
      );
      validationState.baselineCardsSeSum += Math.pow(snap.baselineSnapshot.expectedCards - realCards, 2);
    }

    // FASE B: Entrenamiento en sombra SOLO del Challenger usando la instantánea pre-partido
    const { updatedWeights: nextCandidate } = calibrateWeights(candidateWeights, snap.usedFactors, {
      actualOutcome,
      homeGoals,
      awayGoals,
      actualCorners: realCorners,
      actualCards: realCards,
      predictedHomeProb: snap.challengerSnapshot.homeProb,
      predictedDrawProb: snap.challengerSnapshot.drawProb,
      predictedAwayProb: snap.challengerSnapshot.awayProb,
      expectedHomeGoals: snap.challengerSnapshot.expectedHomeGoals,
      expectedAwayGoals: snap.challengerSnapshot.expectedAwayGoals,
      predictedOver25Prob: snap.challengerSnapshot.over25Prob,
      predictedBttsProb: snap.challengerSnapshot.bttsProb,
      expectedCorners: snap.challengerSnapshot.expectedCorners,
      expectedCards: snap.challengerSnapshot.expectedCards,
    });
    candidateWeights = nextCandidate;
    snap.evaluatedOutOfSample = true;
    snap.evaluatedAt = new Date().toISOString();
    shadowTrainedMatchIds.add(snap.matchId);
    markSnapshotDirty(snap);
    userDataChanged = true;
    prospectiveEvaluatedNow += 1;
  }

  // FASE C: Compuertas de promoción independientes (Goles/1X2, Córners, Tarjetas)
  let championPromoted = false;

  if (validationState.sampleCount >= MIN_PROSPECTIVE_SAMPLES) {
    const n = validationState.sampleCount;
    const champBrier = validationState.championBrierSum / n;
    const challBrier = validationState.challengerBrierSum / n;
    const baseBrier = validationState.baselineBrierSum / n;
    const champLL = validationState.championLogLossSum / n;
    const challLL = validationState.challengerLogLossSum / n;
    const baseLL = validationState.baselineLogLossSum / n;

    const beatsChampion =
      challBrier < champBrier - MIN_BRIER_IMPROVEMENT && challLL < champLL;
    const beatsBaseline =
      challBrier < baseBrier - MIN_BRIER_IMPROVEMENT && challLL < baseLL;

    if (beatsChampion && beatsBaseline) {
      const preservedCornersCal = championWeights.cornersCalibration;
      const preservedCardsCal = championWeights.cardsCalibration;
      championWeights = {
        ...candidateWeights,
        cornersCalibration: preservedCornersCal,
        cardsCalibration: preservedCardsCal,
        version: `v2.7.p${(validationState.promotionsCount || 0) + 1}`,
      };
      validationState = createEmptyValidationState({
        lastPromotedAt: new Date().toISOString(),
        promotionsCount: (validationState.promotionsCount || 0) + 1,
        lastDecision: `PROMOVIDO 1X2/Goles (n=${n}): Chall Brier=${challBrier.toFixed(4)} vs Champ=${champBrier.toFixed(4)} / Base=${baseBrier.toFixed(4)} | LL=${challLL.toFixed(4)}`,
      });
      userData.versions = [
        {
          version: championWeights.version,
          timestamp: new Date().toISOString(),
          trigger: 'PROSPECTIVE_PROMOTION',
          evaluatedMatchesCount: n,
          reason: validationState.lastDecision,
          deltas: {},
        },
        ...(userData.versions || []),
      ];
      championPromoted = true;
      userDataChanged = true;
      console.log(`[Compuerta Promoción] ✅ ${validationState.lastDecision}`);
    } else if (n >= MAX_STALE_CHALLENGER_SAMPLES) {
      // Si tras 400 partidos futuros el Challenger no supera al Champion y al Baseline, descartarlo y reiniciar
      const resetBase =
        baseBrier + MIN_BRIER_IMPROVEMENT < champBrier ? { ...DEFAULT_MODEL_WEIGHTS } : { ...championWeights };
      candidateWeights = {
        ...resetBase,
        cornersCalibration: candidateWeights.cornersCalibration,
        cardsCalibration: candidateWeights.cardsCalibration,
      };
      validationState = createEmptyValidationState({
        lastPromotedAt: validationState.lastPromotedAt,
        promotionsCount: validationState.promotionsCount,
        lastDecision: `RECHAZADO Challenger (n=${n}): Chall Brier=${challBrier.toFixed(4)} no superó Champ=${champBrier.toFixed(4)} y Base=${baseBrier.toFixed(4)}. Reiniciado.`,
      });
      userDataChanged = true;
      console.log(`[Compuerta Promoción] ⛔ ${validationState.lastDecision}`);
    } else {
      console.log(
        `[Validación Prospectiva] n=${n}/${MIN_PROSPECTIVE_SAMPLES} | Brier Champ=${champBrier.toFixed(4)} Chall=${challBrier.toFixed(4)} Base=${baseBrier.toFixed(4)} | LL Champ=${champLL.toFixed(4)} Chall=${challLL.toFixed(4)}`
      );
    }
  } else if (prospectiveEvaluatedNow > 0) {
    console.log(
      `[Validación Prospectiva] Evaluados +${prospectiveEvaluatedNow} partidos fuera de muestra (acumulado ${validationState.sampleCount}/${MIN_PROSPECTIVE_SAMPLES} para compuerta de promoción).`
    );
  }

  // Compuerta independiente para calibración de CÓRNERS (solo datos reales ESPN)
  if (validationState.cornersSampleCount >= MIN_PROSPECTIVE_SAMPLES) {
    const nc = validationState.cornersSampleCount;
    const champMse = validationState.championCornersSeSum / nc;
    const challMse = validationState.challengerCornersSeSum / nc;
    const baseMse = validationState.baselineCornersSeSum / nc;

    if (challMse < champMse - 0.05 && challMse < baseMse - 0.05 && candidateWeights.cornersCalibration) {
      championWeights = {
        ...championWeights,
        cornersCalibration: { ...candidateWeights.cornersCalibration },
      };
      championPromoted = true;
      console.log(
        `[Compuerta Córners] ✅ Promovida calibración de córners (n=${nc}): MSE Chall=${challMse.toFixed(2)} vs Champ=${champMse.toFixed(2)} / Base=${baseMse.toFixed(2)}`
      );
    } else if (nc >= MAX_STALE_CHALLENGER_SAMPLES) {
      candidateWeights = {
        ...candidateWeights,
        cornersCalibration: championWeights.cornersCalibration
          ? { ...championWeights.cornersCalibration }
          : DEFAULT_MODEL_WEIGHTS.cornersCalibration,
      };
    }
    if (challMse < champMse - 0.05 && challMse < baseMse - 0.05 || nc >= MAX_STALE_CHALLENGER_SAMPLES) {
      validationState.cornersSampleCount = 0;
      validationState.championCornersSeSum = 0;
      validationState.challengerCornersSeSum = 0;
      validationState.baselineCornersSeSum = 0;
      userDataChanged = true;
    }
  }

  // Compuerta independiente para calibración de TARJETAS (solo datos reales ESPN)
  if (validationState.cardsSampleCount >= MIN_PROSPECTIVE_SAMPLES) {
    const nk = validationState.cardsSampleCount;
    const champMse = validationState.championCardsSeSum / nk;
    const challMse = validationState.challengerCardsSeSum / nk;
    const baseMse = validationState.baselineCardsSeSum / nk;

    if (challMse < champMse - 0.02 && challMse < baseMse - 0.02 && candidateWeights.cardsCalibration) {
      championWeights = {
        ...championWeights,
        cardsCalibration: { ...candidateWeights.cardsCalibration },
      };
      championPromoted = true;
      console.log(
        `[Compuerta Tarjetas] ✅ Promovida calibración de tarjetas (n=${nk}): MSE Chall=${challMse.toFixed(2)} vs Champ=${champMse.toFixed(2)} / Base=${baseMse.toFixed(2)}`
      );
    } else if (nk >= MAX_STALE_CHALLENGER_SAMPLES) {
      candidateWeights = {
        ...candidateWeights,
        cardsCalibration: championWeights.cardsCalibration
          ? { ...championWeights.cardsCalibration }
          : DEFAULT_MODEL_WEIGHTS.cardsCalibration,
      };
    }
    if (challMse < champMse - 0.02 && challMse < baseMse - 0.02 || nk >= MAX_STALE_CHALLENGER_SAMPLES) {
      validationState.cardsSampleCount = 0;
      validationState.championCardsSeSum = 0;
      validationState.challengerCardsSeSum = 0;
      validationState.baselineCardsSeSum = 0;
      userDataChanged = true;
    }
  }

  // Las predicciones pre-partido se conservan de forma permanente en claves por mes (sin borrar la clave legada).
  if (dirtyMonths.size > 0) {
    const byMonth = new Map<string, Record<string, PreMatchMatchSnapshot>>();
    for (const ym of dirtyMonths) byMonth.set(ym, {});
    for (const [id, snap] of Object.entries(preMatchSnapshots)) {
      const ym = getSnapshotYearMonth(snap);
      const bucket = byMonth.get(ym);
      if (bucket) bucket[id] = snap;
    }
    for (const [ym, shard] of byMonth.entries()) {
      await redis.set(getSnapshotMonthKey(ym), JSON.stringify(shard));
    }
  }
  if (indexChanged || dirtyMonths.size > 0) {
    await redis.set(PRE_MATCH_SNAPSHOTS_INDEX_KEY, JSON.stringify(Array.from(knownMonths).sort()));
  }

  // =========================================================================
  // 4.2. AUDITORÍA FORENSE DEL HISTORIAL DE TELEGRAM (BRIER, LOG-LOSS, CLV, LIGA)
  // =========================================================================
  console.log('[Cloud Cron] Auditando historial de Telegram pendiente...');
  let tgHistory: any[] = [];
  try {
    tgHistory = (await redis.get<any[]>(TELEGRAM_HISTORY_KEY)) || [];
  } catch (err: any) {
    console.warn('[Cloud Cron] Error leyendo telegram_history:', err?.message);
  }

  let updatedTgHistory = tgHistory;
  if (tgHistory.length > 0) {
    let tgChanged = false;

    const matchById = new Map(enrichedMatches.map((m) => [m.id, m]));
    const matchByName = new Map(
      enrichedMatches.map((m) => [`${m.homeTeam.name} vs ${m.awayTeam.name}`, m])
    );
    const historyById = new Map<string, any>((userData?.records || []).map((r: any) => [r.matchId, r]));
    const historyByName = new Map<string, any>((userData?.records || []).map((r: any) => [r.matchName, r]));

    updatedTgHistory = tgHistory.map((tgRecord) => {
      if (tgRecord.status !== 'pendiente') return tgRecord;

      const freshMatch = matchById.get(tgRecord.matchId) || matchByName.get(tgRecord.matchName);
      const evalRecord = historyById.get(tgRecord.matchId) || historyByName.get(tgRecord.matchName);

      let homeGoals: number;
      let awayGoals: number;
      let actualCorners: number | undefined;
      let actualCards: number | undefined;

      if (freshMatch && freshMatch.status === 'finished') {
        homeGoals = freshMatch.homeScore ?? 0;
        awayGoals = freshMatch.awayScore ?? 0;
        actualCorners = freshMatch.matchStats?.totalCorners;
        actualCards = freshMatch.matchStats?.totalCards;
      } else if (evalRecord && evalRecord.matchStats) {
        homeGoals = evalRecord.matchStats.homeGoals ?? 0;
        awayGoals = evalRecord.matchStats.awayGoals ?? 0;
        actualCorners = evalRecord.matchStats.totalCorners;
        actualCards = evalRecord.matchStats.totalCards;
      } else {
        return tgRecord;
      }

      const resolvedCategory =
        tgRecord.marketCategory && tgRecord.marketCategory !== 'OTROS' && tgRecord.marketCategory !== 'OTRO'
          ? tgRecord.marketCategory
          : classifyMarketCategory(tgRecord.pick || '', tgRecord.selectionName || '');

      const isMissingData =
        (resolvedCategory === 'TARJETAS' &&
          (actualCards === undefined || actualCards === null || actualCards === 0)) ||
        (resolvedCategory === 'CORNERS' &&
          (actualCorners === undefined || actualCorners === null || actualCorners === 0));

      const isSecondaryNoPnl = isNonPnlSecondaryMarket(resolvedCategory);

      if (isMissingData) {
        tgChanged = true;
        const { profitOrLoss: _dropPnl, ...rest } = tgRecord;
        void _dropPnl;
        return {
          ...rest,
          marketCategory: resolvedCategory,
          status: 'anulado',
          actualResult: 'Datos ESPN incompletos (Anulado)',
          resolvedAt: new Date().toISOString(),
        };
      }

      const { won, isVoid } = evaluateSingleSelectionOutcome(
        tgRecord.pick,
        tgRecord.selectionName,
        tgRecord.matchName,
        homeGoals,
        awayGoals,
        actualCorners,
        actualCards
      );

      const newStatus = isVoid ? 'anulado' : won ? 'ganado' : 'perdido';
      const hasValidOdd =
        !isSecondaryNoPnl &&
        !tgRecord.noOddsMode &&
        typeof tgRecord.odds === 'number' &&
        Number.isFinite(tgRecord.odds) &&
        tgRecord.odds > 1.01;
      const stake = hasValidOdd && tgRecord.stake && tgRecord.stake > 0 ? tgRecord.stake : 0;
      const newProfit: number | undefined = !hasValidOdd
        ? undefined
        : isVoid || stake <= 0
        ? 0
        : won
        ? Math.round((tgRecord.odds - 1) * stake)
        : -stake;

      const marketProb =
        !isSecondaryNoPnl &&
        typeof tgRecord.marketFairProb === 'number' &&
        tgRecord.marketFairProb > 0 &&
        tgRecord.marketFairProb < 1
          ? tgRecord.marketFairProb
          : undefined;

      const brierScore =
        !isVoid && typeof tgRecord.modelProb === 'number'
          ? Number(Math.pow(tgRecord.modelProb - (won ? 1 : 0), 2).toFixed(4))
          : tgRecord.brierScore;
      const baselineBrierScore =
        !isVoid && typeof tgRecord.baselineProb === 'number'
          ? Number(Math.pow(tgRecord.baselineProb - (won ? 1 : 0), 2).toFixed(4))
          : tgRecord.baselineBrierScore;
      const marketBrierScore =
        !isVoid && marketProb !== undefined
          ? Number(Math.pow(marketProb - (won ? 1 : 0), 2).toFixed(4))
          : undefined;

      const logLoss =
        !isVoid && typeof tgRecord.modelProb === 'number'
          ? calculateBinaryLogLoss(tgRecord.modelProb, won)
          : tgRecord.logLoss;
      const baselineLogLoss =
        !isVoid && typeof tgRecord.baselineProb === 'number'
          ? calculateBinaryLogLoss(tgRecord.baselineProb, won)
          : tgRecord.baselineLogLoss;
      const marketLogLoss =
        !isVoid && marketProb !== undefined
          ? calculateBinaryLogLoss(marketProb, won)
          : undefined;

      // CLV real solo si existe cuota real y cierre observado (nunca en modo "sin cuota" ni córners/tarjetas)
      const preSnap = preMatchSnapshots[tgRecord.matchId];
      const closingOdds = !isSecondaryNoPnl && !tgRecord.noOddsMode ? preSnap?.closingPickOdds?.[tgRecord.pick] : undefined;
      const clvPct =
        !isVoid &&
        hasValidOdd &&
        typeof closingOdds === 'number' &&
        closingOdds > 1.01
          ? Number((((tgRecord.odds / closingOdds) - 1) * 100).toFixed(2))
          : !isSecondaryNoPnl && !tgRecord.noOddsMode
          ? tgRecord.clvPct
          : undefined;

      const formattedResult = formatActualResultDetail(
        tgRecord.pick,
        tgRecord.selectionName,
        `${homeGoals}-${awayGoals}`,
        freshMatch?.matchStats || evalRecord?.matchStats,
        tgRecord.matchName
      );

      // Si este partido no pasó por pre_match_snapshots pero tiene instantánea pre-partido en Telegram,
      // entrenar SOLO al Challenger en sombra (nunca modificar Champion sin compuerta de promoción).
      const snap = tgRecord.predictionSnapshot;
      if (!isVoid && tgRecord.usedFactors && snap && !shadowTrainedMatchIds.has(tgRecord.matchId)) {
        const actualOutcome: '1' | 'X' | '2' =
          homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';
        const { updatedWeights: nextCand } = calibrateWeights(candidateWeights, tgRecord.usedFactors, {
          actualOutcome,
          homeGoals,
          awayGoals,
          actualCorners,
          actualCards,
          predictedHomeProb: snap.homeProb,
          predictedDrawProb: snap.drawProb,
          predictedAwayProb: snap.awayProb,
          expectedHomeGoals: snap.expectedHomeGoals,
          expectedAwayGoals: snap.expectedAwayGoals,
          predictedOver25Prob: snap.over25Prob,
          predictedBttsProb: snap.bttsProb,
          expectedCorners: snap.expectedCorners,
          expectedCards: snap.expectedCards,
        });
        candidateWeights = nextCand;
        shadowTrainedMatchIds.add(tgRecord.matchId);
        userDataChanged = true;
      }

      tgChanged = true;
      const { profitOrLoss: _prevPnl, ...baseTgRecord } = tgRecord;
      void _prevPnl;
      return {
        ...baseTgRecord,
        marketCategory: resolvedCategory,
        modelVersion: tgRecord.modelVersion || championWeights.version || DEFAULT_MODEL_WEIGHTS.version,
        status: newStatus,
        actualResult: formattedResult,
        ...(newProfit !== undefined ? { profitOrLoss: newProfit } : {}),
        ...(brierScore !== undefined ? { brierScore } : {}),
        ...(baselineBrierScore !== undefined ? { baselineBrierScore } : {}),
        ...(marketBrierScore !== undefined ? { marketBrierScore } : {}),
        ...(logLoss !== undefined ? { logLoss } : {}),
        ...(baselineLogLoss !== undefined ? { baselineLogLoss } : {}),
        ...(marketLogLoss !== undefined ? { marketLogLoss } : {}),
        ...(closingOdds !== undefined ? { closingOdds } : {}),
        ...(clvPct !== undefined ? { clvPct } : {}),
        resolvedAt: new Date().toISOString(),
      };
    });

    if (tgChanged) {
      await redis.set(TELEGRAM_HISTORY_KEY, JSON.stringify(updatedTgHistory));
      const benchmark = computeTelegramBenchmarkMetrics(updatedTgHistory);
      await redis.set(TELEGRAM_METRICS_KEY, JSON.stringify(benchmark));
      const o = benchmark.overall;
      console.log(
        `[Cloud Cron] Métricas Telegram (${o.count} resueltos): Acierto=${o.hitRatePct}% | ROI=${o.roiPct}% | Brier=${o.avgBrierScore ?? 'N/A'} (vsBase=${o.brierDeltaVsBaseline ?? 'N/A'}, vsMkt=${o.brierDeltaVsMarket ?? 'N/A'}) | LogLoss=${o.avgLogLoss ?? 'N/A'} | CLV=${o.avgClvPct ?? 'N/A'}%`
      );
    } else {
      console.log('[Cloud Cron] No hubo cambios en el historial de Telegram pendiente.');
    }
  }

  // 4.5 EVALUAR TERMINADOS PARA HISTORIAL DE LA APP (Solo predicciones guardadas antes del partido)
  const previousRecords = userData.records || [];
  const autoEval = evaluateFinishedMatchesAutomatically(
    enrichedMatches,
    previousRecords,
    championWeights,
    bankroll,
    activeProfile,
    undefined,
    preMatchSnapshots
  );

  if (autoEval.newEvaluations.length > 0) {
    console.log(
      `[Cloud Cron] Se registraron ${autoEval.newEvaluations.length} partidos terminados en historial.`
    );
    userData.records = [...autoEval.newEvaluations, ...previousRecords];
    userDataChanged = true;
  }

  if (userDataChanged) {
    userData.weights = championWeights;
    userData.candidateWeights = candidateWeights;
    userData.challengerValidation = validationState;
    await redis.set(USER_DATA_KEY, JSON.stringify(userData));
  }

  if (!shouldSend) {
    console.log('[Modo Auditoría] Snapshots, Challenger e historial actualizados sin envío ni gasto de The Odds API.');
    process.exit(0);
  }

  // Si hubo promoción de pesos en este ciclo, re-enriquecer antes de elegir los picks de Telegram
  if (championPromoted) {
    enrichedMatches = enrichMatchesWithEngine(
      rawMatches,
      championWeights,
      bankroll,
      activeProfile.top5Count || 5,
      activeProfile
    );
  }

  // 5. Enviar a Telegram
  const sendResult = await sendTop2UpcomingToTelegram({
    matches: enrichedMatches,
    activeProfile,
    bankroll,
    config: { ...config, weights: championWeights },
    slotLabel,
    historicalRecords: userData?.records || [],
    telegramHistory: updatedTgHistory,
    candidateWeights,
  });

  if (!sendResult.ok) {
    console.error('[Telegram Error]', sendResult.error);
    process.exit(1);
  }

  console.log(`[Telegram Éxito] Enviados ${sendResult.sentCount} picks.`);

  // 6. Guardar los NUEVOS picks enviados en la llave de Upstash
  if (sendResult.sentCount > 0 && sendResult.picksSent.length > 0) {
    try {
      const currentHistory =
        updatedTgHistory.length > 0
          ? updatedTgHistory
          : (await redis.get<any[]>(TELEGRAM_HISTORY_KEY)) || [];

      const newRecords = sendResult.picksSent.map((pick) => ({
        id: `tg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        matchId: pick.matchId,
        pick: pick.pick,
        matchName: pick.matchName,
        selectionName: pick.selectionName,
        ...(pick.odds !== undefined ? { odds: pick.odds } : {}),
        ...(pick.edgePct !== undefined ? { edgePct: pick.edgePct } : {}),
        ...(pick.noOddsMode ? { noOddsMode: true } : {}),
        ...(pick.minOdds !== undefined ? { minOdds: pick.minOdds } : {}),
        ...(pick.marketLine ? { marketLine: pick.marketLine } : {}),
        marketCategory: pick.marketCategory,
        modelProb: pick.modelProb,
        ...(pick.baselineProb !== undefined ? { baselineProb: pick.baselineProb } : {}),
        ...(pick.candidateProb !== undefined ? { candidateProb: pick.candidateProb } : {}),
        ...(pick.impliedProb !== undefined ? { impliedProb: pick.impliedProb } : {}),
        ...(pick.marketFairProb !== undefined ? { marketFairProb: pick.marketFairProb } : {}),
        ...(pick.clvEstimatedPct !== undefined ? { clvEstimatedPct: pick.clvEstimatedPct } : {}),
        modelVersion: pick.modelVersion,
        leagueName: pick.leagueName,
        ...(pick.bookmaker !== undefined ? { bookmaker: pick.bookmaker } : {}),
        ...(pick.stake !== undefined ? { stake: pick.stake } : {}),
        date: pick.date,
        usedFactors: pick.usedFactors,
        weightsSnapshot: pick.weightsSnapshot,
        predictionSnapshot: pick.predictionSnapshot,
        ...(pick.dataAvailability ? { dataAvailability: pick.dataAvailability } : {}),
        sentAt: new Date().toISOString(),
        status: 'pendiente',
      }));

      await redis.set(TELEGRAM_HISTORY_KEY, JSON.stringify([...newRecords, ...currentHistory]));
      console.log(`[Cloud Cron] Guardados ${newRecords.length} picks nuevos en telegram_history.`);
    } catch (err: any) {
      console.warn('[Cloud Cron] Error guardando telegram_history:', err?.message);
    }
  }

  // 7. Guardar registro de envío
  if (check.slotDedupeKey) {
    config.lastSentMap = { ...(config.lastSentMap || {}), [check.slotDedupeKey]: new Date().toISOString() };
    await redis.set(SCHEDULE_KEY, JSON.stringify(config));
  }

  process.exit(0);
}

runCloudCron().catch((err) => {
  console.error('[Fatal Cloud Cron Error]:', err);
  process.exit(1);
});