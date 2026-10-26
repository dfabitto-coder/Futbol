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
import { enrichMatchesWithEngine, evaluateFinishedMatchesAutomatically } from '../src/services/api';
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

  // 2. Leer datos del usuario (Banca, Perfiles, Historial y Pesos)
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

  // 3. Filtro Inteligente: ¿Es hora de enviar el mensaje?
  const check = evaluateSmartQuotaSchedule(config, 45, new Date());
  
  // 4. Optimización de API: ¿Es hora de evaluar partidos terminados?
  // Esto se ejecutará cada 3 horas (ej. 12:00, 15:00, 18:00) para no agotar la API.
  const currentHour = new Date().getHours();
  const isEvaluationTime = currentHour % 3 === 0; 

  // Si no toca enviar mensaje, ni evaluar, ni es forzado: Nos apagamos sin gastar API.
  if (!check.shouldTrigger && !isEvaluationTime && !forceSend) {
    console.log(`[Filtro Inteligente] No es hora de envío ni de evaluación. Apagado en <1s para ahorrar API.`);
    process.exit(0);
  }

  const oddsApiKey = process.env.ODDS_API_KEY || config.oddsApiKey || '';
  
  // 5. Descargar partidos (Solo si llegamos hasta aquí)
  console.log('[Cloud Cron] Descargando partidos oficiales de ESPN...');
  const rawMatches = await fetchMatchesDirectlyFromEspn('all', oddsApiKey);
  
  // 6. Evaluar partidos terminados automáticamente
  if (userData && (isEvaluationTime || forceSend)) {
    console.log('[Cloud Cron] Evaluando partidos finalizados y actualizando historial...');
    const previousRecords = userData.records || [];
    const currentWeights = userData.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
    
    const autoEval = evaluateFinishedMatchesAutomatically(
      rawMatches,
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

  // 7. Enviar mensaje a Telegram (Solo si es la hora)
  if (check.shouldTrigger || forceSend) {
    const slotLabel = check.matchedSlot || `${check.localTimeInfo.timeHHMM} (Forzado)`;
    console.log(`[Despertador Activo] Coincidencia: ${slotLabel}. Analizando picks...`);

    const weights = userData?.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
    const enrichedMatches = enrichMatchesWithEngine(rawMatches, weights, bankroll, activeProfile.top5Count || 5, activeProfile);

    const sendResult = await sendTop2UpcomingToTelegram({
      matches: enrichedMatches,
      activeProfile,
      bankroll,
      config,
      slotLabel,
    });

    if (!sendResult.ok) {
      console.error('[Telegram Error]', sendResult.error);
      process.exit(1);
    }

    console.log(`[Telegram Éxito] Enviados ${sendResult.sentCount} picks.`);

    // Guardar registro para no duplicar envío en la misma ventana
    if (check.slotDedupeKey) {
      config.lastSentMap = { ...(config.lastSentMap || {}), [check.slotDedupeKey]: new Date().toISOString() };
      await redis.set(SCHEDULE_KEY, JSON.stringify(config));
    }
  } else {
    console.log(`[Cloud Cron] Evaluación completada. No es hora de envío a Telegram.`);
  }

  process.exit(0);
}

runCloudCron().catch((err) => {
  console.error('[Fatal Cloud Cron Error]:', err);
  process.exit(1);
});
