/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BankrollSettings,
  FilterObjective,
  Match,
  ModelWeights,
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

    const validSignals = getFilteredMatchSignals(m, activeProfile);
    for (const sig of validSignals) {
      if (!isCoreMarketForTopValor(sig.pick)) continue;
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
    `• 🚩 <b>Córners (Poisson 10P):</b> Media λ=${match.prediction.expectedCorners ?? 9.5} (${match.homeTeam.cornersForAvg ?? 4.8} + ${match.awayTeam.cornersForAvg ?? 4.4})`,
    `• 🟨 <b>Tarjetas (Binomial Neg.):</b> Media μ=${match.prediction.expectedCards ?? 4.3} (Árbitro: ${match.refereeCardsAvg ?? 4.2}/p)`,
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

export interface SentTelegramPickRecord {
  matchId: string;
  pick: string;
  matchName: string;
  selectionName: string;
  edgePct: number;
  odds: number;
  marketCategory: MarketCategory;
  modelProb: number;
  impliedProb: number;
  modelVersion: string;
  leagueName: string;
  bookmaker: string;
  stake: number;
  date: string;
  usedFactors?: any;
}

export async function sendTop2UpcomingToTelegram(params: {
  matches: Match[];
  activeProfile: SearchProfile;
  bankroll?: BankrollSettings;
  config: NotificationScheduleConfig;
  slotLabel?: string;
  historicalRecords?: any[];
  telegramHistory?: any[];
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
  } = params;
  const minEdge = activeProfile.minEdge ?? 3.5;
  const currentObjective: FilterObjective = activeProfile.filterObjective || 'VALUE';
  const modelVersion = config.weights?.version || activeProfile.weights?.version || 'v2.6';

  // =====================================================================
  // 🧠 META-APRENDIZAJE UNIFICADO (Prioriza picks resueltos de Telegram + historial)
  // =====================================================================
  const marketPerformance: Record<string, { wins: number; losses: number; pnl: number }> = {};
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
    if (combinedResolved.length >= 50) break;
  }

  for (const rec of combinedResolved) {
    const rawCat = rec.marketCategory;
    const cat: MarketCategory =
      rawCat && rawCat !== 'OTROS' && rawCat !== 'OTRO'
        ? rawCat
        : classifyMarketCategory(rec.pick || '', rec.selectionName || '');

    if (!marketPerformance[cat]) marketPerformance[cat] = { wins: 0, losses: 0, pnl: 0 };
    if (rec._isWin) marketPerformance[cat].wins += 1;
    if (rec._isLoss) marketPerformance[cat].losses += 1;
    marketPerformance[cat].pnl += rec.profitOrLoss || 0;
  }

  // Ajuste conservador con regularización (evita sobreajuste por rachas cortas)
  const getMarketWeight = (category: MarketCategory): number => {
    const perf = marketPerformance[category];
    if (!perf) return 1.0;
    const total = perf.wins + perf.losses;
    if (total < 8) return 1.0;

    // Shrinkage bayesiano suave hacia 0.50 con peso previo de 10 muestras
    const smoothedWinRate = (perf.wins + 5) / (total + 10);
    if (perf.pnl > 0 && smoothedWinRate >= 0.54) {
      return Math.min(1.25, 1 + (smoothedWinRate - 0.5) * 1.5);
    }
    if (perf.pnl < 0 && smoothedWinRate < 0.46) {
      return Math.max(0.75, 1 - (0.5 - smoothedWinRate) * 1.5);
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

  // Top 2: elegir los 2 mejores picks válidos tras filtros, conservando deduplicación de riesgos equivalentes
  const topPicks: typeof greenCandidates = [];
  const seenRiskKeys = new Set<string>();

  for (const candidate of greenCandidates) {
    const riskKey = `${candidate.match.id}_${getRiskEquivalenceKey(candidate.signal.pick)}`;
    if (seenRiskKeys.has(riskKey)) continue;
    seenRiskKeys.add(riskKey);
    topPicks.push(candidate);
    if (topPicks.length >= 2) break;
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

    picksSent.push({
      matchId: item.match.id,
      pick: item.signal.pick,
      matchName: `${item.match.homeTeam.name} vs ${item.match.awayTeam.name}`,
      selectionName: item.signal.selectionName,
      edgePct: item.signal.edgePct,
      odds: item.signal.bestOdds,
      marketCategory: classifyMarketCategory(item.signal.pick, item.signal.selectionName),
      modelProb: item.signal.modelProb,
      impliedProb: item.signal.impliedProb,
      modelVersion,
      leagueName: item.match.leagueName,
      bookmaker: item.signal.bookmaker,
      stake: item.signal.recommendedStake,
      date: item.match.date,
      usedFactors: item.match.prediction?.factors,
    });
  }

  return {
    ok: true,
    sentCount: picksSent.length,
    picksSent,
  };
}
