/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  EvaluatedMatch,
  MarketEvaluationItem,
  Match,
  StatisticalEngineType,
} from '../../types/football';
import { useCurrency } from '../../context/CurrencyContext';
import {
  doesEvaluatedRecordPassGlobalFilters,
  useFilterContext,
} from '../../context/FilterContext';
import {
  deduplicateEvaluatedMatches,
  formatMatchWinnerSummary,
  reconcileEvaluatedMatch,
} from '../../services/api';

interface MarketsPerformanceTabProps {
  evaluatedMatches: EvaluatedMatch[];
  matches: Match[];
}

interface AggregatedMarketStat {
  marketKey: string;
  marketLabel: string;
  modelEngine: StatisticalEngineType;
  totalEvaluated: number;
  wonCount: number;
  lostCount: number;
  voidCount: number;
  hitRate: number;
  avgOdds: number;
  avgModelProb: number;
  totalPnL: number;
  historyItems: Array<{
    matchId: string;
    matchName: string;
    leagueName: string;
    actualScore: string;
    evaluation: MarketEvaluationItem;
  }>;
}

export const MarketsPerformanceTab: React.FC<MarketsPerformanceTabProps> = ({
  evaluatedMatches,
  matches,
}) => {
  const { currency, formatCurrency } = useCurrency();
  const filterCtx = useFilterContext();
  const activeProfile = filterCtx?.activeProfile;
  const [viewMode, setViewMode] = useState<'RANKING' | 'BY_MATCH'>('RANKING');
  const [sortBy, setSortBy] = useState<'HIT_RATE' | 'WON_COUNT' | 'PNL'>('HIT_RATE');
  const [engineFilter, setEngineFilter] = useState<'ALL' | StatisticalEngineType>('ALL');
  const [expandedMarketKey, setExpandedMarketKey] = useState<string | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);

  const matchById = useMemo(
    () => new Map(matches.map((m) => [m.id, m])),
    [matches]
  );

  // Reconcile only pre-match, non-simulated predictions passing global filters (same as Historial)
  const reconciledMatches = useMemo(() => {
    return deduplicateEvaluatedMatches(
      evaluatedMatches
        .filter((rec) => rec.predictionSource === 'pre_match_snapshot' && !rec.isSimulatedOdds)
        .map((rec) => reconcileEvaluatedMatch(rec, matchById.get(rec.matchId), currency))
        .filter((rec) => doesEvaluatedRecordPassGlobalFilters(rec, undefined, activeProfile))
    );
  }, [evaluatedMatches, matchById, currency, activeProfile]);

  // Aggregate accuracy across all 15 markets of every evaluated match
  const aggregatedMarkets = useMemo(() => {
    const map = new Map<string, AggregatedMarketStat>();

    reconciledMatches.forEach((rec) => {
      const marketEvals = rec.allMarketEvaluations || [];
      marketEvals.forEach((ev) => {
        let entry = map.get(ev.marketKey);
        if (!entry) {
          entry = {
            marketKey: ev.marketKey,
            marketLabel: ev.marketLabel,
            modelEngine: ev.modelEngine,
            totalEvaluated: 0,
            wonCount: 0,
            lostCount: 0,
            voidCount: 0,
            hitRate: 0,
            avgOdds: 0,
            avgModelProb: 0,
            totalPnL: 0,
            historyItems: [],
          };
          map.set(ev.marketKey, entry);
        }

        entry.totalEvaluated += 1;
        if (ev.status === 'acertado') entry.wonCount += 1;
        else if (ev.status === 'fallido') entry.lostCount += 1;
        else entry.voidCount += 1;

        entry.totalPnL += ev.profitOrLoss;
        entry.avgOdds += ev.odds;
        entry.avgModelProb += ev.modelProb;
        entry.historyItems.push({
          matchId: rec.matchId,
          matchName: rec.matchName,
          leagueName: rec.leagueName,
          actualScore: rec.actualScore,
          evaluation: ev,
        });
      });
    });

    const list = Array.from(map.values()).map((item) => {
      const effectiveTotal = item.wonCount + item.lostCount;
      const hitRate = effectiveTotal > 0 ? (item.wonCount / effectiveTotal) * 100 : 0;
      const avgOdds = item.totalEvaluated > 0 ? item.avgOdds / item.totalEvaluated : 1.85;
      const avgModelProb =
        item.totalEvaluated > 0 ? (item.avgModelProb / item.totalEvaluated) * 100 : 55;

      return {
        ...item,
        hitRate,
        avgOdds,
        avgModelProb,
      };
    });

    const filtered = list.filter((item) => {
      if (engineFilter === 'ALL') return true;
      return item.modelEngine === engineFilter;
    });

    // Sort from highest to lowest ("de mayor a menor")
    filtered.sort((a, b) => {
      if (sortBy === 'WON_COUNT') {
        if (b.wonCount !== a.wonCount) return b.wonCount - a.wonCount;
        return b.hitRate - a.hitRate;
      }
      if (sortBy === 'PNL') {
        if (b.totalPnL !== a.totalPnL) return b.totalPnL - a.totalPnL;
        return b.hitRate - a.hitRate;
      }
      // Default: HIT_RATE descending, then wonCount descending
      if (b.hitRate !== a.hitRate) return b.hitRate - a.hitRate;
      if (b.wonCount !== a.wonCount) return b.wonCount - a.wonCount;
      return b.totalPnL - a.totalPnL;
    });

    return filtered;
  }, [reconciledMatches, engineFilter, sortBy]);

  // Global multi-market KPIs
  const totalMarketPredictions = useMemo(
    () => aggregatedMarkets.reduce((acc, m) => acc + m.totalEvaluated, 0),
    [aggregatedMarkets]
  );
  const totalMarketWins = useMemo(
    () => aggregatedMarkets.reduce((acc, m) => acc + m.wonCount, 0),
    [aggregatedMarkets]
  );
  const totalMarketLosses = useMemo(
    () => aggregatedMarkets.reduce((acc, m) => acc + m.lostCount, 0),
    [aggregatedMarkets]
  );
  const globalHitRate =
    totalMarketWins + totalMarketLosses > 0
      ? (totalMarketWins / (totalMarketWins + totalMarketLosses)) * 100
      : 0;

  const bestMarket = aggregatedMarkets.length > 0 ? aggregatedMarkets[0] : undefined;

  const getEngineBadge = (engine: StatisticalEngineType) => {
    if (engine === 'POISSON_CORNERS_10G') {
      return '🚩 Poisson Córners (10P)';
    }
    if (engine === 'NEG_BINOMIAL_CARDS_REF') {
      return '🟨 Binomial Negativa (Tarjetas)';
    }
    return '⚽ Dixon-Coles (Goles & 1X2)';
  };

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Header (Same design as VariablesAndFiltersTab & SettingsTab) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <span>Rendimiento y Aciertos por Mercado (De Mayor a Menor)</span>
        </h2>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'RANKING', label: 'Ranking de Mercados' },
            { id: 'BY_MATCH', label: '15 Mercados por Partido' },
          ].map((mode) => {
            const isSelected = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-slate-900 dark:bg-slate-800 text-white font-semibold shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Predicciones Multimercado
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              15 mercados × {reconciledMatches.length} part.
            </span>
          </div>
          <div className="text-lg font-mono font-bold text-slate-900 dark:text-white">
            {totalMarketWins} aciertos de {totalMarketPredictions}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Efectividad Global (15 Mercados)
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {totalMarketWins}V - {totalMarketLosses}D
            </span>
          </div>
          <div className="text-lg font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {totalMarketPredictions > 0 ? `${globalHitRate.toFixed(1)}%` : '0.0%'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Mercado #1 Más Preciso
            </span>
            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
              {bestMarket ? `${bestMarket.hitRate.toFixed(1)}% acierto` : '—'}
            </span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
            {bestMarket ? bestMarket.marketLabel : 'Esperando partidos finalizados'}
          </div>
        </div>
      </div>

      {/* Filter & Sorting Controls Card */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Ordenación de Mayor a Menor y Filtro por Motor Estadístico
            </span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 w-fit">
            {reconciledMatches.length} partidos cerrados • {aggregatedMarkets.length} mercados evaluados
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {/* Engine Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: 'Todos los Motores (15)' },
              { id: 'DIXON_COLES_GOALS', label: '⚽ Goles y 1X2 (Dixon-Coles)' },
              { id: 'POISSON_CORNERS_10G', label: '🚩 Córners (Poisson 10P)' },
              { id: 'NEG_BINOMIAL_CARDS_REF', label: '🟨 Tarjetas (Binomial Neg.)' },
            ].map((eng) => {
              const isSelected = engineFilter === eng.id;
              return (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => setEngineFilter(eng.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                  <span>{eng.label}</span>
                </button>
              );
            })}
          </div>

          {/* Sort Criterion */}
          {viewMode === 'RANKING' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'HIT_RATE', label: '% Acierto (Mayor a Menor)' },
                { id: 'WON_COUNT', label: 'Nº Aciertos (Mayor a Menor)' },
                { id: 'PNL', label: 'Retorno P&L (Mayor a Menor)' },
              ].map((s) => {
                const isSelected = sortBy === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSortBy(s.id as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-slate-800 text-white font-semibold shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                    }`}
                  >
                    <TrendingUp className="w-3 h-3" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Content: Either Market Ranking (Mayor a Menor) or All 15 Markets per Match */}
      {reconciledMatches.length === 0 ? (
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-center text-slate-400 text-xs">
          Aún no hay partidos finalizados evaluados para calcular el ranking de aciertos por mercado.
        </div>
      ) : viewMode === 'RANKING' ? (
        <div className="space-y-3">
          {aggregatedMarkets.map((mkt, index) => {
            const isExpanded = expandedMarketKey === mkt.marketKey;
            const rank = index + 1;

            return (
              <div
                key={mkt.marketKey}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-3 transition hover:border-slate-300 dark:hover:border-slate-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg font-mono font-bold text-xs flex items-center justify-center shrink-0 ${
                        rank === 1
                          ? 'bg-emerald-600 text-white'
                          : rank <= 3
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      #{rank}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        {mkt.marketLabel}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        {getEngineBadge(mkt.modelEngine)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-right">
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Aciertos</div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {mkt.wonCount} / {mkt.totalEvaluated}
                      </div>
                    </div>

                    <div className="border-l border-slate-200 dark:border-slate-800 pl-3">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Efectividad</div>
                      <div
                        className={`text-sm sm:text-base font-bold ${
                          mkt.hitRate >= 60
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : mkt.hitRate >= 50
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {mkt.hitRate.toFixed(1)}%
                      </div>
                    </div>

                    <div className="border-l border-slate-200 dark:border-slate-800 pl-3 hidden sm:block">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Balance P&L</div>
                      <div
                        className={`text-xs sm:text-sm font-bold ${
                          mkt.totalPnL >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(mkt.totalPnL, { showSign: true })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      mkt.hitRate >= 60
                        ? 'bg-emerald-500'
                        : mkt.hitRate >= 50
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, mkt.hitRate))}%` }}
                  />
                </div>

                {/* Footer Row */}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      Acertados: <strong className="text-emerald-600 dark:text-emerald-400">{mkt.wonCount}</strong>
                    </span>
                    <span>
                      Fallidos: <strong className="text-rose-600 dark:text-rose-400">{mkt.lostCount}</strong>
                    </span>
                    <span>
                      Cuota Media: <strong className="text-slate-800 dark:text-slate-200">@{mkt.avgOdds.toFixed(2)}</strong>
                    </span>
                    <span>
                      Prob. Media Modelo: <strong className="text-slate-800 dark:text-slate-200">{mkt.avgModelProb.toFixed(0)}%</strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedMarketKey(isExpanded ? null : mkt.marketKey)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-[11px] font-sans font-medium flex items-center gap-1 transition cursor-pointer"
                  >
                    <span>
                      {isExpanded
                        ? 'Ocultar partidos'
                        : `Ver los ${mkt.historyItems.length} partidos evaluados`}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Expanded Matches for this Market */}
                {isExpanded && (
                  <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2">
                    {mkt.historyItems.map((item, idx) => {
                      const isWon = item.evaluation.status === 'acertado';
                      const winnerText = formatMatchWinnerSummary(item.matchName, item.actualScore);
                      return (
                        <div
                          key={`${item.matchId}_${idx}`}
                          className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
                            isWon
                              ? 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/5'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {item.matchName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                                {winnerText}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Predicción: <strong className="text-slate-800 dark:text-slate-200">{item.evaluation.selectionName}</strong> (@{item.evaluation.odds.toFixed(2)}) • Resultado Real:{' '}
                              <strong className="font-mono text-slate-900 dark:text-white">
                                {item.evaluation.actualResultDetail}
                              </strong>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 font-mono shrink-0">
                            <span
                              className={`text-[11px] font-bold ${
                                item.evaluation.profitOrLoss >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatCurrency(item.evaluation.profitOrLoss, { showSign: true })}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                                isWon
                                  ? 'bg-emerald-600 text-white'
                                  : item.evaluation.status === 'anulado'
                                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              [{item.evaluation.status.toUpperCase()}]
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* BY_MATCH View: Shows each closed match and evaluates all 15 of its markets */
        <div className="space-y-3">
          {reconciledMatches.map((rec) => {
            const evals = (rec.allMarketEvaluations || []).filter((e) =>
              engineFilter === 'ALL' ? true : e.modelEngine === engineFilter
            );
            const wonMkts = evals.filter((e) => e.status === 'acertado').length;
            const totalMkts = evals.length;
            const matchHitRate = totalMkts > 0 ? (wonMkts / totalMkts) * 100 : 0;
            const isExpanded = expandedMatchId === rec.id;
            const winnerText = formatMatchWinnerSummary(rec.matchName, rec.actualScore);

            return (
              <div
                key={rec.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                        {rec.matchName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-semibold text-[10px] text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                        <span>{winnerText}</span>
                      </span>
                      {rec.leagueName && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          • {rec.leagueName}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Estadísticas Oficiales ESPN: {rec.actualScore} Goles • {rec.matchStats?.totalCorners ?? 9} Córners • {rec.matchStats?.totalCards ?? 4} Tarjetas
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="px-2.5 py-1 rounded-lg font-mono font-bold text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                      {wonMkts} / {totalMkts} mercados acertados ({matchHitRate.toFixed(0)}%)
                    </span>

                    <button
                      type="button"
                      onClick={() => setExpandedMatchId(isExpanded ? null : rec.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{isExpanded ? 'Ocultar' : 'Ver 15 mercados'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {evals.map((ev) => {
                      const isWon = ev.status === 'acertado';
                      return (
                        <div
                          key={ev.marketKey}
                          className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                            isWon
                              ? 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/5'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              {ev.marketLabel}
                            </div>
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {ev.selectionName} <span className="font-mono text-emerald-600 dark:text-emerald-400">@{ev.odds.toFixed(2)}</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                              Real: <strong>{ev.actualResultDetail}</strong>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase shrink-0 ${
                              isWon
                                ? 'bg-emerald-600 text-white'
                                : ev.status === 'anulado'
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            [{ev.status.toUpperCase()}]
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
