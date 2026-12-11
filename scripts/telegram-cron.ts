/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Redis } from '@upstash/redis';
import {
  computeTelegramBenchmarkMetrics,
  DEFAULT_TELEGRAM_BOT_TOKEN,
  DEFAULT_TELEGRAM_CHAT_ID,
  evaluateSmartQuotaSchedule,
  getDefaultNotificationConfig,
  NotificationScheduleConfig,
  sendTop2UpcomingToTelegram,
} from '../src/services/telegramNotifications';
import {
  fetchMatchesDirectlyFromEspn,
  hydrateMatchesWithLiveOddsApi,
} from '../src/services/espnDirect';
import {
  enrichMatchesWithEngine,
  evaluateFinishedMatchesAutomatically,
  evaluateSingleSelectionOutcome,
  formatActualResultDetail,
} from '../src/services/api';
import { classifyMarketCategory } from '../src/context/FilterContext';
import { calibrateWeights, DEFAULT_MODEL_WEIGHTS } from '../src/engine/quantitativeModel';
import { DEFAULT_BANKROLL } from '../src/engine/valueBetting';
import { SearchProfile } from '../src/types/football';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const MY_EMAIL = process.env.MY_EMAIL || 'default';
const SCHEDULE_KEY = `${MY_EMAIL}:telegram_schedule`;
const USER_DATA_KEY = `${MY_EMAIL}:user_data`;
const TELEGRAM_HISTORY_KEY = `${MY_EMAIL}:telegram_history`;
const TELEGRAM_METRICS_KEY = `${MY_EMAIL}:telegram_metrics`;

const DEFAULT_CRON_PROFILE: SearchProfile = {
  id: 'profile_default',
  name: 'Estándar Multimercado (Dixon-Coles)',
  isDefault: true,
  minEdge: 3.5,
  minConfidence: 60,
  minOdds: 1.25,
  maxOdds: 5.5,
  selectedLeagues: ['col.1', 'eng.1', 'esp.1', 'uefa.champions', 'ita.1', 'ger.1', 'fra.1', 'uefa.europa', 'eng.2', 'ned.1', 'por.1', 'bra.1', 'arg.1', 'mex.1', 'usa.1', 'uefa.conference', 'copa.libertadores'],
  selectedMarkets: ['1X2', 'DoubleChance', 'OverUnder15', 'OverUnder25', 'OverUnder35', 'BTTS', 'AsianHandicap', 'Corners', 'Cards', 'DNB'],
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

  // 🚨 FILTRO MOVIDO AQUÍ: Revisa la hora ANTES de hacer peticiones y gastar créditos
  const check = evaluateSmartQuotaSchedule(config, 45, new Date());
  if (!check.shouldTrigger && !forceSend) {
    console.log(`[Filtro Inteligente] ${check.reason}`);
    process.exit(0); // Se apaga inmediatamente sin gastar API ni ESPN
  }
  const slotLabel = check.matchedSlot || `${check.localTimeInfo.timeHHMM} (Forzado)`;
  console.log(`[Despertador Activo] Coincidencia: ${slotLabel}. Analizando picks...`);

  // 2. Leer datos del usuario
  let activeProfile: SearchProfile = config.activeProfile || DEFAULT_CRON_PROFILE;
  let bankroll = config.bankroll || DEFAULT_BANKROLL;
  let userData: any = null;
  
  try {
    userData = await redis.get<any>(USER_DATA_KEY);
    if (userData) {
      if (userData.bankroll) bankroll = userData.bankroll;
      if (userData.profiles && Array.isArray(userData.profiles) && userData.profiles.length > 0) {
        const appProfile = userData.profiles.find((p: any) => p.id === 'profile_default') || userData.profiles[0];
        if (appProfile) activeProfile = appProfile;
      }
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Aviso leyendo Upstash (UserData):', err?.message);
  }

  // 3. BUSCAR PARTIDOS, HIDRATAR CUOTAS (ODDS API CON RESPALDO ESPN) Y ENRIQUECER
  const oddsApiKey = process.env.ODDS_API_KEY || config.oddsApiKey || '';
  let rawMatches = await fetchMatchesDirectlyFromEspn('all', oddsApiKey);
  if (oddsApiKey) {
    rawMatches = await hydrateMatchesWithLiveOddsApi(
      rawMatches,
      oddsApiKey,
      false,
      activeProfile.selectedLeagues
    );
  }

  const weights = userData?.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;

  const enrichedMatches = enrichMatchesWithEngine(rawMatches, weights, bankroll, activeProfile.top5Count || 5, activeProfile);

  // 🚨 4. AUDITORÍA FORENSE Y CALIBRACIÓN DE TELEGRAM PRIMERO (Usa exclusivamente la instantánea original pre-partido)
  console.log('[Cloud Cron] Auditando historial de Telegram pendiente...');
  let tgHistory: any[] = [];
  try {
    tgHistory = (await redis.get<any[]>(TELEGRAM_HISTORY_KEY)) || [];
  } catch (err: any) {
    console.warn('[Cloud Cron] Error leyendo telegram_history:', err?.message);
  }

  let updatedTgHistory = tgHistory;
  const calibratedMatchIds = new Set<string>(
    (userData?.records || []).map((r: any) => r.matchId).filter(Boolean)
  );
  const telegramSnapshotMatchIds = new Set<string>(
    tgHistory
      .filter((r: any) => r?.matchId && r.usedFactors && r.predictionSnapshot)
      .map((r: any) => r.matchId)
  );

  if (tgHistory.length > 0) {
    let tgChanged = false;
    let userDataUpdatedByTg = false;

    const matchById = new Map(enrichedMatches.map(m => [m.id, m]));
    const matchByName = new Map(enrichedMatches.map(m => [`${m.homeTeam.name} vs ${m.awayTeam.name}`, m]));
    const historyById = new Map<string, any>((userData?.records || []).map((r: any) => [r.matchId, r]));
    const historyByName = new Map<string, any>((userData?.records || []).map((r: any) => [r.matchName, r]));

    updatedTgHistory = tgHistory.map(tgRecord => {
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
        (resolvedCategory === 'TARJETAS' && (actualCards === undefined || actualCards === null || actualCards === 0)) ||
        (resolvedCategory === 'CORNERS' && (actualCorners === undefined || actualCorners === null || actualCorners === 0));

      if (isMissingData) {
        tgChanged = true;
        return {
          ...tgRecord,
          marketCategory: resolvedCategory,
          status: 'anulado',
          actualResult: 'Datos ESPN incompletos (Anulado)',
          profitOrLoss: 0,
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
      const stake = tgRecord.stake && tgRecord.stake > 0 ? tgRecord.stake : 1500;
      const newProfit = isVoid ? 0 : won ? Math.round(((tgRecord.odds || 1.95) - 1) * stake) : -stake;
      const brierScore =
        !isVoid && typeof tgRecord.modelProb === 'number'
          ? Number(Math.pow(tgRecord.modelProb - (won ? 1 : 0), 2).toFixed(4))
          : tgRecord.brierScore;
      const baselineBrierScore =
        !isVoid && typeof tgRecord.baselineProb === 'number'
          ? Number(Math.pow(tgRecord.baselineProb - (won ? 1 : 0), 2).toFixed(4))
          : tgRecord.baselineBrierScore;

      const formattedResult = formatActualResultDetail(
        tgRecord.pick,
        tgRecord.selectionName,
        `${homeGoals}-${awayGoals}`,
        freshMatch?.matchStats || evalRecord?.matchStats,
        tgRecord.matchName
      );

      // Calibración supervisada ESTRICTA: usa exclusivamente la instantánea original pre-partido
      // (usedFactors + predictionSnapshot) antes de que el evaluador general procese el partido.
      const snap = tgRecord.predictionSnapshot;
      if (
        !isVoid &&
        userData &&
        tgRecord.usedFactors &&
        snap &&
        !calibratedMatchIds.has(tgRecord.matchId)
      ) {
        const actualOutcome: '1' | 'X' | '2' =
          homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';
        const { updatedWeights } = calibrateWeights(
          userData.weights || weights,
          tgRecord.usedFactors,
          {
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
          }
        );
        userData.weights = updatedWeights;
        calibratedMatchIds.add(tgRecord.matchId);
        telegramSnapshotMatchIds.add(tgRecord.matchId);
        userDataUpdatedByTg = true;
      }

      tgChanged = true;
      return {
        ...tgRecord,
        marketCategory: resolvedCategory,
        modelVersion: tgRecord.modelVersion || weights.version || 'v2.6',
        status: newStatus,
        actualResult: formattedResult,
        profitOrLoss: newProfit,
        ...(brierScore !== undefined ? { brierScore } : {}),
        ...(baselineBrierScore !== undefined ? { baselineBrierScore } : {}),
        resolvedAt: new Date().toISOString(),
      };
    });

    if (userDataUpdatedByTg && userData) {
      await redis.set(USER_DATA_KEY, JSON.stringify(userData));
    }

    if (tgChanged) {
      await redis.set(TELEGRAM_HISTORY_KEY, JSON.stringify(updatedTgHistory));
      const benchmark = computeTelegramBenchmarkMetrics(updatedTgHistory);
      await redis.set(TELEGRAM_METRICS_KEY, JSON.stringify(benchmark));
      const o = benchmark.overall;
      console.log(
        `[Cloud Cron] Métricas Telegram (${o.count} resueltos): Acierto=${o.hitRatePct}% | ROI=${o.roiPct}% | Brier=${o.avgBrierScore ?? 'N/A'} | BaseBrier=${o.avgBaselineBrierScore ?? 'N/A'} | Delta=${o.brierDeltaVsBaseline ?? 'N/A'}`
      );
    } else {
      console.log('[Cloud Cron] No hubo cambios en el historial de Telegram pendiente.');
    }
  }

  // 4.5 EVALUAR TERMINADOS GENERALES (Sin recalibrar partidos que ya tienen instantánea de Telegram)
  if (userData) {
    console.log('[Cloud Cron] Evaluando partidos finalizados y actualizando historial...');
    const previousRecords = userData.records || [];
    const currentWeights = userData.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;

    const autoEval = evaluateFinishedMatchesAutomatically(
      enrichedMatches,
      previousRecords,
      currentWeights,
      bankroll,
      activeProfile,
      telegramSnapshotMatchIds
    );

    if (autoEval.newEvaluations.length > 0 || autoEval.newVersionRecord) {
      console.log(`[Cloud Cron] Se evaluaron ${autoEval.newEvaluations.length} partidos nuevos. Guardando en Upstash...`);

      userData.records = [...autoEval.newEvaluations, ...previousRecords];
      userData.weights = autoEval.updatedWeights;

      if (autoEval.newVersionRecord) {
        userData.versions = [autoEval.newVersionRecord, ...(userData.versions || [])];
      }
      if (autoEval.newAuditLogs.length > 0) {
        userData.auditLog = [...autoEval.newAuditLogs, ...(userData.auditLog || [])];
      }

      await redis.set(USER_DATA_KEY, JSON.stringify(userData));
    } else {
      console.log('[Cloud Cron] No hay partidos nuevos terminados para evaluar.');
    }
  }

  // 5. Enviar a Telegram
  const activeWeights = userData?.weights || weights;
  const sendResult = await sendTop2UpcomingToTelegram({
    matches: enrichedMatches,
    activeProfile,
    bankroll,
    config: { ...config, weights: activeWeights },
    slotLabel,
    historicalRecords: userData?.records || [],
    telegramHistory: updatedTgHistory,
  });

  if (!sendResult.ok) {
    console.error('[Telegram Error]', sendResult.error);
    process.exit(1);
  }

  console.log(`[Telegram Éxito] Enviados ${sendResult.sentCount} picks.`);

  // 6. Guardar los NUEVOS picks enviados en la llave de Upstash
  if (sendResult.sentCount > 0 && sendResult.picksSent.length > 0) {
    try {
      const currentHistory = updatedTgHistory.length > 0
        ? updatedTgHistory
        : (await redis.get<any[]>(TELEGRAM_HISTORY_KEY)) || [];

      const newRecords = sendResult.picksSent.map(pick => ({
        id: `tg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        matchId: pick.matchId,
        pick: pick.pick,
        matchName: pick.matchName,
        selectionName: pick.selectionName,
        odds: pick.odds,
        edgePct: pick.edgePct,
        marketCategory: pick.marketCategory,
        modelProb: pick.modelProb,
        ...(pick.baselineProb !== undefined ? { baselineProb: pick.baselineProb } : {}),
        impliedProb: pick.impliedProb,
        modelVersion: pick.modelVersion,
        leagueName: pick.leagueName,
        bookmaker: pick.bookmaker,
        stake: pick.stake,
        date: pick.date,
        usedFactors: pick.usedFactors,
        weightsSnapshot: pick.weightsSnapshot,
        predictionSnapshot: pick.predictionSnapshot,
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