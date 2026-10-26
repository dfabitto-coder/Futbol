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
import { enrichMatchesWithEngine } from '../src/services/api';
import { DEFAULT_MODEL_WEIGHTS } from '../src/engine/quantitativeModel';
import { DEFAULT_BANKROLL } from '../src/engine/valueBetting';
import { SearchProfile } from '../src/types/football';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// Leer el correo desde los secretos de GitHub
const MY_EMAIL = process.env.MY_EMAIL || 'default';
const SCHEDULE_KEY = `${MY_EMAIL}:telegram_schedule`;
const USER_DATA_KEY = `${MY_EMAIL}:user_data`; // <-- NUEVA LLAVE EN TIEMPO REAL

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
  const startMs = Date.now();
  const forceSend = process.env.FORCE_SEND === 'true';

  // 1. Leer configuración de horario desde UPSTASH
  let config: NotificationScheduleConfig = getDefaultNotificationConfig();
  try {
    const savedConfig = await redis.get<NotificationScheduleConfig>(SCHEDULE_KEY);
    if (savedConfig) {
      config = { ...config, ...savedConfig };
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Aviso leyendo Upstash (Schedule), usando configuración base:', err?.message);
  }

  if (process.env.TELEGRAM_BOT_TOKEN) config.telegramBotToken = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.TELEGRAM_CHAT_ID) config.telegramChatId = process.env.TELEGRAM_CHAT_ID;
  if (!config.telegramBotToken) config.telegramBotToken = DEFAULT_TELEGRAM_BOT_TOKEN;
  if (!config.telegramChatId) config.telegramChatId = DEFAULT_TELEGRAM_CHAT_ID;

  // 2. Filtro Inteligente
  const check = evaluateSmartQuotaSchedule(config, 45, new Date());
  const elapsedFilterMs = Date.now() - startMs;

  if (!check.shouldTrigger && !forceSend) {
    console.log(`[Filtro Inteligente ${elapsedFilterMs}ms] ${check.reason}`);
    process.exit(0);
  }

  const slotLabel = check.matchedSlot || `${check.localTimeInfo.timeHHMM} (Forzado)`;
  console.log(`[Despertador Activo] Coincidencia: ${slotLabel}. Analizando partidos...`);

  // 3. Leer datos EN TIEMPO REAL desde user_data (La misma que usa la App)
  let activeProfile: SearchProfile = config.activeProfile || DEFAULT_CRON_PROFILE;
  let bankroll = config.bankroll || DEFAULT_BANKROLL;
  
  try {
    const userData = await redis.get<any>(USER_DATA_KEY);
    if (userData) {
      // Obtener la banca real de la App
      if (userData.bankroll) {
        bankroll = userData.bankroll;
      }
      // Obtener los perfiles reales de la App
      if (userData.profiles && Array.isArray(userData.profiles) && userData.profiles.length > 0) {
        // Buscamos el perfil por defecto (el que editas en la App) o usamos el primero
        const appProfile = userData.profiles.find((p: any) => p.id === 'profile_default') || userData.profiles[0];
        if (appProfile) {
          activeProfile = appProfile;
        }
      }
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Aviso leyendo Upstash (UserData), usando config de schedule:', err?.message);
  }

  // Sincronizar el objeto config para que `sendTop2...` use los datos reales
  config.activeProfile = activeProfile;
  config.bankroll = bankroll;

  const weights = activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
  const oddsApiKey = process.env.ODDS_API_KEY || config.oddsApiKey || '';

  const rawMatches = await fetchMatchesDirectlyFromEspn('all', oddsApiKey);
  const enrichedMatches = enrichMatchesWithEngine(rawMatches, weights, bankroll, activeProfile.top5Count || 5, activeProfile);

  // 4. Enviar a Telegram (usando el perfil y banca en tiempo real)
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

  console.log(`[Telegram Éxito] Enviados ${sendResult.sentCount} picks a Chat ID ${config.telegramChatId}.`);

  // 5. Guardar registro en UPSTASH (en la llave de schedule)
  if (check.slotDedupeKey) {
    const nextSentMap = {
      ...(config.lastSentMap || {}),
      [check.slotDedupeKey]: new Date().toISOString(),
    };
    try {
      config.lastSentMap = nextSentMap;
      config.lastExecutionLog = {
        timestamp: new Date().toISOString(),
        status: sendResult.sentCount > 0 ? 'sent' : 'no_picks',
        message: `Enviados ${sendResult.sentCount} picks en horario ${slotLabel}`,
        slot: slotLabel,
      };
      await redis.set(SCHEDULE_KEY, JSON.stringify(config));
    } catch (err: any) {
      console.warn('[Cloud Cron] No se pudo guardar en Upstash:', err?.message);
    }
  }

  process.exit(0);
}

runCloudCron().catch((err) => {
  console.error('[Fatal Cloud Cron Error]:', err);
  process.exit(1);
});
