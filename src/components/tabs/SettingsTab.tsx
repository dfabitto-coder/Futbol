/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Cloud,
  Coins,
  ExternalLink,
  Globe,
  Key,
  Save,
  Settings,
  Zap,
} from 'lucide-react';
import { BankrollSettings } from '../../types/football';
import {
  CURRENCY_OPTIONS,
  SupportedCurrency,
  useCurrency,
} from '../../context/CurrencyContext';
import { fetchOddsApiCredits } from '../../services/api'; // 🚨 NUEVA IMPORTACIÓN

interface SettingsTabProps {
  bankroll: BankrollSettings;
  onSaveBankroll: (bankroll: BankrollSettings) => void;
  oddsApiKey: string;
  onSaveOddsApiKey: (key: string) => void;
  currentUserEmail?: string;
  onOpenFirebaseModal: () => void;
  liveOddsMatchesCount?: number;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  bankroll,
  onSaveBankroll,
  oddsApiKey,
  onSaveOddsApiKey,
  currentUserEmail,
  onOpenFirebaseModal,
  liveOddsMatchesCount = 0,
}) => {
  const { currency, setCurrency, formatCurrency } = useCurrency();
  const [tempBankroll, setTempBankroll] = useState<BankrollSettings>({
    ...bankroll,
    currency: currency || bankroll.currency || 'COP',
  });
  const [tempApiKey, setTempApiKey] = useState<string>(oddsApiKey);
  const [savedFeedback, setSavedFeedback] = useState<string>('');
  const [isTestingKey, setIsTestingKey] = useState<boolean>(false);
  const [keyStatus, setKeyStatus] = useState<{ ok?: boolean; message?: string } | null>(
    oddsApiKey?.trim()
      ? {
          ok: true,
          message: `The Odds API activa (${oddsApiKey.trim().slice(0, 6)}••••) • ${
            liveOddsMatchesCount > 0
              ? `${liveOddsMatchesCount} partidos sincronizados con cuotas en vivo`
              : 'Sincronizando cuotas en vivo...'
          }.`,
        }
      : null
  );

  // 🚨 NUEVO ESTADO PARA LOS CRÉDITOS
  const [apiCredits, setApiCredits] = useState<{ remaining: number; used: number } | null>(null);

  // 🚨 NUEVO EFECTO: Consultar créditos al cargar la pestaña
  useEffect(() => {
    if (oddsApiKey?.trim()) {
      fetchOddsApiCredits(oddsApiKey).then((credits) => {
        if (credits) setApiCredits(credits);
      });
    }
  }, [oddsApiKey]);

  useEffect(() => {
    setTempApiKey(oddsApiKey);
  }, [oddsApiKey]);

  useEffect(() => {
    if (oddsApiKey?.trim()) {
      setKeyStatus((prev) => ({
        ok: true,
        message: prev?.message?.includes('Peticiones restantes:')
          ? `${prev.message.split(' • ')[0]} • ${liveOddsMatchesCount} partidos sincronizados con cuotas reales.`
          : `The Odds API activa (${oddsApiKey.trim().slice(0, 6)}••••) • ${liveOddsMatchesCount} partidos sincronizados con cuotas reales.`,
      }));
    }
  }, [oddsApiKey, liveOddsMatchesCount]);

  useEffect(() => {
    setTempBankroll((prev) => ({
      ...prev,
      totalBankroll: bankroll.totalBankroll,
      kellyFractionMultiplier: bankroll.kellyFractionMultiplier,
      currency,
    }));
  }, [bankroll.totalBankroll, bankroll.kellyFractionMultiplier, currency]);

  const handleCurrencyChange = (nextCurrency: SupportedCurrency) => {
    setCurrency(nextCurrency);
    let adjustedTotal = tempBankroll.totalBankroll;
    if (nextCurrency === 'COP' && adjustedTotal <= 10000) {
      adjustedTotal = 1500000;
    } else if ((nextCurrency === 'USD' || nextCurrency === 'EUR') && adjustedTotal >= 100000) {
      adjustedTotal = 1500;
    }

    const updatedBankroll: BankrollSettings = {
      ...tempBankroll,
      totalBankroll: adjustedTotal,
      currency: nextCurrency,
    };
    setTempBankroll(updatedBankroll);
    onSaveBankroll(updatedBankroll);
    setSavedFeedback(`Moneda global actualizada a ${nextCurrency}`);
    setTimeout(() => setSavedFeedback(''), 2500);
  };

  const handleSave = () => {
    const updated: BankrollSettings = {
      ...tempBankroll,
      currency,
    };
    const trimmedKey = tempApiKey.trim();
    onSaveBankroll(updated);
    onSaveOddsApiKey(trimmedKey);
    if (trimmedKey) {
      setKeyStatus({
        ok: true,
        message: `Clave guardada (${trimmedKey.slice(0, 6)}••••) • Actualizando cuotas en vivo de The Odds API...`,
      });
      // Refrescar créditos al guardar
      fetchOddsApiCredits(trimmedKey).then((c) => { if (c) setApiCredits(c); });
    } else {
      setKeyStatus(null);
      setApiCredits(null);
    }
    setSavedFeedback('Ajustes guardados y cuotas actualizadas');
    setTimeout(() => setSavedFeedback(''), 2500);
  };

  const handleTestApiKey = async () => {
    const trimmedKey = tempApiKey.trim();
    if (!trimmedKey) {
      setKeyStatus({ ok: false, message: 'Introduce una clave antes de verificar.' });
      return;
    }
    setIsTestingKey(true);
    setKeyStatus(null);
    try {
      // 🚨 Usamos la función oficial del Paso 1
      const credits = await fetchOddsApiCredits(trimmedKey);
      
      if (credits) {
        onSaveOddsApiKey(trimmedKey);
        setApiCredits(credits);
        setKeyStatus({
          ok: true,
          message: `Conexión exitosa con The Odds API • Sincronizando cuotas reales...`,
        });
      } else {
        setKeyStatus({
          ok: false,
          message: `Clave no válida o límite excedido.`,
        });
      }
    } catch (err: any) {
      setKeyStatus({
        ok: false,
        message: 'No se pudo conectar con el servidor de cuotas.',
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  const quickPresets =
    currency === 'COP'
      ? [50000, 1500000, 3000000, 5000000]
      : [500, 1500, 3000, 5000];

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <Settings className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <span>Ajustes y Fuentes Oficiales</span>
        </h2>

        <div className="flex items-center gap-2">
          {savedFeedback && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {savedFeedback}
            </span>
          )}
          <button
            onClick={handleSave}
            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95 cursor-pointer shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar Ajustes</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: BANCA, MONEDA REGIONAL (COP, USD, EUR) Y SINCRONIZACIÓN */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Bankroll & Global Currency Settings */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Coins className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              <span>Moneda Global, Capital & Kelly</span>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              Activa: {currency} ({formatCurrency(tempBankroll.totalBankroll)})
            </span>
          </div>

          <div className="space-y-3 text-xs">
            {/* Global Currency Selector */}
            <div className="space-y-1.5">
              <label className="text-slate-600 dark:text-slate-400 font-medium block">
                Moneda del Sistema (Reflejada en Picks, Historial y Simulador)
              </label>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold text-slate-900 dark:text-white text-xs outline-none focus:border-emerald-500 cursor-pointer"
              >
                {CURRENCY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label} — Ej: {opt.example}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {CURRENCY_OPTIONS.map((opt) => {
                  const isSelected = currency === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleCurrencyChange(opt.code)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-bold'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-mono text-xs font-bold">{opt.code}</div>
                      <div className="text-[10px] opacity-80 truncate">{opt.example}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Total Bankroll Input */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-slate-600 dark:text-slate-400 font-medium">
                  Banca Total ({currency})
                </label>
                <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(tempBankroll.totalBankroll)}
                </span>
              </div>
              <input
                type="number"
                min={currency === 'COP' ? 50000 : 10}
                step={currency === 'COP' ? 50000 : 50}
                value={tempBankroll.totalBankroll}
                onChange={(e) => {
                  let nextVal = Number(e.target.value);
                  if (currency === 'COP' && nextVal < 50000) {
                    nextVal = 50000;
                  }
                  const nextBankroll = { ...tempBankroll, totalBankroll: nextVal, currency };
                  setTempBankroll(nextBankroll);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-slate-900 dark:text-white text-sm font-bold outline-none focus:border-emerald-500"
              />
              <div className="flex flex-wrap items-center gap-1 pt-1">
                {quickPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      const updated = { ...tempBankroll, totalBankroll: preset, currency };
                      setTempBankroll(updated);
                      onSaveBankroll(updated);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 text-[10px] font-mono text-slate-700 dark:text-slate-300 transition cursor-pointer"
                  >
                    {formatCurrency(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-slate-600 dark:text-slate-400 font-medium">Criterio Kelly Fraccional</label>
              <select
                value={tempBankroll.kellyFractionMultiplier}
                onChange={(e) =>
                  setTempBankroll({ ...tempBankroll, kellyFractionMultiplier: Number(e.target.value) })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs outline-none"
              >
                <option value={0.125}>1/8 Kelly (Conservador)</option>
                <option value={0.25}>1/4 Kelly (Recomendado)</option>
                <option value={0.333}>1/3 Kelly (Moderado)</option>
                <option value={0.5}>1/2 Kelly (Agresivo)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Cloud Sync by Email */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3.5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <Cloud className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span>Sincronización en la Nube (Upstash Redis)</span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-slate-500 dark:text-slate-400 text-[11px]">Correo conectado</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5 font-mono text-xs">
                  {currentUserEmail || 'No conectado'}
                </div>
              </div>
              <button
                onClick={onOpenFirebaseModal}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-medium text-xs transition cursor-pointer shadow-xs"
              >
                {currentUserEmail ? 'Cambiar Correo' : 'Conectar Correo'}
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Puedes sincronizar con cualquier correo electrónico sin contraseñas ni inicios de sesión de terceros. Los datos se persisten de forma segura en Upstash Redis y en almacenamiento local.
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 2: FUENTES DE DATOS REALES EN TIEMPO REAL (100% TRANSPARENCIA) */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3.5 shadow-xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Fuentes de Datos Reales en Tiempo Real (Cero Datos Simulados)
            </h3>
          </div>
          <span className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            EN VIVO Y DIRECTO
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {/* Source 1: ESPN */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-500" />
                ESPN Official Sports Scoreboard
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-semibold">Oficial REST</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Datos oficiales de torneos, partidos, marcadores en directo, minutos de juego, xG medio, córners, tarjetas y clasificaciones.
            </p>
            <div className="pt-1 font-mono text-[10px] text-slate-500 space-y-0.5">
              <div>• Liga BetPlay Colombia: <span className="text-slate-700 dark:text-slate-300">site.api.espn.com/.../col.1/scoreboard</span></div>
              <div>• Premier League & LaLiga: <span className="text-slate-700 dark:text-slate-300">site.api.espn.com/.../eng.1 & esp.1</span></div>
              <div>• Champions League: <span className="text-slate-700 dark:text-slate-300">site.api.espn.com/.../uefa.champions/scoreboard</span></div>
              <div>• Copa Libertadores & Liga MX: <span className="text-slate-700 dark:text-slate-300">site.api.espn.com/.../conmebol.libertadores & mex.1</span></div>
            </div>
          </div>

          {/* Source 2: Bookmakers & Pinnacle */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-500" />
                Cuotas de Casas de Apuestas & Pinnacle Sharp
              </span>
              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono font-semibold">The Odds API</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Benchmark de cuotas desmargenadas de Pinnacle Sports y casas recreativas (Bet365, DraftKings, 1xBet, FanDuel, Unibet).
            </p>
            <div className="pt-1 font-mono text-[10px] text-slate-500 space-y-0.5">
              <div>• Proveedor: <span className="text-slate-700 dark:text-slate-300">api.the-odds-api.com/v4/sports/...</span></div>
              <div>• Mercados sincronizados: <span className="text-slate-700 dark:text-slate-300">1X2, Over/Under 2.5, BTTS, Hándicap Asiático</span></div>
              <div>• Margen Sharp: <span className="text-slate-700 dark:text-slate-300">Desmargenado bivariado de Pinnacle (2.0% - 2.8%)</span></div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 3: THE ODDS API KEY INPUT & VERIFICATION */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3 shadow-xs">
        <div className="flex items-center gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
          <Key className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
            Clave de The Odds API (Opcional para Cuotas Sharp Dedicadas)
          </h3>
        </div>

        <div className="space-y-2 text-xs">
          <p className="text-slate-600 dark:text-slate-400 text-[11px]">
            Puedes registrar tu propia API Key gratuita de <strong>The Odds API</strong> (plan de 500 peticiones gratis mensuales) para conectar directamente con las cuotas en vivo de Pinnacle y Bet365:
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              placeholder="Pega aquí tu The Odds API Key (ej. a1b2c3d4e5f6...)"
              value={tempApiKey}
              onChange={(e) => setTempApiKey(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
            />
            <button
              onClick={handleTestApiKey}
              disabled={isTestingKey}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs transition cursor-pointer shrink-0"
            >
              {isTestingKey ? 'Verificando...' : 'Probar Conexión'}
            </button>
          </div>

          {/* 🚨 NUEVO WIDGET: Mostrar créditos disponibles */}
          {apiCredits && (
            <div className="flex gap-4 p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800">
              <div>
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold block">Peticiones Restantes</span>
                <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">{apiCredits.remaining}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">Peticiones Usadas</span>
                <span className="font-mono text-sm font-bold text-slate-700 dark:text-slate-300">{apiCredits.used}</span>
              </div>
            </div>
          )}

          {keyStatus && (
            <div
              className={`p-2.5 rounded-xl border text-xs font-mono ${
                keyStatus.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
              }`}
            >
              {keyStatus.message}
            </div>
          )}

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1">
            <span>¿No tienes clave? El sistema utiliza el feed oficial integrado con caché inteligente de 25 minutos.</span>
            <a
              href="https://the-odds-api.com"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-medium"
            >
              <span>Obtener API Key Gratis</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
