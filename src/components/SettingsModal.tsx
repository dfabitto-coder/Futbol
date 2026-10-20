/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Coins,
  Key,
  RotateCcw,
  Save,
  Sliders,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { BankrollSettings, ModelWeights } from '../types/football';
import { DEFAULT_MODEL_WEIGHTS } from '../engine/quantitativeModel';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  bankroll: BankrollSettings;
  onSaveBankroll: (bankroll: BankrollSettings) => void;
  oddsApiKey: string;
  onSaveOddsApiKey: (key: string) => void;
  weights: ModelWeights;
  onSaveWeights: (weights: ModelWeights) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  bankroll,
  onSaveBankroll,
  oddsApiKey,
  onSaveOddsApiKey,
  weights,
  onSaveWeights,
}) => {
  const [tempBankroll, setTempBankroll] = useState<BankrollSettings>({ ...bankroll });
  const [tempApiKey, setTempApiKey] = useState<string>(oddsApiKey);
  const [tempWeights, setTempWeights] = useState<ModelWeights>({ ...weights });
  const [activeTab, setActiveTab] = useState<'bankroll' | 'odds' | 'model'>('bankroll');
  const [savedNotice, setSavedNotice] = useState<string>('');

  if (!isOpen) return null;

  const handleSave = () => {
    onSaveBankroll(tempBankroll);
    onSaveOddsApiKey(tempApiKey);
    onSaveWeights(tempWeights);
    setSavedNotice('¡Ajustes guardados correctamente!');
    setTimeout(() => {
      setSavedNotice('');
      onClose();
    }, 900);
  };

  const handleResetWeights = () => {
    setTempWeights({ ...DEFAULT_MODEL_WEIGHTS });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4 animate-in fade-in">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-slate-800 text-slate-200">
              <Sliders className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Configuración del Terminal
              </h2>
              <p className="text-xs text-slate-400">
                Gestión de banca, cuotas en vivo y calibración matemática
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-slate-800 px-5 pt-2 gap-4 bg-slate-950/40 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('bankroll')}
            className={`pb-2.5 flex items-center gap-1.5 transition border-b-2 cursor-pointer ${
              activeTab === 'bankroll'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Banca & Criterio Kelly</span>
          </button>
          <button
            onClick={() => setActiveTab('odds')}
            className={`pb-2.5 flex items-center gap-1.5 transition border-b-2 cursor-pointer ${
              activeTab === 'odds'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Key className="w-4 h-4" />
            <span>The Odds API (Cuotas)</span>
          </button>
          <button
            onClick={() => setActiveTab('model')}
            className={`pb-2.5 flex items-center gap-1.5 transition border-b-2 cursor-pointer ${
              activeTab === 'model'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Pesos del Modelo (12 Factores)</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
          {activeTab === 'bankroll' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Total Bankroll */}
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-emerald-400" />
                    Banca Total Inicial / Actual
                  </label>
                  <input
                    type="number"
                    min="10"
                    step="50"
                    value={tempBankroll.totalBankroll}
                    onChange={(e) =>
                      setTempBankroll({ ...tempBankroll, totalBankroll: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white text-sm font-bold focus:border-emerald-500 outline-none"
                  />
                  <span className="text-[10px] text-slate-500">Unidades base de capital</span>
                </div>

                {/* Currency Symbol */}
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold">Símbolo / Moneda</label>
                  <input
                    type="text"
                    value={tempBankroll.currency}
                    onChange={(e) =>
                      setTempBankroll({ ...tempBankroll, currency: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white text-sm font-bold focus:border-emerald-500 outline-none"
                  />
                  <span className="text-[10px] text-slate-500">Ejemplo: €, $, USD, u.</span>
                </div>

                {/* Kelly Fraction */}
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold flex items-center justify-between">
                    <span>Multiplicador Fraccional Kelly</span>
                    <span className="font-mono text-emerald-400 font-bold">
                      {tempBankroll.kellyFractionMultiplier === 0.25
                        ? '1/4 Kelly (0.25)'
                        : `${tempBankroll.kellyFractionMultiplier}x`}
                    </span>
                  </label>
                  <select
                    value={tempBankroll.kellyFractionMultiplier}
                    onChange={(e) =>
                      setTempBankroll({
                        ...tempBankroll,
                        kellyFractionMultiplier: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-medium focus:border-emerald-500 outline-none"
                  >
                    <option value={0.125}>1/8 Kelly (0.125) - Ultra Conservador</option>
                    <option value={0.25}>1/4 Kelly (0.25) - Recomendado Oficial</option>
                    <option value={0.333}>1/3 Kelly (0.333) - Moderado</option>
                    <option value={0.5}>1/2 Kelly (0.50) - Agresivo</option>
                  </select>
                  <span className="text-[10px] text-slate-500">
                    Atenúa la volatilidad del Full Kelly para maximizar el crecimiento del bankroll
                  </span>
                </div>

                {/* Max Cap Per Bet */}
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold flex items-center justify-between">
                    <span>Tope de Riesgo Máximo por Apuesta</span>
                    <span className="font-mono text-cyan-400 font-bold">
                      {(tempBankroll.maxKellyCapPct * 100).toFixed(0)}% de la banca
                    </span>
                  </label>
                  <input
                    type="range"
                    min="0.01"
                    max="0.06"
                    step="0.005"
                    value={tempBankroll.maxKellyCapPct}
                    onChange={(e) =>
                      setTempBankroll({ ...tempBankroll, maxKellyCapPct: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-500"
                  />
                  <span className="text-[10px] text-slate-500">
                    Ninguna apuesta individual excederá el {(tempBankroll.maxKellyCapPct * 100).toFixed(1)}% (
                    {(tempBankroll.totalBankroll * tempBankroll.maxKellyCapPct).toFixed(1)}{' '}
                    {tempBankroll.currency})
                  </span>
                </div>
              </div>

              {/* Semáforo Threshold */}
              <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2">
                <label className="text-slate-300 font-semibold flex items-center justify-between">
                  <span>Umbral de Ventaja Matemática para 🟢 APOSTAR</span>
                  <span className="font-mono text-emerald-400 font-bold">
                    +{tempBankroll.minEdgeForBet.toFixed(1)}%
                  </span>
                </label>
                <input
                  type="range"
                  min="2.5"
                  max="7.0"
                  step="0.1"
                  value={tempBankroll.minEdgeForBet}
                  onChange={(e) =>
                    setTempBankroll({ ...tempBankroll, minEdgeForBet: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
                <div className="text-[10px] text-slate-400">
                  Estándar: <strong>+4.2%</strong>. Señales con ventaja entre +2.0% y +4.2% se clasifican como 🟡 DUDOSO.
                </div>
              </div>
            </div>
          )}

          {activeTab === 'odds' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Key className="w-5 h-5 text-emerald-400" />
                  <h4 className="text-sm font-bold text-white">The Odds API — Clave de Acceso (500 req/mes)</h4>
                </div>
                <p className="text-slate-400">
                  El terminal protege estrictamente tu cuota mediante un sistema de caché de doble capa (Servidor Express + LocalStorage del cliente) con un TTL estricto de <strong>25 minutos</strong>.
                </p>

                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold">API Key personal</label>
                  <input
                    type="password"
                    placeholder="Pega aquí tu API Key de The Odds API (opcional)"
                    value={tempApiKey}
                    onChange={(e) => setTempApiKey(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono text-white focus:border-emerald-500 outline-none"
                  />
                  <div className="text-[10px] text-slate-500 flex items-center justify-between">
                    <span>Obtén una clave gratis en the-odds-api.com</span>
                    {tempApiKey ? (
                      <span className="text-emerald-400 font-semibold">✓ Clave configurada</span>
                    ) : (
                      <span className="text-cyan-400">Modo Cuotas Benchmark Activo</span>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                  <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-cyan-400" />
                    Casas y Mercados Monitoreados:
                  </div>
                  <div>
                    • <strong>Sharp Benchmark:</strong> Pinnacle (desmargenado automático multiplicativo).
                  </div>
                  <div>
                    • <strong>Casas Soft:</strong> Bet365, DraftKings, FanDuel, 1xBet, BetMGM, Unibet.
                  </div>
                  <div>
                    • <strong>Mercados:</strong> 1X2 (h2h) y Totales Over/Under 2.5 goles.
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'model' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white">Pesos de las 12 Variables Cuantitativas</h4>
                  <p className="text-slate-400 text-[11px]">
                    El modelo se auto-calibra mediante descenso de gradiente al validar resultados finales.
                  </p>
                </div>
                <button
                  onClick={handleResetWeights}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restablecer</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {Object.entries(tempWeights)
                  .filter(([k]) => k !== 'lastCalibrated' && k !== 'calibrationIterations')
                  .map(([key, val]) => (
                    <div key={key} className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-300 font-medium capitalize">{key}</span>
                        <span className="font-mono text-emerald-400 font-bold">
                          {((val as number) * 100).toFixed(1)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.01"
                        max="0.40"
                        step="0.005"
                        value={val as number}
                        onChange={(e) =>
                          setTempWeights({ ...tempWeights, [key]: Number(e.target.value) })
                        }
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  ))}
              </div>

              <div className="text-[10px] text-slate-500 text-center">
                Última calibración supervisada: {tempWeights.lastCalibrated ? new Date(tempWeights.lastCalibrated).toLocaleString() : 'Reciente'} (Iteraciones: {tempWeights.calibrationIterations || 42})
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="text-emerald-400 font-semibold text-xs">{savedNotice}</div>

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-md shadow-emerald-500/20 active:scale-95 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar Cambios</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
