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
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { BankrollSettings, Match, SearchProfile, ValueEdgeSignal } from '../../types/football';

interface Top5TabProps {
  matches: Match[];
  bankroll: BankrollSettings;
  activeProfile: SearchProfile;
  isLoading: boolean;
  onOpenMonteCarlo?: () => void;
}

export const Top5Tab: React.FC<Top5TabProps> = ({
  matches,
  bankroll,
  activeProfile,
  isLoading,
  onOpenMonteCarlo,
}) => {
  const [selectedMarketCategory, setSelectedMarketCategory] = useState<string>('all');
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const topCount = activeProfile.top5Count || 5;

  // Only the 4 core markets requested: 1X2, Over/Under 2.5, Ambos Marcan (BTTS), Doble Oportunidad
  const isCoreMarket = (pick: string): boolean => {
    return (
      ['1', 'X', '2'].includes(pick) ||
      ['Over2.5', 'Under2.5'].includes(pick) ||
      ['BTTS_Yes', 'BTTS_No'].includes(pick) ||
      ['1X', 'X2', '12'].includes(pick)
    );
  };

  // Flatten signals restricted strictly to the 4 core markets
  const allCandidates: Array<{ match: Match; signal: ValueEdgeSignal }> = [];
  matches.forEach((m) => {
    (m.prediction.allSignals || []).forEach((sig) => {
      if (!isCoreMarket(sig.pick)) return;

      // Filter by selected core market tab
      if (selectedMarketCategory !== 'all') {
        if (selectedMarketCategory === '1X2' && !['1', 'X', '2'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'OU25' && !['Over2.5', 'Under2.5'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'BTTS' && !['BTTS_Yes', 'BTTS_No'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'DC' && !['1X', 'X2', '12'].includes(sig.pick)) return;
      }

      if (sig.edgePct >= activeProfile.minEdge) {
        allCandidates.push({ match: m, signal: sig });
      }
    });
  });

  // Sort by double signal then edgePct descending
  allCandidates.sort((a, b) => {
    if (a.signal.isDoubleSignal && !b.signal.isDoubleSignal) return -1;
    if (!a.signal.isDoubleSignal && b.signal.isDoubleSignal) return 1;
    return b.signal.edgePct - a.signal.edgePct;
  });

  const topPicks = allCandidates.slice(0, topCount);

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Streamlined Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span>Pronósticos con Valor</span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/20 font-medium">
              4 Mercados Clave (+{activeProfile.minEdge}% min)
            </span>
          </h2>
        </div>

        {/* 4 Core Market Filters & Monte Carlo Button */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { id: 'all', label: 'Todos (4 Mercados)' },
            { id: '1X2', label: '1X2' },
            { id: 'OU25', label: 'Over / Under 2.5' },
            { id: 'BTTS', label: 'Ambos Marcan' },
            { id: 'DC', label: 'Doble Oportunidad' },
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

          {onOpenMonteCarlo && (
            <button
              onClick={onOpenMonteCarlo}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs ml-1"
              title="Abrir Simulador Monte Carlo & Riesgo de Ruina"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Simulador Monte Carlo</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid of Picks */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          Calculando probabilidades Dixon-Coles en tiempo real...
        </div>
      ) : topPicks.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-500 dark:text-slate-400">
          No hay pronósticos que alcancen el umbral de valor (+{activeProfile.minEdge}%) en los 4 mercados seleccionados.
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

                {/* Pick & Edge Row */}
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
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Ventaja</div>
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">+{sig.edgePct.toFixed(1)}%</div>
                    </div>
                    <div className="border-l border-slate-200 dark:border-slate-800 pl-3">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Sugerido</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-200">
                        {sig.recommendedStake} {bankroll.currency}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Bar: Bookmaker and Details toggle */}
                <div className="pt-0.5 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">
                    Casa: <strong className="text-slate-700 dark:text-slate-300 font-medium">{sig.bookmaker}</strong>
                  </span>

                  <button
                    onClick={() => setExpandedIndex(isExpanded ? null : idx)}
                    className="flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition cursor-pointer font-medium"
                  >
                    <span>{isExpanded ? 'Menos' : 'Detalles & xG'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Details */}
                {isExpanded && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 animate-in fade-in">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Prob. Estimada</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">{(sig.modelProb * 100).toFixed(1)}%</span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Valor Esperado</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">+{(sig.expectedValue * 100).toFixed(1)}%</span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Goles xG Proy.</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {match.prediction.expectedHomeGoals.toFixed(2)} - {match.prediction.expectedAwayGoals.toFixed(2)}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Línea Apertura</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          @{sig.openingOdds?.toFixed(2) || sig.bestOdds.toFixed(2)} ➔ @{sig.bestOdds.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Fatigue & Absence Context (Idea 2) */}
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 dark:text-slate-400">
                      <div>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">Descanso / Fatiga: </span>
                        <span>{sig.fatigueImpactText || 'Descanso normal de calendario'}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">Bajas Sensibles: </span>
                        <span>{sig.keyAbsenceImpactText || 'Sin ausencias clave'}</span>
                      </div>
                    </div>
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
