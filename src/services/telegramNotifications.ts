/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BankrollSettings,
  BetPick,
  FilterObjective,
  Match,
  ModelWeights,
  QuantitativeFactors,
  SearchProfile,
  ValueEdgeSignal,
} from '../types/football';
import {
  classifyMarketCategory,
  getDynamicTrafficLight,
  getFilteredMatchSignals,
  getRiskEquivalenceKey,
  MarketCategory,
} from '../context/FilterContext';
import { DEFAULT_MODEL_WEIGHTS, runModelInference } from '../engine/quantitativeModel';

export interface NotificationScheduleConfig {
  enabled: boolean;
  timesPerDay: 1 | 2 | 3 | 4 | 5;
  schedules: string[]; // e.g. ["10:00", "16:00", "22:00"]
  timezone: string; // e.g. "America/Bogota"
  telegramChatId: string;
  telegramBotToken: string;
  lastSentMap?: Record<string, string>; // key: "YYYY-MM-DD_HH:mm" -> ISO timestamp
  lastExecutionLog?: {
    timestamp: string;
    status: 'sent' | 'skipped_quota_filter' | 'no_picks' | 'error';
    message: string;
    slot?: string;
  };
  activeProfile?: SearchProfile;
  bankroll?: BankrollSettings;
  weights?: ModelWeights;
  oddsApiKey?: string;
  updatedAt: string;
}

export const DEFAULT_TELEGRAM_CHAT_ID = '5768108940';
export const DEFAULT_TELEGRAM_BOT_TOKEN = '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI';

export const COUNTRY_TIMEZONES: Array<{ label: string; tz: string; flag: string }> = [
  { label: 'Colombia / Perú / Ecuador (UTC-5)', tz: 'America/Bogota', flag: '🇨🇴' },
  { label: 'México (CDMX) (UTC-6)', tz: 'America/Mexico_City', flag: '🇲🇽' },
  { label: 'Argentina / Chile / Uruguay (UTC-3)', tz: 'America/Argentina/Buenos_Aires', flag: '🇦🇷' },
  { label: 'Venezuela / Bolivia / Miami (UTC-4)', tz: 'America/Caracas', flag: '🇻🇪' },
  { label: 'España / Europa Central (CET)', tz: 'Europe/Madrid', flag: '🇪🇸' },
  { label: 'Estados Unidos Este (NY/Miami)', tz: 'America/New_York', flag: '🇺🇸' },
  { label: 'Estados Unidos Pacífico (LA)', tz: 'America/Los_Angeles', flag: '🇺🇸' },
];

export function extractTelegramBotToken(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return DEFAULT_TELEGRAM_BOT_TOKEN;

  const urlMatch = trimmed.match(/\/bot([0-9]+:[a-zA-Z0-9_-]+)/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (trimmed.toLowerCase().startsWith('bot') && /^bot[0-9]+:[a-zA-Z0-9_-]+$/i.test(trimmed)) {
    return trimmed.slice(3);
  }

  return trimmed;
}

export function getDefaultNotificationConfig(): NotificationScheduleConfig {
  let detectedTz = 'America/Bogota';
  try {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (browserTz && COUNTRY_TIMEZONES.some((c) => c.tz === browserTz)) {
      detectedTz = browserTz;
    }
  } catch {}

  return {
    enabled: true,
    timesPerDay: 3,
    schedules: ['10:00', '16:00', '22:00'],
    timezone: detectedTz,
    telegramChatId: DEFAULT_TELEGRAM_CHAT_ID,
    telegramBotToken: DEFAULT_TELEGRAM_BOT_TOKEN,
    lastSentMap: {},
    updatedAt: new Date().toISOString(),
  };
}

export function getLocalTimeInTimezone(
  timezone: string,
  referenceDate: Date = new Date()
): {
  dateKey: string; // YYYY-MM-DD
  timeHHMM: string; // HH:mm
  hour: number;
  minute: number;
  totalMinutes: number;
  formattedDateTime: string;
} {
  const safeTz = timezone || 'America/Bogota';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(referenceDate);

    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }

    const year = map.year || '2026';
    const month = map.month || '01';
    const day = map.day || '01';
    let hourNum = parseInt(map.hour || '0', 10);
    if (hourNum === 24) hourNum = 0;
    const minNum = parseInt(map.minute || '0', 10);

    const hh = String(hourNum).padStart(2, '0');
    const mm = String(minNum).padStart(2, '0');

    return {
      dateKey: `${year}-${month}-${day}`,
      timeHHMM: `${hh}:${mm}`,
      hour: hourNum,
      minute: minNum,
      totalMinutes: hourNum * 60 + minNum,
      formattedDateTime: `${year}-${month}-${day} ${hh}:${mm} (${safeTz})`,
    };
  } catch {
    const year = referenceDate.getUTCFullYear();
    const month = String(referenceDate.getUTCMonth() + 1).padStart(2, '0');
    const day = String(referenceDate.getUTCDate()).padStart(2, '0');
    const hourNum = referenceDate.getUTCHours();
    const minNum = referenceDate.getUTCMinutes();
    const hh = String(hourNum).padStart(2, '0');
    const mm = String(minNum).padStart(2, '0');
    return {
      dateKey: `${year}-${month}-${day}`,
      timeHHMM: `${hh}:${mm}`,
      hour: hourNum,
      minute: minNum,
      totalMinutes: hourNum * 60 + minNum,
      formattedDateTime: `${year}-${month}-${day} ${hh}:${mm} (UTC)`,
    };
  }
}

export function evaluateSmartQuotaSchedule(
  config: NotificationScheduleConfig,
  windowMinutes: number = 10,
  now: Date = new Date()
): {
  shouldTrigger: boolean;
  matchedSlot: string | null;
  slotDedupeKey: string | null;
  localTimeInfo: ReturnType<typeof getLocalTimeInTimezone>;
  reason: string;
} {
  const localTimeInfo = getLocalTimeInTimezone(config.timezone || 'America/Bogota', now);

  if (!config.enabled) {
    return {
      shouldTrigger: false,
      matchedSlot: null,
      slotDedupeKey: null,
      localTimeInfo,
      reason: 'Notificaciones desactivadas por el usuario.',
    };
  }

  const activeSchedules = (config.schedules || []).slice(0, config.timesPerDay || 3);
  if (activeSchedules.length === 0) {
    return {
      shouldTrigger: false,
      matchedSlot: null,
      slotDedupeKey: null,
      localTimeInfo,
      reason: 'Sin horarios configurados.',
    };
  }

  const lastSentMap = config.lastSentMap || {};

  for (const rawSlot of activeSchedules) {
    const cleanSlot = (rawSlot || '').trim();
    const match = cleanSlot.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) continue;

    const slotHour = parseInt(match[1], 10);
    const slotMin = parseInt(match[2], 10);
    if (isNaN(slotHour) || isNaN(slotMin)) continue;

    const normalizedSlot = `${String(slotHour).padStart(2, '0')}:${String(slotMin).padStart(2, '0')}`;
    const slotTotalMinutes = slotHour * 60 + slotMin;
    const diff = localTimeInfo.totalMinutes - slotTotalMinutes;

    if (diff >= 0 && diff < windowMinutes) {
      const dedupeKey = `${localTimeInfo.dateKey}_${normalizedSlot}`;
      if (lastSentMap[dedupeKey]) {
        return {
          shouldTrigger: false,
          matchedSlot: normalizedSlot,
          slotDedupeKey: dedupeKey,
          localTimeInfo,
          reason: `El horario ${normalizedSlot} (${localTimeInfo.dateKey}) ya fue enviado hoy (${lastSentMap[dedupeKey]}).`,
        };
      }

      return {
        shouldTrigger: true,
        matchedSlot: normalizedSlot,
        slotDedupeKey: dedupeKey,
        localTimeInfo,
        reason: `Hora programada alcanzada: ${normalizedSlot} (Actual: ${localTimeInfo.timeHHMM} en ${config.timezone}).`,
      };
    }
  }

  return {
    shouldTrigger: false,
    matchedSlot: null,
    slotDedupeKey: null,
    localTimeInfo,
    reason: `Filtro inteligente: Hora actual ${localTimeInfo.timeHHMM} (${config.timezone}) no coincide con horarios [${activeSchedules.join(', ')}]. Apagado en <1s sin gastar API.`,
  };
}

const isCoreMarketForTopValor = (pick: string): boolean => {
  return (
    ['1', 'X', '2', '1X', 'X2', '12', 'DNB_1', 'DNB_2', 'CleanSheet_Home', 'CleanSheet_Away', 'BTTS_Over2.5'].includes(pick) ||
    ['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(pick) ||
    ['BTTS_Yes', 'BTTS_No'].includes(pick) ||
    ['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(pick) ||
    pick.startsWith('Corners_') ||
    pick.startsWith('Cards_')
  );
};

export function selectTopUpcomingValuePicks(
  matches: Match[],
  activeProfile: SearchProfile,
  limitCount: number = 2,
  nowMs: number = Date.now()
): Array<{ match: Match; signal: ValueEdgeSignal }> {
  const currentObjective: FilterObjective = activeProfile.filterObjective || 'VALUE';
  const allCandidates: Array<{ match: Match; signal: ValueEdgeSignal }> = [];

  // Obtenemos la fecha de HOY en Bogotá
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

  for (const m of matches) {
    // Strictly only matches that have NOT started yet
    if (m.status !== 'scheduled') continue;
    const kickoffMs = new Date(m.date).getTime();
    if (!isNaN(kickoffMs) && kickoffMs <= nowMs) continue;

    // 🚨 CANDADO: Solo partidos de HOY
    const matchDateStr = new Date(m.date).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    if (matchDateStr !== todayStr) continue;

    if (
      Array.isArray(activeProfile.selectedLeagues) &&
      activeProfile.selectedLeagues.length > 0 &&
      !activeProfile.selectedLeagues.includes(m.leagueId)
    ) {
      continue;
    }

    // Sin cuota real válida no se recomienda ninguna apuesta
    if (!m.marketAnalysis?.oddsAvailable || !Array.isArray(m.odds) || m.odds.length === 0) {
      continue;
    }

    const validSignals = getFilteredMatchSignals(m, activeProfile);
    for (const sig of validSignals) {
      if (!isCoreMarketForTopValor(sig.pick)) continue;
      if (!Number.isFinite(sig.bestOdds) || sig.bestOdds <= 1.01) continue;
      allCandidates.push({ match: m, signal: sig });
    }
  }

  allCandidates.sort((a, b) => {
    if (currentObjective === 'PROBABILITY') {
      if (b.signal.modelProb !== a.signal.modelProb) {
        return b.signal.modelProb - a.signal.modelProb;
      }
      return b.signal.edgePct - a.signal.edgePct;
    } else {
      if (b.signal.edgePct !== a.signal.edgePct) {
        return b.signal.edgePct - a.signal.edgePct;
      }
      return b.signal.bestOdds - a.signal.bestOdds;
    }
  });

  return allCandidates.slice(0, limitCount);
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatStakeAmount(amount: number, currency: string = 'COP'): string {
  if (!amount || amount <= 0) return '0.0 u (Sin monto)';
  if (currency === 'COP' || currency === '$') {
    return `COP $${Math.round(amount).toLocaleString('es-CO')}`;
  }
  return `${currency} ${amount.toFixed(2)}`;
}

export function formatIndividualPickTelegramMessage(params: {
  match: Match;
  signal: ValueEdgeSignal;
  rank: number;
  totalPicks: number;
  activeProfile: SearchProfile;
  bankroll?: BankrollSettings;
  timezone: string;
  slotLabel?: string;
}): string {
  const { match, signal: sig, rank, totalPicks, activeProfile, bankroll, timezone, slotLabel } = params;
  const minEdge = activeProfile.minEdge ?? 3.5;
  const tl = getDynamicTrafficLight(sig.edgePct, sig.modelProb, minEdge, sig.isAnomalousEdge);

  const engineLabel =
    sig.modelEngine === 'POISSON_CORNERS_10G'
      ? '🚩 Poisson Córners (Últ. 10 ESPN)'
      : sig.modelEngine === 'NEG_BINOMIAL_CARDS_REF'
      ? '🟨 Binomial Negativa (Árbitro + Faltas)'
      : '⚽ Dixon-Coles & Matriz de Poisson';

  let kickoffStr = match.date;
  try {
    const dt = new Date(match.date);
    kickoffStr = new Intl.DateTimeFormat('es-CO', {
      timeZone: timezone || 'America/Bogota',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {}

  const currency = bankroll?.currency || 'COP';
  const stakeText =
    tl.status === 'NO_APOSTAR' || sig.recommendedStake <= 0
      ? '0.0 u (Sin monto)'
      : `${formatStakeAmount(sig.recommendedStake, currency)} (Kelly 1/4: ${(sig.kellyFraction * 100).toFixed(2)}%)`;

  const titleHeader = totalPicks === 1 ? `⚽ <b> (TOP 1) • FUTBOL </b>` : `⚽ <b> TOP  #${rank} DE ${totalPicks} • FUTBOL </b>`;

  const lines: string[] = [
    titleHeader,
    slotLabel
      ? `⏰ <b>Horario Programado:</b> ${escapeHtml(slotLabel)} (${escapeHtml(timezone)})`
      : `⚡ <b>Envío Directo Instantáneo</b> (${escapeHtml(timezone)})`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `${tl.dotEmoji} <b>SEMÁFORO: ${escapeHtml(tl.label)}</b> <i>(Filtro Min Edge: +${minEdge.toFixed(1)}%)</i>`,
    ``,
    `🏆 <b>Liga:</b> ${escapeHtml(match.leagueFlag || '⚽')} ${escapeHtml(match.leagueName)}`,
    `⚔️ <b>Partido:</b> <b>${escapeHtml(match.homeTeam.name)} vs ${escapeHtml(match.awayTeam.name)}</b>`,
    `🕒 <b>Inicio:</b> ${escapeHtml(kickoffStr)} <i>(No iniciado)</i>`,
    ``,
    `📐 <b>Módulo:</b> ${escapeHtml(engineLabel)}`,
    `🎯 <b>Mercado:</b> ${escapeHtml(sig.marketName)}`,
    `💎 <b>Pick Completo:</b> <b>${escapeHtml(sig.selectionName)}</b>`,
    ``,
    `📊 <b>Cuota Casa:</b> <b>@${sig.bestOdds.toFixed(2)}</b>`,
    `⚖️ <b>Cuota Justa:</b> <b>@${tl.fairOdds}</b>`,
    `📈 <b>Edge (Valor):</b> <b>${sig.edgePct >= 0 ? '+' : ''}${sig.edgePct.toFixed(1)}%</b>`,
    `🧮 <b>Prob. Modelo:</b> <b>${(sig.modelProb * 100).toFixed(1)}%</b> <i>(Implícita: ${(sig.impliedProb * 100).toFixed(1)}%)</i>`,
    `💰 <b>Stake:</b> <b>${escapeHtml(stakeText)}</b>`,
    `🏦 <b>Sharp Ref:</b> ${escapeHtml(sig.bookmaker)} @ ${sig.bestOdds.toFixed(2)}`,
    ``,
    `🔬 <b>Desglose Estadístico del Partido:</b>`,
    `• ⚽ <b>Goles (Dixon-Coles):</b> λ=${match.prediction.expectedHomeGoals.toFixed(2)} vs μ=${match.prediction.expectedAwayGoals.toFixed(2)} | Marcador más prob: ${match.prediction.primaryScore.home}-${match.prediction.primaryScore.away} (${(match.prediction.primaryScore.prob * 100).toFixed(1)}%)`,
    `• 🚩 <b>Córners (Poisson):</b> Media λ=${match.prediction.expectedCorners ?? 'N/D'} ${
      match.homeTeam.cornersForAvg !== undefined && match.awayTeam.cornersForAvg !== undefined
        ? `(${match.homeTeam.cornersForAvg} + ${match.awayTeam.cornersForAvg})`
        : '(Sin prom. temporada ESPN)'
    }`,
    `• 🟨 <b>Tarjetas (Binomial Neg.):</b> Media μ=${match.prediction.expectedCards ?? 'N/D'} ${
      match.refereeName
        ? `(Árbitro: ${escapeHtml(match.refereeName)}${match.refereeCardsAvg !== undefined ? ` • ${match.refereeCardsAvg}/p` : ' • Sin media hist.'})`
        : '(Árbitro: No asignado en ESPN)'
    }`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `⚠️ <i>Cuota de referencia internacional. Verificar cuota local (ej. Betplay). Si la cuota local es menor a <b>@${tl.fairOdds}</b>, el valor desaparece.</i>`,
  ];

  return lines.join('\n');
}

export async function sendTelegramHtmlMessage(
  botTokenRaw: string,
  chatIdRaw: string,
  htmlText: string
): Promise<{ ok: boolean; error?: string }> {
  const token = extractTelegramBotToken(botTokenRaw);
  const chatId = (chatIdRaw || DEFAULT_TELEGRAM_CHAT_ID).trim();

  if (!token || !chatId) {
    return { ok: false, error: 'Falta Bot Token o Chat ID de Telegram.' };
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  
  // 🚨 Lógica de Reintentos (Hasta 3 intentos)
  const maxRetries = 3;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.ok) {
        // Si Telegram responde con error (ej. 400 Bad Request), no reintentamos
        return {
          ok: false,
          error: data?.description || `Error HTTP ${response.status} al enviar a Telegram`,
        };
      }

      return { ok: true }; // Éxito en el intento actual
    } catch (err: any) {
      console.warn(`[Telegram] Intento ${attempt} de ${maxRetries} falló por red: ${err?.message}`);
      
      if (attempt === maxRetries) {
        return {
          ok: false,
          error: err?.message || 'Error de red conectando con api.telegram.org tras varios intentos',
        };
      }
      
      // Esperamos 2 segundos antes de volver a intentar
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  return { ok: false, error: 'Error desconocido' };
}

export interface PredictionSnapshot {
  homeProb: number;
  drawProb: number;
  awayProb: number;
  expectedHomeGoals: number;
  expectedAwayGoals: number;
  over25Prob: number;
  bttsProb: number;
  expectedCorners?: number;
  expectedCards?: number;
}

export interface SentTelegramPickRecord {
  matchId: string;
  pick: string;
  matchName: string;
  selectionName: string;
  edgePct: number;
  odds: number;
  marketCategory: MarketCategory;
  modelProb: number;
  baselineProb?: number;
  candidateProb?: number;
  impliedProb: number;
  marketFairProb?: number;
  clvEstimatedPct?: number;
  modelVersion: string;
  leagueName: string;
  bookmaker: string;
  stake: number;
  date: string;
  usedFactors?: QuantitativeFactors;
  weightsSnapshot?: ModelWeights;
  predictionSnapshot?: PredictionSnapshot;
  dataAvailability?: Match['dataAvailability'];
}

export function calculateBinaryLogLoss(prob: number, won: boolean): number {
  const safeP = Math.max(0.005, Math.min(0.995, prob));
  const pOutcome = won ? safeP : 1 - safeP;
  return Number((-Math.log(Math.max(0.005, pOutcome))).toFixed(4));
}

export function extractPickProbFromInference(
  inference: ReturnType<typeof runModelInference>,
  pick: BetPick | string
): number | undefined {
  const dc = inference.dixonColes;
  switch (pick) {
    case '1': return dc.homeProb;
    case 'X': return dc.drawProb;
    case '2': return dc.awayProb;
    case '1X': return dc.dc1XProb;
    case 'X2': return dc.dcX2Prob;
    case '12': return dc.dc12Prob;
    case 'Over1.5': return dc.over15Prob;
    case 'Under1.5': return dc.under15Prob;
    case 'Over2.5': return dc.over25Prob;
    case 'Under2.5': return dc.under25Prob;
    case 'Over3.5': return dc.over35Prob;
    case 'Under3.5': return dc.under35Prob;
    case 'BTTS_Yes': return dc.bttsYesProb;
    case 'BTTS_No': return dc.bttsNoProb;
    case 'DNB_1': return dc.dnbHomeProb;
    case 'DNB_2': return dc.dnbAwayProb;
    case 'AH_-0.5_Home': return dc.homeProb;
    case 'AH_+0.5_Away': return dc.dcX2Prob;
    case 'AH_-1.5_Home': return dc.ahMinus15HomeProb;
    case 'AH_+1.5_Away': return dc.ahPlus15AwayProb;
    case 'CleanSheet_Home': return dc.cleanSheetHomeProb;
    case 'CleanSheet_Away': return dc.cleanSheetAwayProb;
    case 'BTTS_Over2.5': return dc.bttsAndOver25Prob;
    case 'Corners_Over8.5': return inference.over85CornersProb;
    case 'Corners_Under8.5': return inference.under85CornersProb;
    case 'Corners_Over9.5': return inference.over95CornersProb;
    case 'Corners_Under9.5': return inference.under95CornersProb;
    case 'Corners_Over10.5': return inference.over105CornersProb;
    case 'Corners_Under10.5': return inference.under105CornersProb;
    case 'Cards_Over3.5': return inference.over35CardsProb;
    case 'Cards_Under3.5': return inference.under35CardsProb;
    case 'Cards_Over4.5': return inference.over45CardsProb;
    case 'Cards_Under4.5': return inference.under45CardsProb;
    default: return undefined;
  }
}

export interface BenchmarkBucketStats {
  count: number;
  wins: number;
  losses: number;
  hitRatePct: number;
  totalStaked: number;
  totalPnl: number;
  roiPct: number;
  brierCount: number;
  avgBrierScore: number | null;
  avgBaselineBrierScore: number | null;
  avgMarketBrierScore: number | null;
  brierDeltaVsBaseline: number | null; // positivo = modelo supera al modelo base sin ajuste
  brierDeltaVsMarket: number | null; // positivo = modelo supera a la cuota de mercado
  logLossCount: number;
  avgLogLoss: number | null;
  avgBaselineLogLoss: number | null;
  avgMarketLogLoss: number | null;
  logLossDeltaVsBaseline: number | null; // positivo = menor log-loss que el modelo base
  logLossDeltaVsMarket: number | null; // positivo = menor log-loss que la cuota de mercado
  clvCount: number;
  avgClvPct: number | null;
}

export interface TelegramBenchmarkMetrics {
  updatedAt: string;
  overall: BenchmarkBucketStats & { voids: number; pending: number };
  byVersion: Record<string, BenchmarkBucketStats>;
  byMarket: Record<string, BenchmarkBucketStats>;
  byLeague: Record<string, BenchmarkBucketStats>;
}

interface InternalBenchmarkAcc extends BenchmarkBucketStats {
  _brierSum: number;
  _baseBrierSum: number;
  _baseBrierCount: number;
  _marketBrierSum: number;
  _marketBrierCount: number;
  _logLossSum: number;
  _baseLogLossSum: number;
  _baseLogLossCount: number;
  _marketLogLossSum: number;
  _marketLogLossCount: number;
  _clvSum: number;
}

function createEmptyBucket(): InternalBenchmarkAcc {
  return {
    count: 0,
    wins: 0,
    losses: 0,
    hitRatePct: 0,
    totalStaked: 0,
    totalPnl: 0,
    roiPct: 0,
    brierCount: 0,
    avgBrierScore: null,
    avgBaselineBrierScore: null,
    avgMarketBrierScore: null,
    brierDeltaVsBaseline: null,
    brierDeltaVsMarket: null,
    logLossCount: 0,
    avgLogLoss: null,
    avgBaselineLogLoss: null,
    avgMarketLogLoss: null,
    logLossDeltaVsBaseline: null,
    logLossDeltaVsMarket: null,
    clvCount: 0,
    avgClvPct: null,
    _brierSum: 0,
    _baseBrierSum: 0,
    _baseBrierCount: 0,
    _marketBrierSum: 0,
    _marketBrierCount: 0,
    _logLossSum: 0,
    _baseLogLossSum: 0,
    _baseLogLossCount: 0,
    _marketLogLossSum: 0,
    _marketLogLossCount: 0,
    _clvSum: 0,
  };
}

export function computeTelegramBenchmarkMetrics(telegramHistory: any[]): TelegramBenchmarkMetrics {
  const overallAcc: InternalBenchmarkAcc & { voids: number; pending: number } = {
    ...createEmptyBucket(),
    voids: 0,
    pending: 0,
  };
  const versionAcc: Record<string, InternalBenchmarkAcc> = {};
  const marketAcc: Record<string, InternalBenchmarkAcc> = {};
  const leagueAcc: Record<string, InternalBenchmarkAcc> = {};

  const finalize = <T extends InternalBenchmarkAcc>(b: T) => {
    const hitRatePct = b.count > 0 ? Number(((b.wins / b.count) * 100).toFixed(2)) : 0;
    const roiPct = b.totalStaked > 0 ? Number(((b.totalPnl / b.totalStaked) * 100).toFixed(2)) : 0;
    const avgBrierScore = b.brierCount > 0 ? Number((b._brierSum / b.brierCount).toFixed(4)) : null;
    const avgBaselineBrierScore =
      b._baseBrierCount > 0 ? Number((b._baseBrierSum / b._baseBrierCount).toFixed(4)) : null;
    const avgMarketBrierScore =
      b._marketBrierCount > 0 ? Number((b._marketBrierSum / b._marketBrierCount).toFixed(4)) : null;
    const brierDeltaVsBaseline =
      avgBrierScore !== null && avgBaselineBrierScore !== null
        ? Number((avgBaselineBrierScore - avgBrierScore).toFixed(4))
        : null;
    const brierDeltaVsMarket =
      avgBrierScore !== null && avgMarketBrierScore !== null
        ? Number((avgMarketBrierScore - avgBrierScore).toFixed(4))
        : null;

    const avgLogLoss = b.logLossCount > 0 ? Number((b._logLossSum / b.logLossCount).toFixed(4)) : null;
    const avgBaselineLogLoss =
      b._baseLogLossCount > 0 ? Number((b._baseLogLossSum / b._baseLogLossCount).toFixed(4)) : null;
    const avgMarketLogLoss =
      b._marketLogLossCount > 0 ? Number((b._marketLogLossSum / b._marketLogLossCount).toFixed(4)) : null;
    const logLossDeltaVsBaseline =
      avgLogLoss !== null && avgBaselineLogLoss !== null
        ? Number((avgBaselineLogLoss - avgLogLoss).toFixed(4))
        : null;
    const logLossDeltaVsMarket =
      avgLogLoss !== null && avgMarketLogLoss !== null
        ? Number((avgMarketLogLoss - avgLogLoss).toFixed(4))
        : null;

    const avgClvPct = b.clvCount > 0 ? Number((b._clvSum / b.clvCount).toFixed(2)) : null;

    const {
      _brierSum,
      _baseBrierSum,
      _baseBrierCount,
      _marketBrierSum,
      _marketBrierCount,
      _logLossSum,
      _baseLogLossSum,
      _baseLogLossCount,
      _marketLogLossSum,
      _marketLogLossCount,
      _clvSum,
      ...clean
    } = b;
    return {
      ...clean,
      hitRatePct,
      roiPct,
      avgBrierScore,
      avgBaselineBrierScore,
      avgMarketBrierScore,
      brierDeltaVsBaseline,
      brierDeltaVsMarket,
      avgLogLoss,
      avgBaselineLogLoss,
      avgMarketLogLoss,
      logLossDeltaVsBaseline,
      logLossDeltaVsMarket,
      avgClvPct,
    };
  };

  for (const rec of telegramHistory || []) {
    if (!rec) continue;
    if (rec.status === 'pendiente') {
      overallAcc.pending += 1;
      continue;
    }
    if (rec.status === 'anulado') {
      overallAcc.voids += 1;
      continue;
    }
    const isWin = rec.status === 'ganado' || rec.status === 'acertado';
    const isLoss = rec.status === 'perdido' || rec.status === 'fallido';
    if (!isWin && !isLoss) continue;

    const stake = rec.stake && rec.stake > 0 ? rec.stake : 1500;
    const pnl =
      typeof rec.profitOrLoss === 'number'
        ? rec.profitOrLoss
        : isWin
        ? Math.round(((rec.odds || 1.95) - 1) * stake)
        : -stake;

    const brier =
      typeof rec.brierScore === 'number'
        ? rec.brierScore
        : typeof rec.modelProb === 'number'
        ? Number(Math.pow(rec.modelProb - (isWin ? 1 : 0), 2).toFixed(4))
        : undefined;
    const baseBrier =
      typeof rec.baselineBrierScore === 'number'
        ? rec.baselineBrierScore
        : typeof rec.baselineProb === 'number'
        ? Number(Math.pow(rec.baselineProb - (isWin ? 1 : 0), 2).toFixed(4))
        : undefined;
    const marketProb =
      typeof rec.marketFairProb === 'number' && rec.marketFairProb > 0 && rec.marketFairProb < 1
        ? rec.marketFairProb
        : undefined;
    const marketBrier =
      marketProb !== undefined
        ? typeof rec.marketBrierScore === 'number'
          ? rec.marketBrierScore
          : Number(Math.pow(marketProb - (isWin ? 1 : 0), 2).toFixed(4))
        : undefined;

    const logLoss =
      typeof rec.logLoss === 'number'
        ? rec.logLoss
        : typeof rec.modelProb === 'number'
        ? calculateBinaryLogLoss(rec.modelProb, isWin)
        : undefined;
    const baseLogLoss =
      typeof rec.baselineLogLoss === 'number'
        ? rec.baselineLogLoss
        : typeof rec.baselineProb === 'number'
        ? calculateBinaryLogLoss(rec.baselineProb, isWin)
        : undefined;
    const marketLogLoss =
      marketProb !== undefined
        ? typeof rec.marketLogLoss === 'number'
          ? rec.marketLogLoss
          : calculateBinaryLogLoss(marketProb, isWin)
        : undefined;

    const clvVal = typeof rec.clvPct === 'number' ? rec.clvPct : undefined;

    const versionKey = String(rec.modelVersion || 'sin_version');
    const marketKey =
      rec.marketCategory && rec.marketCategory !== 'OTROS' && rec.marketCategory !== 'OTRO'
        ? String(rec.marketCategory)
        : classifyMarketCategory(rec.pick || '', rec.selectionName || '');
    const leagueKey = String(rec.leagueName || 'Sin liga');

    if (!versionAcc[versionKey]) versionAcc[versionKey] = createEmptyBucket();
    if (!marketAcc[marketKey]) marketAcc[marketKey] = createEmptyBucket();
    if (!leagueAcc[leagueKey]) leagueAcc[leagueKey] = createEmptyBucket();

    for (const bucket of [overallAcc, versionAcc[versionKey], marketAcc[marketKey], leagueAcc[leagueKey]]) {
      bucket.count += 1;
      if (isWin) bucket.wins += 1;
      if (isLoss) bucket.losses += 1;
      bucket.totalStaked += stake;
      bucket.totalPnl += pnl;
      if (brier !== undefined) {
        bucket.brierCount += 1;
        bucket._brierSum += brier;
      }
      if (baseBrier !== undefined) {
        bucket._baseBrierCount += 1;
        bucket._baseBrierSum += baseBrier;
      }
      if (marketBrier !== undefined) {
        bucket._marketBrierCount += 1;
        bucket._marketBrierSum += marketBrier;
      }
      if (logLoss !== undefined) {
        bucket.logLossCount += 1;
        bucket._logLossSum += logLoss;
      }
      if (baseLogLoss !== undefined) {
        bucket._baseLogLossCount += 1;
        bucket._baseLogLossSum += baseLogLoss;
      }
      if (marketLogLoss !== undefined) {
        bucket._marketLogLossCount += 1;
        bucket._marketLogLossSum += marketLogLoss;
      }
      if (clvVal !== undefined) {
        bucket.clvCount += 1;
        bucket._clvSum += clvVal;
      }
    }
  }

  const byVersion: Record<string, BenchmarkBucketStats> = {};
  for (const [k, v] of Object.entries(versionAcc)) {
    byVersion[k] = finalize(v);
  }
  const byMarket: Record<string, BenchmarkBucketStats> = {};
  for (const [k, v] of Object.entries(marketAcc)) {
    byMarket[k] = finalize(v);
  }
  const byLeague: Record<string, BenchmarkBucketStats> = {};
  for (const [k, v] of Object.entries(leagueAcc)) {
    byLeague[k] = finalize(v);
  }

  return {
    updatedAt: new Date().toISOString(),
    overall: finalize(overallAcc),
    byVersion,
    byMarket,
    byLeague,
  };
}

export async function sendTop2UpcomingToTelegram(params: {
  matches: Match[];
  activeProfile: SearchProfile;
  bankroll?: BankrollSettings;
  config: NotificationScheduleConfig;
  slotLabel?: string;
  historicalRecords?: any[];
  telegramHistory?: any[];
  candidateWeights?: ModelWeights;
}): Promise<{
  ok: boolean;
  sentCount: number;
  picksSent: SentTelegramPickRecord[];
  error?: string;
}> {
  const {
    matches,
    activeProfile,
    bankroll,
    config,
    slotLabel,
    historicalRecords = [],
    telegramHistory = [],
    candidateWeights,
  } = params;
  const minEdge = activeProfile.minEdge ?? 3.5;
  const currentObjective: FilterObjective = activeProfile.filterObjective || 'VALUE';
  const activeWeightsSnapshot = config.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
  const modelVersion = activeWeightsSnapshot.version || DEFAULT_MODEL_WEIGHTS.version || 'v2.7';

  // =====================================================================
  // 🧠 META-APRENDIZAJE UNIFICADO (Prioriza picks resueltos de Telegram + historial)
  // =====================================================================
  const marketPerformance: Record<
    string,
    {
      wins: number;
      losses: number;
      pnl: number;
      brierSum: number;
      brierCount: number;
      baseBrierSum: number;
      baseBrierCount: number;
    }
  > = {};
  const seenResolvedKeys = new Set<string>();
  const combinedResolved: any[] = [];

  for (const rec of [...telegramHistory, ...historicalRecords]) {
    if (!rec) continue;
    const statusLower = String(rec.status || '').toLowerCase();
    const isWin = statusLower === 'acertado' || statusLower === 'ganado';
    const isLoss = statusLower === 'fallido' || statusLower === 'perdido';
    if (!isWin && !isLoss) continue;

    const dedupeKey = `${rec.matchId || rec.matchName || ''}_${rec.pick || rec.selectionName || ''}`;
    if (seenResolvedKeys.has(dedupeKey)) continue;
    seenResolvedKeys.add(dedupeKey);

    combinedResolved.push({ ...rec, _isWin: isWin, _isLoss: isLoss });
    if (combinedResolved.length >= 60) break;
  }

  for (const rec of combinedResolved) {
    const rawCat = rec.marketCategory;
    const cat: MarketCategory =
      rawCat && rawCat !== 'OTROS' && rawCat !== 'OTRO'
        ? rawCat
        : classifyMarketCategory(rec.pick || '', rec.selectionName || '');

    if (!marketPerformance[cat]) {
      marketPerformance[cat] = {
        wins: 0,
        losses: 0,
        pnl: 0,
        brierSum: 0,
        brierCount: 0,
        baseBrierSum: 0,
        baseBrierCount: 0,
      };
    }
    if (rec._isWin) marketPerformance[cat].wins += 1;
    if (rec._isLoss) marketPerformance[cat].losses += 1;
    marketPerformance[cat].pnl += rec.profitOrLoss || 0;
    if (typeof rec.brierScore === 'number') {
      marketPerformance[cat].brierSum += rec.brierScore;
      marketPerformance[cat].brierCount += 1;
    }
    if (typeof rec.baselineBrierScore === 'number') {
      marketPerformance[cat].baseBrierSum += rec.baselineBrierScore;
      marketPerformance[cat].baseBrierCount += 1;
    }
  }

  // Compuerta estadística estricta: exige >= 30 muestras resueltas por mercado
  // y solo permite boost (> 1.0) si además el Brier calibrado iguala o supera al modelo base.
  const getMarketWeight = (category: MarketCategory): number => {
    const perf = marketPerformance[category];
    if (!perf) return 1.0;
    const total = perf.wins + perf.losses;
    if (total < 30) return 1.0;

    const hasBaselineComparison = perf.brierCount >= 15 && perf.baseBrierCount >= 15;
    const beatsOrTiesBaseline =
      !hasBaselineComparison || perf.brierSum / perf.brierCount <= perf.baseBrierSum / perf.baseBrierCount;

    // Shrinkage bayesiano con peso previo de 30 muestras hacia 0.50
    const smoothedWinRate = (perf.wins + 15) / (total + 30);
    if (perf.pnl > 0 && smoothedWinRate >= 0.54 && beatsOrTiesBaseline) {
      return Math.min(1.15, 1 + (smoothedWinRate - 0.5) * 1.0);
    }
    if (perf.pnl < 0 && smoothedWinRate <= 0.46) {
      return Math.max(0.85, 1 - (0.5 - smoothedWinRate) * 1.0);
    }
    return 1.0;
  };

  const allCandidates = selectTopUpcomingValuePicks(matches, activeProfile, 50);

  const greenCandidates = allCandidates.filter((p) => {
    const tl = getDynamicTrafficLight(p.signal.edgePct, p.signal.modelProb, minEdge, p.signal.isAnomalousEdge);
    return tl.status === 'APOSTAR';
  });

  greenCandidates.sort((a, b) => {
    const catA = classifyMarketCategory(a.signal.pick, a.signal.selectionName);
    const catB = classifyMarketCategory(b.signal.pick, b.signal.selectionName);

    const weightA = getMarketWeight(catA);
    const weightB = getMarketWeight(catB);

    const baseA = currentObjective === 'PROBABILITY' ? a.signal.modelProb * 100 : a.signal.edgePct;
    const baseB = currentObjective === 'PROBABILITY' ? b.signal.modelProb * 100 : b.signal.edgePct;

    return baseB * weightB - baseA * weightA;
  });

  const getSameMatchRiskFamily = (
    signal: ValueEdgeSignal
  ): 'RESULTADO' | 'GOLES' | 'CORNERS' | 'TARJETAS' | 'OTRO' => {
    const cat = classifyMarketCategory(signal.pick, signal.selectionName);
    if (cat === '1X2' || cat === 'HANDICAP') return 'RESULTADO';
    if (cat === 'GOLES') return 'GOLES';
    if (cat === 'CORNERS') return 'CORNERS';
    if (cat === 'TARJETAS') return 'TARJETAS';
    return 'OTRO';
  };

  const areSameMatchPicksCorrelated = (a: ValueEdgeSignal, b: ValueEdgeSignal): boolean => {
    if (getRiskEquivalenceKey(a.pick) === getRiskEquivalenceKey(b.pick)) return true;
    const famA = getSameMatchRiskFamily(a);
    const famB = getSameMatchRiskFamily(b);
    if (famA === famB) return true;
    // Portería a cero correlaciona fuertemente con resultado/hándicap del partido
    if (
      ((a.pick === 'CleanSheet_Home' || a.pick === 'CleanSheet_Away') && famB === 'RESULTADO') ||
      ((b.pick === 'CleanSheet_Home' || b.pick === 'CleanSheet_Away') && famA === 'RESULTADO')
    ) {
      return true;
    }
    return false;
  };

  // Top 2:
  // 1) Conservar siempre el pick válido verde de mayor prioridad.
  // 2) Para el segundo, priorizar otro partido válido que pase los filtros.
  // 3) Solo repetir partido si el mercado es realmente distinto y no correlacionado.
  // 4) Si no existe otro pick válido compatible, enviar solo uno.
  const topPicks: typeof greenCandidates = [];

  if (greenCandidates.length > 0) {
    const firstPick = greenCandidates[0];
    topPicks.push(firstPick);

    const otherMatchPick = greenCandidates.find(
      (candidate) => candidate.match.id !== firstPick.match.id
    );

    if (otherMatchPick) {
      topPicks.push(otherMatchPick);
    } else {
      const sameMatchDistinctPick = greenCandidates.find(
        (candidate) =>
          candidate.match.id === firstPick.match.id &&
          !areSameMatchPicksCorrelated(firstPick.signal, candidate.signal)
      );
      if (sameMatchDistinctPick) {
        topPicks.push(sameMatchDistinctPick);
      }
    }
  }

  if (topPicks.length === 0) {
    const infoMsg = [
      `⚽ <b> • FUTBOL </b>`,
      `⏰ <b>Horario:</b> ${escapeHtml(slotLabel || 'Manual')} (${escapeHtml(config.timezone)})`,
      ``,
      `En este momento no se encontraron pronósticos en partidos por iniciar que tengan semáforo VERDE (🟢 APOSTAR) bajo tus filtros activos (Edge mín: +${minEdge}%).`,
    ].join('\n');

    const res = await sendTelegramHtmlMessage(config.telegramBotToken, config.telegramChatId, infoMsg);
    return {
      ok: res.ok,
      sentCount: 0,
      picksSent: [],
      error: res.error,
    };
  }

  const picksSent: SentTelegramPickRecord[] = [];

  for (let i = 0; i < topPicks.length; i++) {
    const item = topPicks[i];
    // 🛡️ FIX: Pausa de 1.5 segundos para evitar el Rate Limit de Telegram si hay 2 picks
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    const htmlMessage = formatIndividualPickTelegramMessage({
      match: item.match,
      signal: item.signal,
      rank: i + 1,
      totalPicks: topPicks.length,
      activeProfile,
      bankroll,
      timezone: config.timezone || 'America/Bogota',
      slotLabel,
    });

    const sendRes = await sendTelegramHtmlMessage(
      config.telegramBotToken,
      config.telegramChatId,
      htmlMessage
    );

    if (!sendRes.ok) {
      return {
        ok: false,
        sentCount: picksSent.length,
        picksSent,
        error: sendRes.error,
      };
    }

    const baselineInference = runModelInference(
      item.match.homeTeam,
      item.match.awayTeam,
      DEFAULT_MODEL_WEIGHTS,
      { name: item.match.refereeName, cardsAvg: item.match.refereeCardsAvg }
    );
    const baselineProb = extractPickProbFromInference(baselineInference, item.signal.pick);
    const candidateProb = candidateWeights
      ? extractPickProbFromInference(
          runModelInference(item.match.homeTeam, item.match.awayTeam, candidateWeights, {
            name: item.match.refereeName,
            cardsAvg: item.match.refereeCardsAvg,
          }),
          item.signal.pick
        )
      : undefined;
    const pred = item.match.prediction;

    picksSent.push({
      matchId: item.match.id,
      pick: item.signal.pick,
      matchName: `${item.match.homeTeam.name} vs ${item.match.awayTeam.name}`,
      selectionName: item.signal.selectionName,
      edgePct: item.signal.edgePct,
      odds: item.signal.bestOdds,
      marketCategory: classifyMarketCategory(item.signal.pick, item.signal.selectionName),
      modelProb: item.signal.modelProb,
      ...(baselineProb !== undefined ? { baselineProb: Number(baselineProb.toFixed(4)) } : {}),
      ...(candidateProb !== undefined ? { candidateProb: Number(candidateProb.toFixed(4)) } : {}),
      impliedProb: item.signal.impliedProb,
      ...(item.signal.pinnacleFairOdds && item.signal.pinnacleFairOdds > 1.01
        ? { marketFairProb: Number((1 / item.signal.pinnacleFairOdds).toFixed(4)) }
        : {}),
      clvEstimatedPct: item.signal.clvEstimatedPct,
      modelVersion,
      leagueName: item.match.leagueName,
      bookmaker: item.signal.bookmaker,
      stake: item.signal.recommendedStake,
      date: item.match.date,
      usedFactors: pred?.factors,
      weightsSnapshot: { ...activeWeightsSnapshot },
      predictionSnapshot: pred
        ? {
            homeProb: pred.homeProb,
            drawProb: pred.drawProb,
            awayProb: pred.awayProb,
            expectedHomeGoals: pred.expectedHomeGoals,
            expectedAwayGoals: pred.expectedAwayGoals,
            over25Prob: pred.over25Prob,
            bttsProb: pred.bttsProb ?? 0.5,
            ...(pred.expectedCorners !== undefined ? { expectedCorners: pred.expectedCorners } : {}),
            ...(pred.expectedCards !== undefined ? { expectedCards: pred.expectedCards } : {}),
          }
        : undefined,
      ...(item.match.dataAvailability ? { dataAvailability: item.match.dataAvailability } : {}),
    });
  }

  return {
    ok: true,
    sentCount: picksSent.length,
    picksSent,
  };
}
