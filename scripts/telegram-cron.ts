/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Despertador en la Nube (GitHub Actions - cada 10 minutos):
 * 1. Lee los horarios guardados en Firebase Firestore (/notifications_config/telegram_schedule).
 * 2. Filtro inteligente de cuota (1 seg): Compara la hora actual del país con las horas de Firebase.
 *    Si no es la hora programada, se apaga en <1 segundo sin gastar peticiones de la API.
 * 3. Envío directo a Telegram: Si es una de las horas programadas, analiza los partidos que
 *    aún no han comenzado y envía los 2 primeros de Top Valor individualmente con todos los detalles.
 */

import { initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  DEFAULT_TELEGRAM_BOT_TOKEN,
  DEFAULT_TELEGRAM_CHAT_ID,
  evaluateSmartQuotaSchedule,
  getDefaultNotificationConfig,
  NotificationScheduleConfig,
  sendTop2UpcomingToTelegram,
} from '../src/services/telegramNotifications';
import { fetchRealMatchesFromEspnClient } from '../src/services/espnDirect';
import { enrichMatchesWithEngine } from '../src/services/api';
import { DEFAULT_MODEL_WEIGHTS } from '../src/engine/quantitativeModel';
import { DEFAULT_BANKROLL } from '../src/engine/valueBetting';
import { SearchProfile } from '../src/types/football';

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
  const startMs = Date.now();
  const forceSend = process.env.FORCE_SEND === 'true';

  // 1. Conectar a Firebase Firestore y leer horarios (< 1s)
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  const configRef = doc(db, 'notifications_config', 'telegram_schedule');

  let config: NotificationScheduleConfig = getDefaultNotificationConfig();
  try {
    const snap = await getDoc(configRef);
    if (snap.exists()) {
      config = {
        ...config,
        ...(snap.data() as NotificationScheduleConfig),
      };
    }
  } catch (err: any) {
    console.warn('[Cloud Cron] Aviso leyendo Firestore, usando configuración base:', err?.message);
  }

  if (process.env.TELEGRAM_BOT_TOKEN) {
    config.telegramBotToken = process.env.TELEGRAM_BOT_TOKEN;
  }
  if (process.env.TELEGRAM_CHAT_ID) {
    config.telegramChatId = process.env.TELEGRAM_CHAT_ID;
  }
  if (!config.telegramBotToken) config.telegramBotToken = DEFAULT_TELEGRAM_BOT_TOKEN;
  if (!config.telegramChatId) config.telegramChatId = DEFAULT_TELEGRAM_CHAT_ID;

  // 2. Filtro Inteligente de Cuota (1 segundo)
  const check = evaluateSmartQuotaSchedule(config, 10, new Date());
  const elapsedFilterMs = Date.now() - startMs;

  if (!check.shouldTrigger && !forceSend) {
    console.log(`[Filtro Inteligente ${elapsedFilterMs}ms] ${check.reason}`);
    process.exit(0);
  }

  const slotLabel = check.matchedSlot || `${check.localTimeInfo.timeHHMM} (Forzado)`;
  console.log(
    `[Despertador Activo] Coincidencia de horario: ${slotLabel} en ${config.timezone}. Analizando partidos por comenzar...`
  );

  // 3. Analizar partidos que aún no han comenzado y obtener Top 2 Valor
  const activeProfile = config.activeProfile || DEFAULT_CRON_PROFILE;
  const bankroll = config.bankroll || DEFAULT_BANKROLL;
  const weights = config.weights || activeProfile.weights || DEFAULT_MODEL_WEIGHTS;
  const oddsApiKey = process.env.ODDS_API_KEY || config.oddsApiKey || '';

  const rawMatches = await fetchRealMatchesFromEspnClient('all', oddsApiKey);
  const enrichedMatches = enrichMatchesWithEngine(
    rawMatches,
    weights,
    bankroll,
    activeProfile.top5Count || 5,
    activeProfile
  );

  // 4. Enviar los 2 primeros del Top Valor individualmente y con todos los detalles a Telegram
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

  console.log(
    `[Telegram Éxito] Enviados ${sendResult.sentCount} picks individuales a Chat ID ${config.telegramChatId}.`
  );

  // 5. Registrar envío en Firebase para no duplicar dentro de la misma ventana de 10 minutos
  if (check.slotDedupeKey) {
    const nextSentMap = {
      ...(config.lastSentMap || {}),
      [check.slotDedupeKey]: new Date().toISOString(),
    };
    try {
      await setDoc(
        configRef,
        {
          lastSentMap: nextSentMap,
          lastExecutionLog: {
            timestamp: new Date().toISOString(),
            status: sendResult.sentCount > 0 ? 'sent' : 'no_picks',
            message: `Enviados ${sendResult.sentCount} picks de Top Valor en horario ${slotLabel}`,
            slot: slotLabel,
          },
        },
        { merge: true }
      );
    } catch (err: any) {
      console.warn('[Cloud Cron] No se pudo actualizar lastSentMap en Firestore:', err?.message);
    }
  }

  process.exit(0);
}

runCloudCron().catch((err) => {
  console.error('[Fatal Cloud Cron Error]:', err);
  process.exit(1);
});
