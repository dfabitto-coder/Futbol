/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronUp,
  Clock,
  Dices,
  Flame,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { BankrollSettings, FilterObjective, Match, SearchProfile, ValueEdgeSignal } from '../../types/football';
import { useCurrency } from '../../context/CurrencyContext';

interface Top5TabProps {
  matches: Match[];
  bankroll: BankrollSettings;
  activeProfile: SearchProfile;
  isLoading: boolean;
  onOpenMonteCarlo?: () => void;
  onUpdateProfileObjective?: (objective: FilterObjective) => void;
}

export const Top5Tab: React.FC<Top5TabProps> = ({
  matches,
  activeProfile,
  isLoading,
  onOpenMonteCarlo,
  onUpdateProfileObjective,
}) => {
  const { formatCurrency } = useCurrency();
  const [selectedMarketCategory, setSelectedMarketCategory] = useState<string>('all');
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const currentObjective: FilterObjective = activeProfile.filterObjective || 'VALUE';
  const topCount = activeProfile.top5Count || 5;

  const handleToggleObjective = (obj: FilterObjective) => {
    if (onUpdateProfileObjective) {
      onUpdateProfileObjective(obj);
    }
  };

  // TAREA 1: 3 Independent Statistical Modules:
  // - GOLES (1X2, O/U, BTTS, AH): Dixon-Coles & Poisson Matrix
  // - CÓRNERS (O/U 8.5, 9.5, 10.5): Poisson Distribution from last 10 ESPN matches For/Against averages
  // - TARJETAS (O/U 3.5, 4.5): Negative Binomial from Assigned Referee cards avg + Team fouls
  const isCoreMarket = (pick: string): boolean => {
    return (
      ['1', 'X', '2'].includes(pick) ||
      ['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(pick) ||
      ['BTTS_Yes', 'BTTS_No'].includes(pick) ||
      ['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(pick) ||
      pick.startsWith('Corners_') ||
      pick.startsWith('Cards_')
    );
  };

  const minProbThreshold = (activeProfile.minProbability || 55) / 100;

  // Flatten signals restricted strictly to compatible markets and with RULE 1 (Edge <= 10.0% cap)
  const allCandidates: Array<{ match: Match; signal: ValueEdgeSignal }> = [];
  const fallbackCandidates: Array<{ match: Match; signal: ValueEdgeSignal }> = [];

  matches.forEach((m) => {
    (m.prediction.allSignals || []).forEach((sig) => {
      if (!isCoreMarket(sig.pick)) return;

      // RULE 1: STRICT SAFETY CAP - Ignore any bet where calculated Edge exceeds +10.0%
      if (sig.isAnomalousEdge || sig.edgePct > 10.0) return;

      // Filter by selected market category tab
      if (selectedMarketCategory !== 'all') {
        if (selectedMarketCategory === '1X2' && !['1', 'X', '2'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'OU25' && !['Over2.5', 'Under2.5', 'Over1.5', 'Under1.5', 'Over3.5', 'Under3.5'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'BTTS' && !['BTTS_Yes', 'BTTS_No'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'CORNERS' && !sig.pick.startsWith('Corners_')) return;
        if (selectedMarketCategory === 'CARDS' && !sig.pick.startsWith('Cards_')) return;
        if (selectedMarketCategory === 'AH' && !['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(sig.pick)) return;
      }

      fallbackCandidates.push({ match: m, signal: sig });

      if (currentObjective === 'PROBABILITY') {
        // En modo Mayor Probabilidad: exige el umbral de probabilidad
        if (sig.modelProb >= minProbThreshold) {
          allCandidates.push({ match: m, signal: sig });
        }
      } else {
        // En modo Puro Valor: exige el umbral de ventaja (edge %) dentro del cap (+activeProfile.minEdge% a +10.0%)
        if (sig.edgePct >= activeProfile.minEdge && sig.edgePct <= 10.0) {
          allCandidates.push({ match: m, signal: sig });
        }
      }
    });
  });

  // Choose list: if allCandidates is empty in probability mode, fallback to top probability candidates
  const listToUse = allCandidates.length > 0 ? allCandidates : fallbackCandidates;

  // Sort candidates based on currentObjective
  listToUse.sort((a, b) => {
    if (currentObjective === 'PROBABILITY') {
      // Prioritize highest model probability
      if (b.signal.modelProb !== a.signal.modelProb) {
        return b.signal.modelProb - a.signal.modelProb;
      }
      return b.signal.edgePct - a.signal.edgePct;
    } else {
      // Mode VALUE: Sort by double signal then edgePct descending (all are <= 10%)
      if (a.signal.isDoubleSignal && !b.signal.isDoubleSignal) return -1;
      if (!a.signal.isDoubleSignal && b.signal.isDoubleSignal) return 1;
      return b.signal.edgePct - a.signal.edgePct;
    }
  });

  const topPicks = listToUse.slice(0, topCount);

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Streamlined Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span>{currentObjective === 'PROBABILITY' ? 'Pronósticos por Mayor Probabilidad' : 'Pronósticos con Puro Valor'}</span>
          </h2>
          <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/20 font-medium">
            {currentObjective === 'PROBABILITY' 
              ? `Mayor Probabilidad (≥${(minProbThreshold * 100).toFixed(0)}%)` 
              : `4 Mercados Clave (+${activeProfile.minEdge}% min edge)`}
          </span>
        </div>

        {/* Objective Switcher */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => handleToggleObjective('VALUE')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              currentObjective === 'VALUE'
                ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>💎</span>
            <span>Por Valor</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleObjective('PROBABILITY')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              currentObjective === 'PROBABILITY'
                ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>🎯</span>
            <span>Mayor Probabilidad</span>
          </button>
        </div>
      </div>

      {/* Multi-Engine Market Filters & Monte Carlo Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { id: 'all', label: 'Todos los Mercados' },
            { id: '1X2', label: '⚽ 1X2 (Dixon-Coles)' },
            { id: 'OU25', label: '⚽ Goles O/U (Dixon-Coles)' },
            { id: 'BTTS', label: '⚽ Ambos Marcan' },
            { id: 'CORNERS', label: '🚩 Córners (Poisson 10P)' },
            { id: 'CARDS', label: '🟨 Tarjetas (Binomial Neg.)' },
            { id: 'AH', label: '⚖️ Hándicap Asiático' },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedMarketCategory(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                selectedMarketCategory === cat.id
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {onOpenMonteCarlo && (
          <button
            onClick={onOpenMonteCarlo}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            title="Abrir Simulador Monte Carlo & Riesgo de Ruina"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Simulador Monte Carlo</span>
          </button>
        )}
      </div>

      {/* Rule 4 & Rule 1: Mandatory Lineup Warning + Edge Cap Banner */}
      {currentObjective === 'VALUE' && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <span><strong>Alerta:</strong> El modelo no tiene en cuenta lesiones ni alineaciones.</span>
          </div>
          <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
            🛡️ Cap de Seguridad: Ignorando edges &gt; +10.0%
          </span>
        </div>
      )}

      {/* Grid of Picks */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          Calculando probabilidades Dixon-Coles en tiempo real...
        </div>
      ) : topPicks.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-500 dark:text-slate-400">
          No hay pronósticos que alcancen los filtros seleccionados para la fecha de hoy dentro del límite de seguridad (+10% max edge).
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {topPicks.map((item, idx) => {
            const { match, signal: sig } = item;
            const kickoff = new Date(match.date);
            const timeStr = kickoff.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateStr = kickoff.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
            const isExpanded = expandedIndex === idx;

            return (
              <div
                key={`${match.id}_${sig.pick}_${idx}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-xs"
              >
                {/* Match Header */}
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">{match.leagueName}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                    <span>{dateStr} {timeStr}</span>
                  </div>
                </div>

                {/* Teams Row */}
                <div className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={match.homeTeam.logo}
                      alt=""
                      className="w-5 h-5 object-contain shrink-0"
                      onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                    />
                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">{match.homeTeam.name}</span>
                  </div>
                  <span className="text-xs text-slate-400 font-medium">vs</span>
                  <div className="flex items-center gap-2 justify-end min-w-0">
                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">{match.awayTeam.name}</span>
                    <img
                      src={match.awayTeam.logo}
                      alt=""
                      className="w-5 h-5 object-contain shrink-0"
                      onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                    />
                  </div>
                </div>

                {/* Real-world Execution Badges: CLV, Steam/Movement, Liquidity */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  {sig.oddsMovement === 'DROPPING' && (
                    <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 font-bold flex items-center gap-1">
                      <TrendingDown className="w-3 h-3 text-blue-500" />
                      <span>Steam / Cuota Cayendo ({sig.oddsMovementPct}%)</span>
                    </span>
                  )}

                  {sig.clvEstimatedPct !== undefined && sig.clvEstimatedPct > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 font-bold flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-500" />
                      <span>CLV +{sig.clvEstimatedPct}% vs Sharp</span>
                    </span>
                  )}

                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-medium flex items-center gap-1">
                    <span className={`h-1.5 w-1.5 rounded-full ${sig.liquidityTier === 'ALTA' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                    <span>Liq. {sig.liquidityTier || 'ALTA'} ({sig.executionViabilityScore ?? 92}/100)</span>
                  </span>
                </div>

                {/* Stale Odds Warning Banner */}
                {sig.isStaleWarning && (
                  <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{sig.staleWarningText}</span>
                  </div>
                )}

                {/* Pick & Metrics Row */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium">{sig.marketName}</div>
                    <div className="text-sm font-black text-slate-900 dark:text-white truncate">{sig.selectionName}</div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono text-right">
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Cuota</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">@{sig.bestOdds.toFixed(2)}</div>
                    </div>

                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {currentObjective === 'PROBABILITY' ? 'Probabilidad' : 'Ventaja'}
                      </div>
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                        {currentObjective === 'PROBABILITY'
                          ? `${(sig.modelProb * 100).toFixed(0)}%`
                          : `+${sig.edgePct.toFixed(1)}%`}
                      </div>
                    </div>

                    <div className="border-l border-slate-200 dark:border-slate-800 pl-3">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Sugerido</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-200">
                        {formatCurrency(sig.recommendedStake)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statistical Engine Projection Context (Dixon-Coles vs Poisson Corners vs NegBinomial Cards) */}
                {sig.secondaryProjectionText ? (
                  <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-950/80 border border-slate-200/70 dark:border-slate-800/70 text-slate-600 dark:text-slate-300 font-mono">
                    {sig.secondaryProjectionText}
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] px-1 text-slate-500 dark:text-slate-400 font-mono">
                    <div>
                      Dixon-Coles xG: <span className="font-bold text-slate-700 dark:text-slate-300">{sig.xGExpectedHome?.toFixed(2) || match.prediction.expectedHomeGoals.toFixed(2)}</span> vs{' '}
                      <span className="font-bold text-slate-700 dark:text-slate-300">{sig.xGExpectedAway?.toFixed(2) || match.prediction.expectedAwayGoals.toFixed(2)}</span>
                    </div>
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-sans">
                      {sig.fatigueImpactText || 'Condición física óptima'}
                    </div>
                  </div>
                )}

                {/* Rule 4: Lineup & Injury Warning inside pick card */}
                {currentObjective === 'VALUE' && (
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 bg-amber-500/5 border border-amber-500/20 px-2.5 py-1 rounded-lg flex items-center gap-1.5 font-sans">
                    <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                    <span>Alerta: El modelo no tiene en cuenta lesiones ni alineaciones.</span>
                  </div>
                )}

                {/* Collapsible Quantitative Breakdown */}
                <button
                  onClick={() => setExpandedIndex(isExpanded ? null : idx)}
                  className="w-full pt-1.5 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                >
                  <span>Análisis Cuantitativo & Kelly Fraccional</span>
                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {isExpanded && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs font-mono animate-in fade-in">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center p-2 rounded-lg bg-slate-50 dark:bg-slate-950">
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">Prob. Modelo</div>
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          {(sig.modelProb * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">Prob. Implícita</div>
                        <div className="font-bold text-slate-600 dark:text-slate-400">
                          {(sig.impliedProb * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">Ventaja Neta</div>
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          +{sig.edgePct.toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">Kelly Fraccional</div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {(sig.kellyFraction * 100).toFixed(2)}%
                        </div>
                      </div>
                    </div>

                    {sig.beatsPinnacle && (
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 font-sans font-medium">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Bate la cuota justa sin margen de Pinnacle.</span>
                      </div>
                    )}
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
