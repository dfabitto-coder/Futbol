/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { EvaluatedMatch, ModelVersionRecord, ModelWeights } from '../../types/football';
import { useCurrency } from '../../context/CurrencyContext';
import { formatActualResultDetail } from '../../services/api';

interface ModelLearningTabProps {
  weights: ModelWeights;
  versions: ModelVersionRecord[];
  evaluatedMatches: EvaluatedMatch[];
  onResetHistory: () => void;
}

export const ModelLearningTab: React.FC<ModelLearningTabProps> = ({
  weights,
  evaluatedMatches,
  onResetHistory,
}) => {
  const { formatCurrency } = useCurrency();
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'ACERTADOS' | 'FALLIDOS'>('ALL');
  const [showWeights, setShowWeights] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);

  const totalEvaluated = evaluatedMatches.length;
  const wonCount = evaluatedMatches.filter((m) => m.status === 'acertado').length;
  const hitRate = totalEvaluated > 0 ? (wonCount / totalEvaluated) * 100 : 0;
  const totalPnL = evaluatedMatches.reduce((acc, curr) => acc + curr.profitOrLoss, 0);

  const filteredHistory = evaluatedMatches.filter((m) => {
    if (historyFilter === 'ACERTADOS' && m.status !== 'acertado') return false;
    if (historyFilter === 'FALLIDOS' && m.status !== 'fallido') return false;
    return true;
  });

  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(evaluatedMatches, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `historial_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleConfirmReset = () => {
    onResetHistory();
    setShowResetConfirm(false);
  };

  const weightEntries = [
    { key: 'xGAttack', label: 'xG Ataque', weight: weights.xGAttack ?? 0.19 },
    { key: 'xGDefense', label: 'xG Defensa', weight: weights.xGDefense ?? 0.15 },
    { key: 'homeAdvantage', label: 'Localía', weight: weights.homeAdvantage ?? 0.13 },
    { key: 'homeAwayRecord', label: 'Casa vs Visita', weight: weights.homeAwayRecord ?? 0.07 },
    { key: 'h2hHistory', label: 'Historial H2H', weight: weights.h2hHistory ?? 0.06 },
    { key: 'possessionEfficiency', label: 'Posesión y Tiros', weight: weights.possessionEfficiency ?? 0.05 },
    { key: 'restFatigue', label: 'Descanso y Fatiga', weight: weights.restFatigue ?? 0.04 },
    { key: 'keyAbsence', label: 'Bajas Clave', weight: weights.keyAbsence ?? 0.04 },
    { key: 'defensiveSolidity', label: 'Solidez Defensiva', weight: weights.defensiveSolidity ?? 0.04 },
    { key: 'momentum', label: 'Racha Reciente', weight: weights.momentum ?? 0.04 },
    { key: 'eloDelta', label: 'Rating Elo', weight: weights.eloDelta ?? 0.03 },
    { key: 'competitiveContext', label: 'Contexto Tabla', weight: weights.competitiveContext ?? 0.03 },
    { key: 'shotConversion', label: 'Conversión de Tiro', weight: weights.shotConversion ?? 0.05 },
    { key: 'cleanSheetStreak', label: 'Racha Clean Sheets', weight: weights.cleanSheetStreak ?? 0.04 },
    { key: 'travelFatigue', label: 'Desplazamiento Visita', weight: weights.travelFatigue ?? 0.03 },
    { key: 'volatilityIndex', label: 'Índice de Volatilidad', weight: weights.volatilityIndex ?? 0.03 },
  ];

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Header and Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <History className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <span>Historial de Resultados</span>
        </h2>

        <div className="flex items-center gap-2">
          {evaluatedMatches.length > 0 && (
            <button
              onClick={handleExportJSON}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs cursor-pointer transition shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar</span>
            </button>
          )}

          {/* Reset button requested by user */}
          <button
            onClick={() => setShowResetConfirm(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-xs cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Reset */}
      {showResetConfirm && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 space-y-3">
          <div className="text-xs text-rose-900 dark:text-rose-200 font-semibold">
            ¿Confirmas que deseas restablecer todo el historial de pronósticos?
          </div>
          <p className="text-[11px] text-rose-700 dark:text-rose-400">
            Se vaciarán las estadísticas acumuladas (tasa de acierto, balance P&L y partidos evaluados).
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={handleConfirmReset}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition cursor-pointer"
            >
              Sí, restablecer ahora
            </button>
            <button
              onClick={() => setShowResetConfirm(false)}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs transition cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* 3 Clean Metrics */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tasa de Acierto</div>
          <div className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {totalEvaluated > 0 ? `${hitRate.toFixed(1)}%` : '0.0%'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">{wonCount} de {totalEvaluated}</div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs">
          <div className="text-xs text-slate-500 dark:text-slate-400">Balance (P&L)</div>
          <div className={`text-lg sm:text-xl font-mono font-bold mt-1 truncate ${totalPnL >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {formatCurrency(totalPnL, { showSign: true })}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Retorno neto</div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs">
          <div className="text-xs text-slate-500 dark:text-slate-400">Evaluados</div>
          <div className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1">{totalEvaluated}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Partidos cerrados</div>
        </div>
      </div>

      {/* Filter and List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Registro de Partidos</span>

          <div className="flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              onClick={() => setHistoryFilter('ALL')}
              className={`px-2.5 py-1 rounded transition cursor-pointer ${
                historyFilter === 'ALL'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Todos
            </button>
            <button
              onClick={() => setHistoryFilter('ACERTADOS')}
              className={`px-2.5 py-1 rounded transition cursor-pointer ${
                historyFilter === 'ACERTADOS'
                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Acertados
            </button>
            <button
              onClick={() => setHistoryFilter('FALLIDOS')}
              className={`px-2.5 py-1 rounded transition cursor-pointer ${
                historyFilter === 'FALLIDOS'
                  ? 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Fallidos
            </button>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs">
            No hay registros evaluados en esta categoría aún.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredHistory.map((record) => {
              const realResultText =
                record.actualResultDetail ||
                formatActualResultDetail(
                  record.pick,
                  record.selectionName,
                  record.actualScore,
                  record.matchStats
                );

              return (
                <div
                  key={record.id}
                  className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition hover:border-slate-300 dark:hover:border-slate-700"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    {/* 1. Título y Estado */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {record.matchName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase tracking-wide ${
                          record.status === 'acertado'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                            : record.status === 'anulado'
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        [{record.status.toUpperCase()}]
                      </span>
                      {record.leagueName && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          • {record.leagueName}
                        </span>
                      )}
                    </div>

                    {/* 2. Predicción exacta */}
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-400 dark:text-slate-500 font-medium">Predicción:</span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {record.selectionName}
                      </span>
                      <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        @{record.odds.toFixed(2)}
                      </span>
                    </div>

                    {/* 3. Resultado Real del partido basado en la estadística */}
                    <div className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="font-bold text-slate-900 dark:text-white">Resultado Real:</span>
                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                        {realResultText}
                      </span>
                    </div>
                  </div>

                  {/* Right column: Stake & P&L */}
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 font-mono text-right shrink-0 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 pt-2 sm:pt-0 sm:pl-3.5">
                    <div className="text-[11px] text-slate-400">
                      Stake: <span className="text-slate-700 dark:text-slate-300 font-semibold">{formatCurrency(record.stake)}</span>
                    </div>
                    <div
                      className={`text-sm font-black ${
                        record.profitOrLoss >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(record.profitOrLoss, { showSign: true })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reajuste Suave & Protección Anti-Extremos */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 space-y-2.5 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Auto-calibración Supervisada Suave (Anti-Extremos)
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/20">
            Iteración #{weights.calibrationIterations || 54} • {weights.version || 'v2.6.x'}
          </span>
        </div>

        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
          Al finalizar cada partido oficial, el sistema evalúa la predicción y aplica un reajuste suave mediante descenso de gradiente estocástico. Para evitar bandazos o sobreajuste ante sorpresas atípicas (como expulsiones o goles fortuitos), el algoritmo incluye 3 salvaguardas:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
            <div className="font-sans font-bold text-slate-800 dark:text-slate-200 text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Paso Bounded (±0.5% máx)
            </div>
            <div className="text-slate-600 dark:text-slate-400 font-sans text-[11px] mt-0.5">
              Ningún factor individual puede cambiar más de ±0.005 por encuentro.
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
            <div className="font-sans font-bold text-slate-800 dark:text-slate-200 text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Recorte Huber Anti-Outlier
            </div>
            <div className="text-slate-600 dark:text-slate-400 font-sans text-[11px] mt-0.5">
              El error se satura a un máximo de 0.60 para no sobrerreaccionar a goleadas aisladas.
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
            <div className="font-sans font-bold text-slate-800 dark:text-slate-200 text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Límites Seguros [1%, 40%]
            </div>
            <div className="text-slate-600 dark:text-slate-400 font-sans text-[11px] mt-0.5">
              Normalización simplex (Σ = 100%). Ninguna variable se anula ni se distorsiona.
            </div>
          </div>
        </div>

        {/* Multi-Market Learning Breakdown */}
        <div className="mt-2.5 pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block font-mono">
            Dimensiones Reajustadas en Cada Partido (Multi-Mercado):
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <span>🏆</span> 1X2 / Ganador
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Calibra localía, Elo y momentum reciente.
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <span>⚽</span> Goles & BTTS
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Calibra xG ataque, solidez defensiva y conversión.
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <span>🚩</span> Córners
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Calibra ritmo de posesión y verticalidad de bandas.
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <span>🟨</span> Tarjetas
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Calibra tensión competitiva y faltas tácticas.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Optional Collapsible: Algorithm Weights (16 factors) */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900/30 overflow-hidden shadow-xs">
        <button
          onClick={() => setShowWeights(!showWeights)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>Ver Pesos del Modelo Calibrados ({weightEntries.length} factores de aprendizaje)</span>
          </span>
          {showWeights ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showWeights && (
          <div className="p-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono animate-in fade-in">
            {weightEntries.map((w) => (
              <div key={w.key} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400 font-sans text-[11px] truncate">{w.label}</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{(w.weight * 100).toFixed(0)}%</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
