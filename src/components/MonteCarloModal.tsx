/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  HelpCircle,
  Percent,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { runMonteCarloSimulation } from '../engine/monteCarloSimulator';
import { BankrollSettings, ValueEdgeSignal } from '../types/football';
import { useCurrency } from '../context/CurrencyContext';

interface MonteCarloModalProps {
  isOpen: boolean;
  onClose: () => void;
  signals: ValueEdgeSignal[];
  bankroll: BankrollSettings;
  onApplyDynamicKelly: (newMultiplier: number) => void;
}

export const MonteCarloModal: React.FC<MonteCarloModalProps> = ({
  isOpen,
  onClose,
  signals,
  bankroll,
  onApplyDynamicKelly,
}) => {
  const { formatCurrency } = useCurrency();
  const [totalBets, setTotalBets] = useState<number>(100);
  const [iterations] = useState<number>(5000);
  const [appliedNotification, setAppliedNotification] = useState<boolean>(false);
  const [simSeed, setSimSeed] = useState<number>(0);

  // Run simulation reactively when bets or seed changes
  const result = useMemo(() => {
    return runMonteCarloSimulation(signals, bankroll, totalBets, iterations);
  }, [signals, bankroll, totalBets, iterations, simSeed]);

  if (!isOpen) return null;

  const handleApply = () => {
    onApplyDynamicKelly(result.dynamicKellySuggested);
    setAppliedNotification(true);
    setTimeout(() => {
      setAppliedNotification(false);
    }, 3000);
  };

  // Trajectory points for SVG line chart
  const minVal = Math.min(...result.trajectories.flat(), bankroll.totalBankroll * 0.4);
  const maxVal = Math.max(...result.trajectories.flat(), bankroll.totalBankroll * 1.6);
  const range = Math.max(1, maxVal - minVal);

  const getPoints = (traj: number[]) => {
    if (!traj || traj.length === 0) return '';
    return traj
      .map((val, idx) => {
        const x = (idx / (traj.length - 1)) * 480;
        const y = 140 - ((val - minVal) / range) * 120 - 10;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const initialY = 140 - ((bankroll.totalBankroll - minVal) / range) * 120 - 10;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 text-slate-800 dark:text-slate-100 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Simulador Monte Carlo & Gestión de Ruina
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stress-test cuantitativo: 5.000 escenarios proyectados sobre tu cartera de valor actual
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls: Number of Bets selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Horizonte de Apuestas:</span>
            <div className="flex items-center gap-1.5">
              {[50, 100, 200, 350].map((count) => (
                <button
                  key={count}
                  onClick={() => setTotalBets(count)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer ${
                    totalBets === count
                      ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {count} apuestas
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={() => setSimSeed((s) => s + 1)}
            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Re-simular</span>
          </button>
        </div>

        {/* Primary Projections Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          {/* Median Final Bankroll */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">Banca Mediana (p50)</span>
            <span className="text-base sm:text-lg font-mono font-black text-emerald-600 dark:text-emerald-400 mt-1 block truncate">
              {formatCurrency(result.medianFinalBankroll)}
            </span>
            <span className="text-[10px] text-slate-500 font-mono">
              {result.medianFinalBankroll >= bankroll.totalBankroll ? '+' : ''}
              {(((result.medianFinalBankroll - bankroll.totalBankroll) / bankroll.totalBankroll) * 100).toFixed(1)}% esperado
            </span>
          </div>

          {/* p10 vs p90 */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">Rango p10 - p90</span>
            <span className="text-xs sm:text-sm font-mono font-bold text-slate-800 dark:text-slate-200 mt-1 block truncate">
              {formatCurrency(result.p10Bankroll)} - {formatCurrency(result.p90Bankroll)}
            </span>
            <span className="text-[10px] text-slate-500">80% intervalo de confianza</span>
          </div>

          {/* Max Drawdown */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">Drawdown Máx. Medio</span>
            <span className="text-base sm:text-lg font-mono font-black text-amber-600 dark:text-amber-400 mt-1 block">
              -{result.maxDrawdownAvgPct}%
            </span>
            <span className="text-[10px] text-slate-500">Caída máxima esperada</span>
          </div>

          {/* Risk of Ruin */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">Riesgo de Ruina</span>
            <span className={`text-base sm:text-lg font-mono font-black mt-1 block ${
              result.riskOfRuinPct <= 0.5 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}>
              {result.riskOfRuinPct}%
            </span>
            <span className="text-[10px] text-slate-500">Caída a &lt;25% de banca</span>
          </div>
        </div>

        {/* Visual Chart of Trajectories */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              6 Trayectorias Simuladas (Evolución de Banca):
            </span>
            <span className="font-mono text-[11px]">
              Banca Inicial: {formatCurrency(bankroll.totalBankroll)}
            </span>
          </div>

          <div className="relative w-full h-36 bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800/80 overflow-hidden">
            <svg viewBox="0 0 480 140" className="w-full h-full preserve-3d" preserveAspectRatio="none">
              {/* Baseline initial bankroll */}
              <line
                x1="0"
                y1={initialY}
                x2="480"
                y2={initialY}
                stroke="#64748b"
                strokeDasharray="4 4"
                strokeWidth="1.2"
                opacity="0.6"
              />

              {/* Sample trajectories */}
              {result.trajectories.map((traj, idx) => {
                const colors = [
                  '#10b981', // emerald
                  '#3b82f6', // blue
                  '#06b6d4', // cyan
                  '#f59e0b', // amber
                  '#8b5cf6', // purple
                  '#ec4899', // pink
                ];
                return (
                  <polyline
                    key={idx}
                    fill="none"
                    stroke={colors[idx % colors.length]}
                    strokeWidth="1.7"
                    strokeOpacity="0.85"
                    points={getPoints(traj)}
                  />
                );
              })}
            </svg>
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-500">
            <span>Apuesta 1</span>
            <span>Línea discontinua: Banca Inicial ({formatCurrency(bankroll.totalBankroll)})</span>
            <span>Apuesta {totalBets}</span>
          </div>
        </div>

        {/* Drawdown Risk Breakdown Bars */}
        <div className="space-y-2 text-xs">
          <h4 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4 text-slate-500" />
            <span>Probabilidad de Drawdowns de Varianza durante las {totalBets} apuestas:</span>
          </h4>

          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600 dark:text-slate-400">Caída temporal ≥ 10% de banca</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{result.drawdownRisk10Pct}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-amber-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, result.drawdownRisk10Pct)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600 dark:text-slate-400">Caída temporal ≥ 20% de banca</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{result.drawdownRisk20Pct}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-orange-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, result.drawdownRisk20Pct)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600 dark:text-slate-400">Caída severa ≥ 30% de banca</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{result.drawdownRisk30Pct}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-rose-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, result.drawdownRisk30Pct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Kelly Recommendation Box */}
        <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Kelly Dinámico Adaptativo: Multiplicador sugerido</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Actualmente usas <strong className="font-mono">{(bankroll.kellyFractionMultiplier * 100).toFixed(0)}% Kelly</strong>.
              El simulador recomienda calibrar a{' '}
              <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                {(result.dynamicKellySuggested * 100).toFixed(1)}% Kelly
              </strong>{' '}
              para maximizar el crecimiento compuesto sin arriesgar sobre-exposición de varianza.
            </p>
          </div>

          <button
            onClick={handleApply}
            disabled={appliedNotification}
            className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 shadow-sm"
          >
            {appliedNotification ? (
              <>
                <CheckCircle className="w-4 h-4" />
                <span>¡Aplicado con Éxito!</span>
              </>
            ) : (
              <>
                <span>Aplicar a mi Banca</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
