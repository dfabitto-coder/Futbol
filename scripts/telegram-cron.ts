/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Redis } from '@upstash/redis';
import {
  DEFAULT_TELEGRAM_BOT_TOKEN,
  DEFAULT_TELEGRAM_CHAT_ID,
  evaluateSmartQuotaSchedule,
  getDefaultNotificationConfig,
  NotificationScheduleConfig,
  sendTop2UpcomingToTelegram,
} from '../src/services/telegramNotifications';
import { fetchMatchesDirectlyFromEspn } from '../src/services/espnDirect';
import { 
  enrichMatchesWithEngine, 
  evaluateFinishedMatchesAutomatically,
  evaluateSingleSelectionOutcome, // 🚨 NUEVA IMPORTACIÓN
  formatActualResultDetail // 🚨 NUEVA IMPORTACIÓN
} from '../src/services/api';
import { DEFAULT_MODEL_WEIGHTS } from '../src/engine/quantitativeModel';
import { DEFAULT_BANKROLL } from '../src/engine/valueBetting';
import { SearchProfile } from '../src/types/football';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const MY_EMAIL = process.env.MY_EMAIL || 'default';
const SCHEDULE_KEY = `${MY_EMAIL}:telegram_schedule`;
const USER_DATA_KEY = `${MY_EMAIL}:user_data`;
const TELEGRAM_HISTORY_KEY = `${MY_EMAIL}:telegram_history`; // 🚨 NUEVA LLAVE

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

  // 3. BUSCAR PARTIDOS Y ENRIQUECERLOS
  const oddsApiKey = process.env.ODDS_API_KEY || config.oddsApiKey || '';
  const rawMatches = await fetchMatchesDirectlyFromEspn('all', oddsApiKey);
  
  const weights = userData?.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
  
  const enrichedMatches = enrichMatchesWithEngine(rawMatches, weights, bankroll, activeProfile.top5Count || 5, activeProfile);

  // 4. EVALUAR TERMINADOS
  if (userData) {
    console.log('[Cloud Cron] Evaluando partidos finalizados y actualizando historial...');
    const previousRecords = userData.records || [];
    const currentWeights = userData.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
    
    const autoEval = evaluateFinishedMatchesAutomatically(
      enrichedMatches,
      previousRecords,
      currentWeights,
      bankroll,
      activeProfile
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

  // 🚨 4.5 AUDITORÍA FORENSE DE TELEGRAM EN LA NUBE
  // Esto soluciona el problema de los "Pendientes" que se quedan por días
  console.log('[Cloud Cron] Auditando historial de Telegram pendiente...');
  let tgHistory: any[] = [];
  try {
    tgHistory = (await redis.get<any[]>(TELEGRAM_HISTORY_KEY)) || [];
  } catch (err: any) {
    console.warn('[Cloud Cron] Error leyendo telegram_history:', err?.message);
  }

  if (tgHistory.length > 0) {
    let tgChanged = false;

    // Mapas para buscar de forma rápida (por si ESPN ya no tiene el partido, usamos userData.records)
    const matchById = new Map(enrichedMatches.map(m => [m.id, m]));
    const matchByName = new Map(enrichedMatches.map(m => [`${m.homeTeam.name} vs ${m.awayTeam.name}`, m]));
    const historyById = new Map<string, any>((userData?.records || []).map((r: any) => [r.matchId, r]));
    const historyByName = new Map<string, any>((userData?.records || []).map((r: any) => [r.matchName, r]));

    const updatedTgHistory = tgHistory.map(tgRecord => {
      if (tgRecord.status !== 'pendiente') return tgRecord;

      // 1. Buscar los datos del partido (en la data fresca de ESPN o en el historial profundo guardado)
      const freshMatch = matchById.get(tgRecord.matchId) || matchByName.get(tgRecord.matchName);
      const evalRecord = historyById.get(tgRecord.matchId) || historyByName.get(tgRecord.matchName);

      let homeGoals, awayGoals, actualCorners, actualCards;

      if (freshMatch && freshMatch.status === 'finished') {
        homeGoals = freshMatch.homeScore ?? 0;
        awayGoals = freshMatch.awayScore ?? 0;
        actualCorners = freshMatch.matchStats?.totalCorners ?? 9;
        actualCards = freshMatch.matchStats?.totalCards ?? 4;
      } else if (evalRecord && evalRecord.matchStats) {
        homeGoals = evalRecord.matchStats.homeGoals ?? 0;
        awayGoals = evalRecord.matchStats.awayGoals ?? 0;
        actualCorners = evalRecord.matchStats.totalCorners ?? 9;
        actualCards = evalRecord.matchStats.totalCards ?? 4;
      } else {
        return tgRecord; // No tenemos datos aún, se queda pendiente
      }

      // 2. Filtro de integridad (0 tarjetas/córners = anulado)
      const pickStr = String(tgRecord.pick || '').toUpperCase();
      const isMissingData = (pickStr.includes('CARDS') && actualCards === 0) ||
                            (pickStr.includes('CORNERS') && actualCorners === 0);

      if (isMissingData) {
        tgChanged = true;
        return { ...tgRecord, status: 'anulado', actualResult: 'Datos ESPN incompletos (Anulado)', profitOrLoss: 0 };
      }

      // 3. Usar el motor oficial
      const { won, isVoid } = evaluateSingleSelectionOutcome(
        tgRecord.pick, tgRecord.selectionName, tgRecord.matchName,
        homeGoals, awayGoals, actualCorners, actualCards
      );

      const newStatus = isVoid ? 'anulado' : won ? 'ganado' : 'perdido';
      const newProfit = isVoid ? 0 : won ? Math.round(((tgRecord.odds || 1.95) - 1) * 1500) : -1500;

      const formattedResult = formatActualResultDetail(
        tgRecord.pick, tgRecord.selectionName, `${homeGoals}-${awayGoals}`,
        { ...(freshMatch?.matchStats || evalRecord?.matchStats || {}), totalCorners: actualCorners, totalCards: actualCards },
        tgRecord.matchName
      );

      if (tgRecord.status !== newStatus || tgRecord.actualResult !== formattedResult) {
        tgChanged = true;
        return { ...tgRecord, status: newStatus, actualResult: formattedResult, profitOrLoss: newProfit };
      }
      return tgRecord;
    });

    if (tgChanged) {
      await redis.set(TELEGRAM_HISTORY_KEY, JSON.stringify(updatedTgHistory));
      console.log('[Cloud Cron] Historial de Telegram actualizado (Ganados/Perdidos/Anulados).');
    } else {
      console.log('[Cloud Cron] No hubo cambios en el historial de Telegram pendiente.');
    }
  }

  // 5. Filtro Inteligente de Envío a Telegram
  const check = evaluateSmartQuotaSchedule(config, 45, new Date());
  if (!check.shouldTrigger && !forceSend) {
    console.log(`[Filtro Inteligente] ${check.reason}`);
    process.exit(0);
  }

  const slotLabel = check.matchedSlot || `${check.localTimeInfo.timeHHMM} (Forzado)`;
  console.log(`[Despertador Activo] Coincidencia: ${slotLabel}. Analizando picks...`);

  // 6. Enviar a Telegram
  const sendResult = await sendTop2UpcomingToTelegram({
    matches: enrichedMatches,
    activeProfile,
    bankroll,
    config,
    slotLabel,
    historicalRecords: userData?.records || [],
  });

  if (!sendResult.ok) {
    console.error('[Telegram Error]', sendResult.error);
    process.exit(1);
  }

  console.log(`[Telegram Éxito] Enviados ${sendResult.sentCount} picks.`);

  // 7. Guardar los NUEVOS picks enviados en la llave de Upstash
  if (sendResult.sentCount > 0 && sendResult.picksSent.length > 0) {
    try {
      // Volvemos a leer el historial (ya que pudo haber sido actualizado en el paso 4.5)
      const currentHistory = (await redis.get<any[]>(TELEGRAM_HISTORY_KEY)) || [];
      
      const newRecords = sendResult.picksSent.map(pick => ({
        id: `tg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        matchId: pick.matchId,
        pick: pick.pick,
        matchName: pick.matchName,
        selectionName: pick.selectionName,
        odds: pick.odds,
        edgePct: pick.edgePct,
        sentAt: new Date().toISOString(),
        status: 'pendiente', 
      }));

      await redis.set(TELEGRAM_HISTORY_KEY, JSON.stringify([...newRecords, ...currentHistory]));
      console.log(`[Cloud Cron] Guardados ${newRecords.length} picks nuevos en telegram_history.`);
    } catch (err: any) {
      console.warn('[Cloud Cron] Error guardando telegram_history:', err?.message);
    }
  }

  // 8. Guardar registro de envío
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
