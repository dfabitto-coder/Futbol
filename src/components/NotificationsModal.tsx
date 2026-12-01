/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  Clock,
  Cloud,
  Globe,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  BankrollSettings,
  Match,
  ModelWeights,
  SearchProfile,
} from '../types/football';
import {
  COUNTRY_TIMEZONES,
  DEFAULT_TELEGRAM_BOT_TOKEN,
  DEFAULT_TELEGRAM_CHAT_ID,
  extractTelegramBotToken,
  getLocalTimeInTimezone,
  NotificationScheduleConfig,
  selectTopUpcomingValuePicks,
  sendTop2UpcomingToTelegram,
} from '../services/telegramNotifications';
import { saveNotificationConfigToFirestore } from '../firebase/userSync';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: NotificationScheduleConfig;
  onSaveConfig: (newConfig: NotificationScheduleConfig) => void;
  matches: Match[];
  activeProfile: SearchProfile;
  bankroll: BankrollSettings;
  weights: ModelWeights;
  oddsApiKey: string;
  currentUserEmail?: string | null;
}

const DEFAULT_SLOT_FALLBACKS = ['10:00', '16:00', '22:00', '13:00', '19:00'];

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  matches,
  activeProfile,
  bankroll,
  weights,
  oddsApiKey,
  currentUserEmail,
}) => {
  const [enabled, setEnabled] = useState<boolean>(config.enabled ?? true);
  const [timesPerDay, setTimesPerDay] = useState<1 | 2 | 3 | 4 | 5>(
    (config.timesPerDay as 1 | 2 | 3 | 4 | 5) || 3
  );
  const [schedules, setSchedules] = useState<string[]>(() => {
    const base = Array.isArray(config.schedules) && config.schedules.length > 0
      ? [...config.schedules]
      : ['10:00', '16:00', '22:00'];
    while (base.length < 5) {
      base.push(DEFAULT_SLOT_FALLBACKS[base.length] || '12:00');
    }
    return base;
  });
  const [timezone, setTimezone] = useState<string>(config.timezone || 'America/Bogota');
  const [telegramChatId, setTelegramChatId] = useState<string>(
    config.telegramChatId || DEFAULT_TELEGRAM_CHAT_ID
  );
  const [telegramBotTokenInput, setTelegramBotTokenInput] = useState<string>(
    config.telegramBotToken || DEFAULT_TELEGRAM_BOT_TOKEN
  );

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isTestingSend, setIsTestingSend] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [currentClock, setCurrentClock] = useState<Date>(() => new Date());

  // Sync internal state when modal opens
  useEffect(() => {
    if (isOpen) {
      setEnabled(config.enabled ?? true);
      setTimesPerDay((config.timesPerDay as 1 | 2 | 3 | 4 | 5) || 3);
      const base = Array.isArray(config.schedules) && config.schedules.length > 0
        ? [...config.schedules]
        : ['10:00', '16:00', '22:00'];
      while (base.length < 5) {
        base.push(DEFAULT_SLOT_FALLBACKS[base.length] || '12:00');
      }
      setSchedules(base);
      setTimezone(config.timezone || 'America/Bogota');
      setTelegramChatId(config.telegramChatId || DEFAULT_TELEGRAM_CHAT_ID);
      setTelegramBotTokenInput(config.telegramBotToken || DEFAULT_TELEGRAM_BOT_TOKEN);
      setStatusMsg('');
      setErrorMsg('');
    }
  }, [isOpen, config]);

  // Live clock for user's country timezone
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setCurrentClock(new Date()), 5000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const localTimeInfo = useMemo(
    () => getLocalTimeInTimezone(timezone, currentClock),
    [timezone, currentClock]
  );

  const upcomingTop2Preview = useMemo(
    () => selectTopUpcomingValuePicks(matches, activeProfile, 1),
    [matches, activeProfile]
  );

  if (!isOpen) return null;

  const handleScheduleChange = (index: number, newTime: string) => {
    setSchedules((prev) => {
      const copy = [...prev];
      copy[index] = newTime;
      return copy;
    });
  };

  const handleHourPartChange = (index: number, newHour: string) => {
    const current = schedules[index] || '10:00';
    const [, minPart = '00'] = current.split(':');
    handleScheduleChange(index, `${newHour.padStart(2, '0')}:${minPart.padStart(2, '0')}`);
  };

  const handleMinutePartChange = (index: number, newMin: string) => {
    const current = schedules[index] || '10:00';
    const [hourPart = '10'] = current.split(':');
    handleScheduleChange(index, `${hourPart.padStart(2, '0')}:${newMin.padStart(2, '0')}`);
  };

  const buildPayloadConfig = (): NotificationScheduleConfig => {
    const cleanToken = extractTelegramBotToken(telegramBotTokenInput);
    const activeSlots = schedules.slice(0, timesPerDay).map((s) => {
      const m = (s || '').trim().match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return '10:00';
      return `${String(parseInt(m[1], 10)).padStart(2, '0')}:${String(parseInt(m[2], 10)).padStart(2, '0')}`;
    });

    return {
      ...config,
      enabled,
      timesPerDay,
      schedules: activeSlots,
      timezone,
      telegramChatId: (telegramChatId || DEFAULT_TELEGRAM_CHAT_ID).trim(),
      telegramBotToken: cleanToken,
      activeProfile,
      bankroll,
      weights,
      oddsApiKey,
      updatedAt: new Date().toISOString(),
    };
  };

  const handleSaveAndClose = async () => {
    setIsSaving(true);
    setErrorMsg('');
    setStatusMsg('Guardando horarios en la nube...');

    try {
      const nextConfig = buildPayloadConfig();
      
      // Guardamos en Upstash usando el puente
      await saveNotificationConfigToFirestore(nextConfig, currentUserEmail ?? null);
      
      // Actualizamos el estado de la App con el objeto local (evita el undefined)
      onSaveConfig(nextConfig);
      
      setStatusMsg('¡Horarios registrados en tu base de datos!');
      setTimeout(() => {
        setStatusMsg('');
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar en la nube.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTestNow = async () => {
    setIsTestingSend(true);
    setErrorMsg('');
    setStatusMsg('Analizando partidos por comenzar y enviando Top 2 Valor a Telegram...');

    try {
      const currentConfig = buildPayloadConfig();
      
      // Guardamos en Upstash
      await saveNotificationConfigToFirestore(currentConfig, currentUserEmail ?? null);
      onSaveConfig(currentConfig);

      // Enviamos a Telegram usando el objeto local
      const res = await sendTop2UpcomingToTelegram({
        matches,
        activeProfile,
        bankroll,
        config: currentConfig, 
        slotLabel: `Prueba Manual (${localTimeInfo.timeHHMM})`,
      });

      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo enviar el mensaje a Telegram. Verifica Token y Chat ID.');
        setStatusMsg('');
      } else if (res.sentCount === 0) {
        setStatusMsg('Enviado aviso a Telegram: No hay partidos sin comenzar que pasen los filtros actuales.');
      } else {
        setStatusMsg(
          `¡Enviados ${res.sentCount} picks individuales del Top Valor a tu Telegram (${currentConfig.telegramChatId})!`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error enviando a Telegram.');
      setStatusMsg('');
    } finally {
      setIsTestingSend(false);
    }
  };

  const hoursList = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const minutesList = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-in fade-in">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col text-slate-900 dark:text-slate-100 my-auto max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <span>Notificaciones Cloud &amp; Envío Directo a Telegram</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                    enabled
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {enabled ? 'ACTIVO' : 'PAUSADO'}
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Upstash Cloud Sync • GitHub Actions (cada 10 min) • Filtro Inteligente 1s • Top 2 Valor
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Enable / Disable Master Switch */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-emerald-500" />
                <span>Activar Alertas Automáticas en Telegram</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                En tus horas programadas analiza los partidos que aún no han comenzado y envía los 2 primeros de Top Valor individualmente.
              </div>
            </div>

            <button
              type="button"
              onClick={() => setEnabled((prev) => !prev)}
              className={`px-3.5 py-1.5 rounded-lg font-bold text-xs transition cursor-pointer shrink-0 border ${
                enabled
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-xs'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
            >
              {enabled ? '🔔 Activado' : '🔕 Desactivado'}
            </button>
          </div>

          {/* Step 1: Frequency (1 to 5 times per day) & Exact Hours */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-500" />
                  <span>1. ¿Cuántas veces al día quieres el análisis? (1 a 5)</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Elige la cantidad de envíos diarios y configura cualquier hora exacta (00:00 a 23:59).
                </div>
              </div>

              {/* 1 to 5 Selector Buttons */}
              <div className="flex items-center gap-1.5">
                {([1, 2, 3, 4, 5] as const).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setTimesPerDay(num)}
                    className={`w-8 h-8 rounded-lg font-mono font-bold text-xs transition cursor-pointer border ${
                      timesPerDay === num
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* Exact Time Pickers (Allows ANY hour & minute of the day) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Horas exactas programadas ({timesPerDay} {timesPerDay === 1 ? 'envío al día' : 'envíos al día'}):
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTimesPerDay(3);
                    setSchedules(['10:00', '16:00', '22:00', '13:00', '19:00']);
                  }}
                  className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Restaurar ej. 10:00, 16:00, 22:00
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Array.from({ length: timesPerDay }).map((_, idx) => {
                  const val = schedules[idx] || '10:00';
                  const [hh = '10', mm = '00'] = val.split(':');
                  return (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-mono font-bold text-[10px] flex items-center justify-center">
                          #{idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Envío {idx + 1}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {/* Hour dropdown (00-23) */}
                        <select
                          value={hh.padStart(2, '0')}
                          onChange={(e) => handleHourPartChange(idx, e.target.value)}
                          aria-label={`Hora envío ${idx + 1}`}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          {hoursList.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <span className="font-mono font-bold text-slate-400">:</span>
                        {/* Minute dropdown (00-59) */}
                        <select
                          value={mm.padStart(2, '0')}
                          onChange={(e) => handleMinutePartChange(idx, e.target.value)}
                          aria-label={`Minuto envío ${idx + 1}`}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          {minutesList.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>

                        {/* Native time input for direct typing */}
                        <input
                          type="time"
                          value={`${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`}
                          onChange={(e) => {
                            if (e.target.value) handleScheduleChange(idx, e.target.value);
                          }}
                          className="sr-only"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Country / Timezone Selector for Smart Quota Filter */}
            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Zona Horaria de tu País:</span>
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                >
                  {COUNTRY_TIMEZONES.map((item) => (
                    <option key={item.tz} value={item.tz}>
                      {item.flag} {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-mono text-emerald-700 dark:text-emerald-300 font-bold">
                    Hora Actual en tu País
                  </div>
                  <div className="text-sm font-mono font-extrabold text-slate-900 dark:text-white">
                    {localTimeInfo.timeHHMM} <span className="text-[10px] font-normal text-slate-500">({localTimeInfo.dateKey})</span>
                  </div>
                </div>
                <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
              </div>
            </div>
          </div>

          {/* Step 2: Telegram Bot & Chat ID Configuration */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-emerald-500" />
                <span>2. Conexión Directa a Telegram (Top 2 Valor Individual)</span>
              </div>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                Chat ID: {telegramChatId}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Chat ID de Telegram
                </label>
                <input
                  type="text"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="5768108940"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Bot Token (o URL de getUpdates)
                </label>
                <input
                  type="text"
                  value={telegramBotTokenInput}
                  onChange={(e) => setTelegramBotTokenInput(e.target.value)}
                  placeholder="8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Preview of Upcoming Top 2 Value Picks to be sent */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-500" />
                  <span>"Vista previa: El Mejor Pick de Top Valor (Top 1)". (Partidos no iniciados)</span>
                </span>
                <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  {upcomingTop2Preview.length} listos
                </span>
              </div>

              {upcomingTop2Preview.length === 0 ? (
                <div className="text-[11px] text-slate-500">
                  No hay partidos por comenzar que pasen los filtros actuales en este instante.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {upcomingTop2Preview.map((item, i) => (
                    <div
                      key={`${item.match.id}_${item.signal.pick}`}
                      className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] space-y-0.5"
                    >
                      <div className="font-bold text-emerald-600 dark:text-emerald-400 font-mono text-[10px]">
                        TOP #{i + 1} • Edge +{item.signal.edgePct.toFixed(1)}% • @{item.signal.bestOdds.toFixed(2)}
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {item.match.homeTeam.name} vs {item.match.awayTeam.name}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 break-words">
                        {item.signal.selectionName}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleSendTestNow}
                disabled={isTestingSend}
                className="w-full py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {isTestingSend ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Enviando los 2 primeros de Top Valor a Telegram...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Probar envío a Telegram ahora (Enviar Top 2 Valor individualmente)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Step 3: Cloud Architecture Summary */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-emerald-500" />
              <span>Arquitectura de Despertador en la Nube Activada:</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600 dark:text-slate-400">
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                <strong className="text-slate-900 dark:text-white">1. Guardado en Upstash:</strong> Al pulsar Guardar y Cerrar, tus {timesPerDay} horarios ({schedules.slice(0, timesPerDay).join(', ')}) quedan registrados en la nube.
              </div>
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                <strong className="text-slate-900 dark:text-white">2. Despertador GitHub Actions:</strong> Workflow <code>telegram-notifier.yml</code> programado cada 10 minutos (<code>*/10 * * * *</code>) sin costo.
              </div>
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                <strong className="text-slate-900 dark:text-white">3. Filtro Inteligente de Cuota:</strong> Compara la hora de {timezone} con Upstash; si no es tu hora, se apaga en 1 segundo sin gastar API.
              </div>
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                <strong className="text-slate-900 dark:text-white">4. Envío Directo a Telegram:</strong> Analiza solo partidos sin comenzar y envía los 2 primeros de Top Valor individualmente con todos los detalles.
              </div>
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-center font-medium">
              {statusMsg}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer Actions: Guardar y Cerrar */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleSaveAndClose}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 transition cursor-pointer shadow-sm"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Guardando en la nube...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Guardar y Cerrar</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
