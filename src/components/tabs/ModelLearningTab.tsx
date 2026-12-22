/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import { EvaluatedMatch, ModelVersionRecord, ModelWeights } from '../../types/football';
import { useCurrency } from '../../context/CurrencyContext';
import {
  classifyMarketCategory,
  doesEvaluatedRecordPassGlobalFilters,
  useFilterContext,
} from '../../context/FilterContext';
import {
  deduplicateEvaluatedMatches,
  formatActualResultDetail,
  formatMatchWinnerSummary,
  reconcileEvaluatedMatch,
  evaluateSingleSelectionOutcome,
} from '../../services/api';
import {
  computeTelegramBenchmarkMetrics,
  isExcludedLegacyRecord,
  isNonPnlSecondaryMarket,
} from '../../services/telegramNotifications';

interface ModelLearningTabProps {
  weights: ModelWeights;
  versions: ModelVersionRecord[];
  evaluatedMatches: EvaluatedMatch[];
  onResetHistory: () => void;
  telegramHistory: any[];
}

export const ModelLearningTab: React.FC<ModelLearningTabProps> = ({
  weights,
  evaluatedMatches,
  onResetHistory,
  telegramHistory,
}) => {
  const { currency, formatCurrency } = useCurrency();
  const filterCtx = useFilterContext();
  const activeProfile = filterCtx?.activeProfile;
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'ACERTADOS' | 'FALLIDOS'>('ALL');
  const [showWeights, setShowWeights] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [visibleCount, setVisibleCount] = useState<number>(15);
  const [tgPeriodFilter, setTgPeriodFilter] = useState<'ALL' | 'SINCE_2026_12_23'>('ALL');

  // 1. Reconciliamos únicamente predicciones guardadas ANTES del partido (excluye reconstruidas y cuotas simuladas)
  const reconciledMatches = useMemo(
    () =>
      deduplicateEvaluatedMatches(
        evaluatedMatches
          .filter((m) => m.predictionSource === 'pre_match_snapshot' && !m.isSimulatedOdds)
          .map((m) => reconcileEvaluatedMatch(m, undefined, currency))
          .filter((m) => doesEvaluatedRecordPassGlobalFilters(m, undefined, activeProfile))
      ),
    [evaluatedMatches, currency, activeProfile]
  );

  const totalEvaluated = reconciledMatches.length;
  const wonCount = reconciledMatches.filter((m) => m.status === 'acertado').length;
  const lostCount = reconciledMatches.filter((m) => m.status === 'fallido').length;
  const hitRate = totalEvaluated > 0 ? (wonCount / totalEvaluated) * 100 : 0;
  const totalPnL = reconciledMatches.reduce((acc, curr) => {
    const cat = curr.marketCategory || classifyMarketCategory(curr.pick, curr.selectionName);
    if (isNonPnlSecondaryMarket(cat) || curr.isSimulatedOdds) return acc;
    return acc + (typeof curr.odds === 'number' && curr.odds > 1.01 && typeof curr.profitOrLoss === 'number' ? curr.profitOrLoss : 0);
  }, 0);

  // 2. 🚨 AUDITORÍA FORENSE EN CALIENTE PARA TELEGRAM
  // Evaluamos el historial de Telegram aquí mismo, sin tocar el estado global de App.tsx
  const auditedTelegramHistory = useMemo(() => {
    if (!telegramHistory || telegramHistory.length === 0) return [];

    const matchById = new Map(evaluatedMatches.map((m) => [m.matchId || m.id, m]));
    const matchByName = new Map(evaluatedMatches.map((m) => [m.matchName, m]));

    return telegramHistory.map((tgRecord) => {
      // Si ya fue resuelto o no tiene pick, conservamos el registro oficial sin reescribir con datos faltantes
      if (tgRecord.status !== 'pendiente' || !tgRecord.pick) return tgRecord;

      const evalRecord = matchById.get(tgRecord.matchId) || matchByName.get(tgRecord.matchName);

      if (evalRecord && evalRecord.matchStats) {
        const homeGoals = evalRecord.matchStats.homeGoals ?? 0;
        const awayGoals = evalRecord.matchStats.awayGoals ?? 0;
        const actualCorners = evalRecord.matchStats.totalCorners;
        const actualCards = evalRecord.matchStats.totalCards;
        const cat =
          tgRecord.marketCategory && tgRecord.marketCategory !== 'OTROS'
            ? tgRecord.marketCategory
            : classifyMarketCategory(tgRecord.pick, tgRecord.selectionName);

        const isSecondaryNoPnl = isNonPnlSecondaryMarket(cat);

        const isMissingData =
          (cat === 'TARJETAS' && (actualCards === undefined || actualCards === 0)) ||
          (cat === 'CORNERS' && (actualCorners === undefined || actualCorners === 0));

        if (isMissingData) {
          const { profitOrLoss: _dropPnl, ...rest } = tgRecord;
          void _dropPnl;
          return {
            ...rest,
            marketCategory: cat,
            status: 'anulado',
            actualResult: 'Datos de ESPN incompletos (Anulado)',
          };
        }

        const { won, isVoid } = evaluateSingleSelectionOutcome(
          tgRecord.pick,
          tgRecord.selectionName,
          tgRecord.matchName,
          homeGoals,
          awayGoals,
          actualCorners,
          actualCards
        );

        const newStatus = isVoid ? 'anulado' : won ? 'ganado' : 'perdido';
        const hasValidOdd =
          !isSecondaryNoPnl &&
          !tgRecord.noOddsMode &&
          typeof tgRecord.odds === 'number' &&
          Number.isFinite(tgRecord.odds) &&
          tgRecord.odds > 1.01;
        const stake = hasValidOdd && tgRecord.stake && tgRecord.stake > 0 ? tgRecord.stake : 0;
        const newProfit: number | undefined = !hasValidOdd
          ? undefined
          : isVoid || stake <= 0
          ? 0
          : won
          ? Math.round((tgRecord.odds - 1) * stake)
          : -stake;

        const formattedResult = formatActualResultDetail(
          tgRecord.pick,
          tgRecord.selectionName,
          `${homeGoals}-${awayGoals}`,
          evalRecord.matchStats,
          tgRecord.matchName
        );

        const { profitOrLoss: _prevPnl, ...baseTgRecord } = tgRecord;
        void _prevPnl;
        return {
          ...baseTgRecord,
          marketCategory: cat,
          status: newStatus,
          actualResult: formattedResult,
          ...(newProfit !== undefined ? { profitOrLoss: newProfit } : {}),
        };
      }
      return tgRecord;
    });
  }, [telegramHistory, evaluatedMatches]);

  // 3. Métricas de Telegram excluyendo registros viejos con cuotas simuladas o reconstruidos
  const visibleTelegramHistory = useMemo(
    () =>
      auditedTelegramHistory.filter((tg) => {
        if (!tg || isExcludedLegacyRecord(tg)) return false;
        const cat =
          tg.marketCategory && tg.marketCategory !== 'OTROS' && tg.marketCategory !== 'OTRO'
            ? tg.marketCategory
            : classifyMarketCategory(tg.pick || '', tg.selectionName || '');
        if (
          isNonPnlSecondaryMarket(cat) &&
          !tg.noOddsMode &&
          typeof tg.odds === 'number' &&
          Number.isFinite(tg.odds) &&
          tg.odds > 1.01
        ) {
          return false;
        }
        return true;
      }),
    [auditedTelegramHistory]
  );

  const TG_CUTOFF_DATE = '2026-12-23';
  const getTelegramDateKey = (tg: any): string => {
    const raw = tg?.sentAt || tg?.date;
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
    return d.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  };

  const tgSinceCutoffCount = useMemo(
    () => visibleTelegramHistory.filter((tg) => getTelegramDateKey(tg) >= TG_CUTOFF_DATE).length,
    [visibleTelegramHistory]
  );

  const filteredTelegramHistory = useMemo(
    () =>
      tgPeriodFilter === 'SINCE_2026_12_23'
        ? visibleTelegramHistory.filter((tg) => getTelegramDateKey(tg) >= TG_CUTOFF_DATE)
        : visibleTelegramHistory,
    [visibleTelegramHistory, tgPeriodFilter]
  );

  const tgMetrics = useMemo(
    () => computeTelegramBenchmarkMetrics(filteredTelegramHistory),
    [filteredTelegramHistory]
  );
  const tgWon = tgMetrics.overall.wins;
  const tgTotal = tgMetrics.overall.count;
  const tgWinRate = tgMetrics.overall.hitRatePct;
  const marketStats = useMemo(
    () =>
      Object.entries(tgMetrics.byMarket).sort(([a], [b]) => a.localeCompare(b)),
    [tgMetrics.byMarket]
  );
  const secondaryLineStats = useMemo(
    () =>
      Object.values(tgMetrics.byMarketLine).sort((a, b) => {
        if (a.marketCategory !== b.marketCategory) return a.marketCategory.localeCompare(b.marketCategory);
        return a.lineLabel.localeCompare(b.lineLabel);
      }),
    [tgMetrics.byMarketLine]
  );

  const filteredHistory = reconciledMatches.filter((m) => {
    if (historyFilter === 'ACERTADOS' && m.status !== 'acertado') return false;
    if (historyFilter === 'FALLIDOS' && m.status !== 'fallido') return false;
    return true;
  });

  const handleExportJSON = () => {
    const dataStr =
      'data:text/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(reconciledMatches, null, 2));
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
          <span>Historial y Liquidación Oficial</span>
        </h2>

        <div className="flex items-center gap-2">
          {evaluatedMatches.length > 0 && (
            <button
              type="button"
              onClick={handleExportJSON}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs cursor-pointer transition shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs cursor-pointer transition shadow-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>
        </div>
      </div>

      {/* 🚨 Rendimiento de Alertas de Telegram (Solo ESPN • sin P&L en córners/tarjetas) */}
      {visibleTelegramHistory.length > 0 && (
        <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-bold text-sm text-indigo-900 dark:text-indigo-100 flex items-center gap-2">
              <span>📱 Rendimiento de Alertas de Telegram</span>
            </h3>
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTgPeriodFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg font-medium border cursor-pointer transition ${
                  tgPeriodFilter === 'ALL'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-indigo-200 dark:border-indigo-800'
                }`}
              >
                Todo ({visibleTelegramHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setTgPeriodFilter('SINCE_2026_12_23')}
                className={`px-2.5 py-1 rounded-lg font-medium border cursor-pointer transition ${
                  tgPeriodFilter === 'SINCE_2026_12_23'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-indigo-200 dark:border-indigo-800'
                }`}
              >
                Desde 2026-12-23 ({tgSinceCutoffCount})
              </button>
            </div>
          </div>

          <div className="mb-4">
            <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/50 shadow-sm flex items-center justify-between">
              <div className="text-[11px] uppercase tracking-wider font-bold text-indigo-500 dark:text-indigo-400">
                Tasa de Acierto {tgPeriodFilter === 'SINCE_2026_12_23' ? '(Desde 2026-12-23)' : ''}
              </div>
              <div className="flex items-baseline gap-2">
                <div className="text-lg font-mono font-bold text-indigo-900 dark:text-white">
                  {tgWinRate.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  ({tgWon} de {tgTotal})
                </div>
              </div>
            </div>
          </div>

          {marketStats.length > 0 && (
            <div className="mb-4 rounded-lg border border-indigo-100 dark:border-indigo-900/50 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-3 py-2 bg-indigo-100/60 dark:bg-indigo-900/30 text-[11px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-200">
                Por mercado {tgPeriodFilter === 'SINCE_2026_12_23' ? '(Desde 2026-12-23)' : '(Todo el historial válido)'}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Mercado</th>
                      <th className="py-2 px-3 font-mono text-center">Resueltos</th>
                      <th className="py-2 px-3 font-mono text-right">% de acierto</th>
                      <th className="py-2 px-3 font-mono text-right">Cuota de equilibrio</th>
                      <th className="py-2 px-3 font-mono text-right">P&L / ROI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                    {marketStats.map(([mkt, st]) => {
                      const isSecondary = isNonPnlSecondaryMarket(mkt);
                      const breakEven = st.count > 0 && st.wins > 0 ? (1 / (st.wins / st.count)).toFixed(2) : null;
                      return (
                        <tr key={mkt}>
                          <td className="py-2 px-3 font-sans font-semibold text-slate-700 dark:text-slate-200">
                            {mkt}
                          </td>
                          <td className="py-2 px-3 text-center text-slate-600 dark:text-slate-300">
                            {st.wins}/{st.count}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-indigo-700 dark:text-indigo-300">
                            {st.count > 0 ? `${st.hitRatePct.toFixed(1)}%` : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                            {breakEven !== null ? `@${breakEven}` : '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-500">
                            {isSecondary || st.totalStaked <= 0
                              ? 'sin P&L'
                              : `${formatCurrency(st.totalPnl, { showSign: true })} (${st.roiPct.toFixed(1)}%)`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {secondaryLineStats.length > 0 && (
            <div className="mb-4 rounded-lg border border-indigo-100 dark:border-indigo-900/50 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-3 py-2 bg-indigo-100/60 dark:bg-indigo-900/30 text-[11px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-200">
                Córners y Tarjetas (Solo ESPN • sin P&L)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Mercado</th>
                      <th className="py-2 px-3">Línea</th>
                      <th className="py-2 px-3 font-mono text-center">Resueltos</th>
                      <th className="py-2 px-3 font-mono text-right">% de acierto</th>
                      <th className="py-2 px-3 font-mono text-right">Cuota de equilibrio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                    {secondaryLineStats.map((ls) => (
                      <tr key={`${ls.marketCategory}-${ls.lineLabel}`}>
                        <td className="py-2 px-3 font-sans font-semibold text-slate-700 dark:text-slate-200">
                          {ls.marketCategory === 'CORNERS' ? 'Córners' : 'Tarjetas'}
                        </td>
                        <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-300">
                          {ls.lineLabel}
                        </td>
                        <td className="py-2 px-3 text-center text-slate-600 dark:text-slate-300">
                          {ls.wins}/{ls.count}
                          {ls.voids > 0 ? ` (${ls.voids} an.)` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-indigo-700 dark:text-indigo-300">
                          {ls.count > 0 ? `${ls.hitRatePct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                          {ls.breakEvenOdds !== null ? `@${ls.breakEvenOdds.toFixed(2)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {filteredTelegramHistory.length === 0 ? (
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No hay picks de Telegram desde {TG_CUTOFF_DATE} todavía.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
              {filteredTelegramHistory.slice(0, 30).map((tg, i) => {
                const hasRealOdds = !tg.noOddsMode && typeof tg.odds === 'number' && Number.isFinite(tg.odds) && tg.odds > 1.01;
                return (
                  <div key={tg.id || i} className="flex justify-between items-center text-xs p-2 bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="font-semibold">{tg.matchName}</div>
                      <div className="text-slate-500">
                        {tg.selectionName}{' '}
                        {hasRealOdds
                          ? `@${tg.odds.toFixed(2)}`
                          : `• sin cuota${typeof tg.modelProb === 'number' ? ` (${(tg.modelProb * 100).toFixed(1)}%)` : ''}${typeof tg.minOdds === 'number' ? ` • mín @${tg.minOdds.toFixed(2)}` : ''}`}
                      </div>
                      {tg.actualResult && <div className="text-[10px] text-slate-400">{tg.actualResult}</div>}
                    </div>
                    <div className="text-right">
                      <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                        tg.status === 'ganado' ? 'bg-emerald-100 text-emerald-700' : 
                        tg.status === 'perdido' ? 'bg-rose-100 text-rose-700' : 
                        'bg-slate-100 text-slate-500'
                      }`}>
                        {tg.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Confirmation Modal for Reset */}
      {showResetConfirm && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 space-y-3 shadow-xs">
          <div className="text-xs text-rose-900 dark:text-rose-200 font-bold uppercase tracking-wider">
            ¿Confirmas que deseas restablecer todo el historial de pronósticos?
          </div>
          <p className="text-[11px] text-rose-700 dark:text-rose-400">
            Se vaciarán las estadísticas acumuladas (tasa de acierto, balance P&L y partidos evaluados).
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmReset}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition cursor-pointer"
            >
              Sí, restablecer ahora
            </button>
            <button
              type="button"
              onClick={() => setShowResetConfirm(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs transition cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* 3 Clean Metrics (Global) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Tasa de Acierto Global</span>
            <span className="font-mono text-[11px] text-slate-400">{wonCount} de {totalEvaluated}</span>
          </div>
          <div className="text-lg font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {totalEvaluated > 0 ? `${hitRate.toFixed(1)}%` : '0.0%'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Balance Neto (P&L)</span>
            <span className="font-mono text-[11px] text-slate-400">Retorno acumulado</span>
          </div>
          <div
            className={`text-lg font-mono font-bold truncate ${
              totalPnL >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(totalPnL, { showSign: true })}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Partidos Liquidados</span>
            <span className="font-mono text-[11px] text-slate-400">Oficial ESPN</span>
          </div>
          <div className="text-lg font-mono font-bold text-slate-900 dark:text-white">
            {totalEvaluated}
          </div>
        </div>
      </div>

      {/* Filter and List Card */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Registro de Pronósticos Cerrados
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: `Todos (${reconciledMatches.length})` },
              { id: 'ACERTADOS', label: `Acertados (${wonCount})` },
              { id: 'FALLIDOS', label: `Fallidos (${lostCount})` },
            ].map((tab) => {
              const isSelected = historyFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setHistoryFilter(tab.id as any);
                    setVisibleCount(25); 
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="p-6 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-slate-400 text-xs">
            No hay registros evaluados en esta categoría aún.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredHistory.slice(0, visibleCount).map((record) => {
              const realResultText = formatActualResultDetail(
                record.pick,
                record.selectionName,
                record.actualScore,
                record.matchStats,
                record.matchName
              );

              const matchWinnerText = formatMatchWinnerSummary(
                record.matchName,
                record.actualScore
              );

              const isWon = record.status === 'acertado';

              return (
                <div
                  key={record.id}
                  className={`p-3.5 rounded-xl border transition space-y-2.5 ${
                    isWon
                      ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-500/5'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                        {record.matchName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-semibold text-[10px] text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                        <span>{matchWinnerText}</span>
                      </span>
                      {record.leagueName && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          • {record.leagueName}
                        </span>
                      )}
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase tracking-wider ${
                        isWon
                          ? 'bg-emerald-600 text-white'
                          : record.status === 'anulado'
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      [{record.status.toUpperCase()}]
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Predicción:</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {record.selectionName}
                      </span>
                      {typeof record.odds === 'number' && record.odds > 1.01 ? (
                        <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                          @{record.odds.toFixed(2)}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500">
                          sin cuota ({(record.modelProb * 100).toFixed(0)}%)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center sm:justify-end gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Resultado Real:</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {realResultText}
                      </span>
                    </div>
                  </div>

                  {!isNonPnlSecondaryMarket(record.marketCategory || classifyMarketCategory(record.pick, record.selectionName)) &&
                    typeof record.odds === 'number' &&
                    record.odds > 1.01 &&
                    typeof record.profitOrLoss === 'number' && (
                    <div className="pt-1 flex items-center justify-between text-[11px] font-mono">
                      <span className="text-slate-500 dark:text-slate-400">
                        Stake invertido: <strong className="text-slate-800 dark:text-slate-200">{formatCurrency(record.stake ?? 0)}</strong>
                      </span>
                      <span
                        className={`font-bold ${
                          record.profitOrLoss >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        Retorno: {formatCurrency(record.profitOrLoss, { showSign: true })}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      
      {/* Botón de Cargar Más */}
      {filteredHistory.length > visibleCount && (
        <div className="pt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 15)}
            className="px-4 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold text-xs border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 transition cursor-pointer"
          >
            Cargar más partidos...
          </button>
        </div>
      )}        

      {/* Auto-Calibration Section Card */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Auto-Calibración Supervisada (Anti-Extremos)
            </span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            Iteración #{weights.calibrationIterations || 54} • {weights.version || 'v2.6.x'}
          </span>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Al finalizar cada partido oficial, el sistema evalúa la predicción y aplica un reajuste suave mediante descenso de gradiente estocástico con tres salvaguardas matemáticas:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px]">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
              Paso Bounded (±0.5% máx)
            </div>
            <div className="text-slate-600 dark:text-slate-400 font-sans text-[11px] mt-0.5">
              Ningún factor individual cambia más de ±0.005 por partido.
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
              Recorte Huber Anti-Outlier
            </div>
            <div className="text-slate-600 dark:text-slate-400 font-sans text-[11px] mt-0.5">
              El error se satura a un máximo de 0.60 ante sorpresas aisladas.
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
              Límites Seguros [1%, 40%]
            </div>
            <div className="text-slate-600 dark:text-slate-400 font-sans text-[11px] mt-0.5">
              Normalización simplex (Σ = 100%) sin anular variables.
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Algorithm Weights */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setShowWeights(!showWeights)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
        >
          <span className="flex items-center gap-2 uppercase tracking-wider">
            <Lock className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>Pesos Calibrados del Modelo ({weightEntries.length} Factores)</span>
          </span>
          {showWeights ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showWeights && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
            {weightEntries.map((w) => (
              <div
                key={w.key}
                className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
              >
                <span className="text-slate-600 dark:text-slate-400 font-sans text-[11px] truncate">
                  {w.label}
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {(w.weight * 100).toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
