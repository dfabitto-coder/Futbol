/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { FilterObjective, LeagueId, Match, SearchProfile, ValueEdgeSignal } from '../../types/football';
import { LEAGUES_DATA } from '../LeagueFilter';

interface MatchesTabProps {
  matches: Match[];
  selectedLeague: LeagueId | 'all';
  onSelectLeague: (league: LeagueId | 'all') => void;
  isLoading: boolean;
  activeProfile?: SearchProfile;
  onUpdateProfileObjective?: (objective: FilterObjective) => void;
}

export const MatchesTab: React.FC<MatchesTabProps> = ({
  matches,
  selectedLeague,
  onSelectLeague,
  isLoading,
  activeProfile,
  onUpdateProfileObjective,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE' | 'SCHEDULED' | 'FINISHED'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);

  // Active filter objective: 'VALUE' vs 'PROBABILITY'
  const filterObjective: FilterObjective = activeProfile?.filterObjective || 'VALUE';

  const handleToggleObjective = (objective: FilterObjective) => {
    if (onUpdateProfileObjective) {
      onUpdateProfileObjective(objective);
    }
  };

  // Helper to get match's highest probability signal
  const getMatchHighestProbSignal = (m: Match): ValueEdgeSignal | undefined => {
    const signals = m.prediction.allSignals || [];
    if (signals.length === 0) return m.prediction.bestSignal;
    return [...signals].sort((a, b) => b.modelProb - a.modelProb)[0];
  };

  // Helper to get match's best value edge signal
  const getMatchBestValueSignal = (m: Match): ValueEdgeSignal | undefined => {
    return m.prediction.bestSignal;
  };

  // Filter matches
  const filtered = matches.filter((m) => {
    if (selectedLeague !== 'all' && m.leagueId !== selectedLeague) return false;
    if (statusFilter === 'LIVE' && m.status !== 'live') return false;
    if (statusFilter === 'SCHEDULED' && m.status !== 'scheduled') return false;
    if (statusFilter === 'FINISHED' && m.status !== 'finished') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        m.homeTeam.name.toLowerCase().includes(q) ||
        m.awayTeam.name.toLowerCase().includes(q) ||
        m.leagueName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Sort matches based on selected objective:
  // VALUE -> Highest Edge % first
  // PROBABILITY -> Highest Model Win Probability % first
  filtered.sort((a, b) => {
    if (filterObjective === 'PROBABILITY') {
      const probA = getMatchHighestProbSignal(a)?.modelProb || Math.max(a.prediction.homeProb, a.prediction.awayProb);
      const probB = getMatchHighestProbSignal(b)?.modelProb || Math.max(b.prediction.homeProb, b.prediction.awayProb);
      return probB - probA;
    } else {
      const edgeA = getMatchBestValueSignal(a)?.edgePct || 0;
      const edgeB = getMatchBestValueSignal(b)?.edgePct || 0;
      return edgeB - edgeA;
    }
  });

  const countLive = matches.filter((m) => m.status === 'live').length;

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Top Filter and Search Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              <span>Partidos</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">({filtered.length})</span>
          </div>

          <div className="relative min-w-[200px] sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar equipo o liga..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none focus:border-emerald-500 shadow-xs"
            />
          </div>
        </div>

        {/* Objective & Status Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Criterio: Valor vs Mayor Probabilidad */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
            <span className="text-[10px] text-slate-400 font-medium px-1.5 hidden sm:inline">Criterio:</span>
            <button
              type="button"
              onClick={() => handleToggleObjective('VALUE')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                filterObjective === 'VALUE'
                  ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>💎</span>
              <span>Por Valor (EV+)</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleObjective('PROBABILITY')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                filterObjective === 'PROBABILITY'
                  ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>🎯</span>
              <span>Mayor Probabilidad</span>
            </button>
          </div>

          {/* Status Filter */}
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {[
              { id: 'ALL', label: 'Todos' },
              { id: 'LIVE', label: countLive > 0 ? `En Directo (${countLive})` : 'En Directo' },
              { id: 'SCHEDULED', label: 'Próximos' },
              { id: 'FINISHED', label: 'Finalizados' },
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setStatusFilter(st.id as any)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  statusFilter === st.id
                    ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* League Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {LEAGUES_DATA.map((lg) => (
            <button
              key={lg.id}
              onClick={() => onSelectLeague(lg.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                selectedLeague === lg.id
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>{lg.flag}</span> <span className="ml-1">{lg.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Match List */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          Cargando partidos de ligas oficiales...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-500 dark:text-slate-400">
          No hay partidos que coincidan con los filtros seleccionados.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((m) => {
            const isExpanded = expandedMatchId === m.id;
            const kickoff = new Date(m.date);
            const timeStr = kickoff.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateStr = kickoff.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

            const signals = m.prediction.allSignals || [];
            
            // In PROBABILITY mode, sort markets by highest model probability
            // In VALUE mode, sort markets by highest edgePct
            const sortedSignals = [...signals].sort((a, b) => {
              if (filterObjective === 'PROBABILITY') {
                return b.modelProb - a.modelProb;
              }
              return b.edgePct - a.edgePct;
            });

            const topSignal = filterObjective === 'PROBABILITY' 
              ? getMatchHighestProbSignal(m) 
              : getMatchBestValueSignal(m);

            return (
              <div
                key={m.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3.5 space-y-2.5 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-xs"
              >
                {/* Header: League & Time */}
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{m.leagueName}</span>
                    <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
                    <span className="text-slate-500 hidden sm:inline">{m.roundName}</span>
                  </div>

                  <div className="font-mono text-[11px]">
                    {m.status === 'live' ? (
                      <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-500/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                        {m.clock || 'EN DIRECTO'}
                      </span>
                    ) : m.status === 'finished' ? (
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Finalizado</span>
                    ) : (
                      <span>{dateStr} {timeStr}</span>
                    )}
                  </div>
                </div>

                {/* Matchup row */}
                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <img
                      src={m.homeTeam.logo}
                      alt=""
                      className="w-5 h-5 object-contain shrink-0"
                      onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                    />
                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">{m.homeTeam.name}</span>
                  </div>

                  {/* Score or VS */}
                  <div className="font-mono px-2 text-center shrink-0">
                    {m.status === 'live' || m.status === 'finished' ? (
                      <span className="font-bold text-sm text-slate-900 dark:text-white px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        {m.homeScore ?? 0} - {m.awayScore ?? 0}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">vs</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 justify-end min-w-0 flex-1 text-right">
                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">{m.awayTeam.name}</span>
                    <img
                      src={m.awayTeam.logo}
                      alt=""
                      className="w-5 h-5 object-contain shrink-0"
                      onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                    />
                  </div>
                </div>

                {/* Best Pick summary & toggle based on objective */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/60 text-xs">
                  {topSignal ? (
                    <div className="flex items-center gap-2 min-w-0 font-mono">
                      <span className="text-slate-400 text-[11px] font-sans hidden sm:inline">
                        {filterObjective === 'PROBABILITY' ? '🎯 Mayor Probabilidad:' : '💎 Mejor Valor:'}
                      </span>
                      <strong className="text-slate-900 dark:text-white truncate font-sans font-bold">{topSignal.selectionName}</strong>
                      <span className="text-slate-600 dark:text-slate-300 font-bold">@{topSignal.bestOdds.toFixed(2)}</span>
                      
                      {filterObjective === 'PROBABILITY' ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          {(topSignal.modelProb * 100).toFixed(0)}% prob
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                          +{topSignal.edgePct.toFixed(1)}% edge
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400 text-xs">Sin pronóstico destacado</span>
                  )}

                  <button
                    onClick={() => setExpandedMatchId(isExpanded ? null : m.id)}
                    className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer shrink-0 font-medium"
                  >
                    <span>{isExpanded ? 'Ocultar' : `Mercados (${sortedSignals.length})`}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Expanded Markets List */}
                {isExpanded && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 animate-in fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {sortedSignals.slice(0, 8).map((sig, sIdx) => {
                        const isPrimaryProb = filterObjective === 'PROBABILITY' && sig.modelProb >= 0.60;
                        const isPrimaryValue = filterObjective === 'VALUE' && sig.edgePct >= 4.0;
                        
                        return (
                          <div
                            key={`${sig.pick}_${sIdx}`}
                            className={`p-2 rounded-lg flex items-center justify-between text-xs ${
                              isPrimaryProb || isPrimaryValue
                                ? 'bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30'
                                : 'bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/60'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{sig.selectionName}</div>
                              <div className="text-[10px] text-slate-500">{sig.marketName}</div>
                            </div>

                            <div className="flex items-center gap-2.5 font-mono text-right shrink-0">
                              <span className="text-slate-700 dark:text-slate-300 font-bold">@{sig.bestOdds.toFixed(2)}</span>
                              
                              {filterObjective === 'PROBABILITY' ? (
                                <span className={`font-bold ${sig.modelProb >= 0.60 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                  {(sig.modelProb * 100).toFixed(0)}%
                                </span>
                              ) : (
                                <span className={sig.edgePct > 0 ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-slate-400'}>
                                  {sig.edgePct > 0 ? `+${sig.edgePct.toFixed(1)}%` : `${sig.edgePct.toFixed(1)}%`}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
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
