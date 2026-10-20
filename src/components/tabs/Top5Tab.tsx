/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Clock,
} from 'lucide-react';
import { BankrollSettings, Match, SearchProfile, ValueEdgeSignal } from '../../types/football';

interface Top5TabProps {
  matches: Match[];
  bankroll: BankrollSettings;
  activeProfile: SearchProfile;
  isLoading: boolean;
}

export const Top5Tab: React.FC<Top5TabProps> = ({
  matches,
  bankroll,
  activeProfile,
  isLoading,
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

        {/* 4 Core Market Filters */}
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
                    <span>{isExpanded ? 'Menos' : 'Detalles'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Details */}
                {isExpanded && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-300 animate-in fade-in">
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Prob. Estimada</span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">{(sig.modelProb * 100).toFixed(1)}%</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Valor Esperado</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">+{(sig.expectedValue * 100).toFixed(1)}%</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Goles xG</span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">{match.prediction.expectedHomeGoals} - {match.prediction.expectedAwayGoals}</span>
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
