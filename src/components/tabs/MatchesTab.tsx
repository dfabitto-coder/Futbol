/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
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
import { useCurrency } from '../../context/CurrencyContext';

export function isMatchCurrentlyLive(m: Match): boolean {
  if (m.status === 'finished' || m.status === 'postponed' || m.status === 'cancelled') {
    return false;
  }
  if (m.status === 'live') return true;

  const disp = (m.statusDisplay || '').toUpperCase().trim();
  const clk = (m.clock || '').toUpperCase().trim();
  const liveTokens = ['IN', 'LIVE', '1H', '2H', 'HT', 'ET', 'PEN', 'EN JUEGO', 'EN VIVO', 'ENTRETIEMPO', 'FIRST HALF', 'SECOND HALF'];
  if (liveTokens.includes(disp) || liveTokens.includes(clk)) return true;
  if (/^\d+(\+\d+)?'$/.test(disp) || /^\d+(\+\d+)?'$/.test(clk)) return true;

  // Timezone-safe active playing window check: if kickoff has passed within last 115 minutes and not finished
  if (m.date) {
    const kickoffMs = new Date(m.date).getTime();
    const nowMs = Date.now();
    const elapsedMinutes = (nowMs - kickoffMs) / (1000 * 60);
    if (elapsedMinutes >= 0 && elapsedMinutes <= 115) {
      return true;
    }
  }

  return false;
}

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
  const { formatCurrency } = useCurrency();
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

  // TAREA 1: 3 Independent Statistical Modules:
  // - GOLES (1X2, O/U, BTTS, AH): Dixon-Coles & Matriz de Poisson
  // - CÓRNERS (O/U): Distribución de Poisson con promedios A Favor/En Contra (últ. 10 partidos ESPN)
  // - TARJETAS (O/U): Distribución Binomial Negativa con promedio del Árbitro asignado y Faltas de equipos
  const isCompatibleMultiEngineMarket = (pick: string): boolean => {
    return (
      ['1', 'X', '2'].includes(pick) ||
      ['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(pick) ||
      ['BTTS_Yes', 'BTTS_No'].includes(pick) ||
      ['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(pick) ||
      pick.startsWith('Corners_') ||
      pick.startsWith('Cards_')
    );
  };

  // Helper to get match's highest probability signal from compatible markets
  const getMatchHighestProbSignal = (m: Match): ValueEdgeSignal | undefined => {
    const signals = (m.prediction.allSignals || []).filter((s) => isCompatibleMultiEngineMarket(s.pick));
    if (signals.length === 0) return undefined;
    return [...signals].sort((a, b) => b.modelProb - a.modelProb)[0];
  };

  // Helper to get match's best value edge signal (RULE 1: capped at +10.0%, non-anomalous)
  const getMatchBestValueSignal = (m: Match): ValueEdgeSignal | undefined => {
    const signals = (m.prediction.allSignals || []).filter(
      (s) => isCompatibleMultiEngineMarket(s.pick) && !s.isAnomalousEdge && s.edgePct <= 10.0 && s.edgePct >= 0
    );
    if (signals.length === 0) return undefined;
    return [...signals].sort((a, b) => {
      if (a.isDoubleSignal && !b.isDoubleSignal) return -1;
      if (!a.isDoubleSignal && b.isDoubleSignal) return 1;
      return b.edgePct - a.edgePct;
    })[0];
  };

  // Filter matches
  const filtered = matches.filter((m) => {
    const liveNow = isMatchCurrentlyLive(m);
    if (selectedLeague !== 'all' && m.leagueId !== selectedLeague) return false;
    if (statusFilter === 'LIVE' && !liveNow) return false;
    if (statusFilter === 'SCHEDULED' && (m.status !== 'scheduled' || liveNow)) return false;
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
  // VALUE -> Highest Edge % first (strictly capped <= 10.0%)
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

  const countLive = matches.filter((m) => isMatchCurrentlyLive(m)).length;
  const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Bogota';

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

      {/* Rule 4: Mandatory Lineup & Injury Alert Banner for Value Betting */}
      {filterObjective === 'VALUE' && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span><strong>Alerta:</strong> El modelo no tiene en cuenta lesiones ni alineaciones.</span>
          <span className="ml-auto text-[11px] text-amber-600/80 dark:text-amber-400/80 hidden sm:inline">🛡️ Cap de seguridad +10% activo</span>
        </div>
      )}

      {/* Match List */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          Cargando partidos de ligas oficiales para la fecha de hoy...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-500 dark:text-slate-400 space-y-2">
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            {statusFilter === 'LIVE'
              ? 'No hay partidos en juego en este preciso minuto.'
              : 'No hay partidos programados para la fecha de hoy en esta competición.'}
          </p>
          <p className="text-xs text-slate-400">
            {statusFilter === 'LIVE'
              ? `Zona horaria sincronizada (${userTimeZone}). Puedes ver los próximos partidos de hoy cambiando al filtro «Próximos» o «Todos».`
              : 'Selecciona «Todas las Ligas» o consulta las competiciones con jornada activa hoy (como Liga BetPlay, Champions League o Liga MX).'}
          </p>
          {statusFilter === 'LIVE' && matches.some((m) => m.status === 'scheduled') && (
            <button
              type="button"
              onClick={() => setStatusFilter('SCHEDULED')}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-semibold cursor-pointer hover:bg-emerald-500/25 transition"
            >
              <span>Ver próximos partidos de hoy ({matches.filter((m) => m.status === 'scheduled').length})</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((m) => {
            const isExpanded = expandedMatchId === m.id;
            const isLive = isMatchCurrentlyLive(m);
            const kickoff = new Date(m.date);
            const timeStr = kickoff.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateStr = kickoff.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

            // Include signals from the 3 independent statistical modules (Goles Dixon-Coles, Córners Poisson 10P, Tarjetas Binomial Negativa)
            const compatibleSignals = (m.prediction.allSignals || []).filter((s) =>
              isCompatibleMultiEngineMarket(s.pick)
            );
            
            // In PROBABILITY mode, sort markets by highest model probability
            // In VALUE mode, sort markets by highest edgePct with anomaly cap
            const sortedSignals = [...compatibleSignals].sort((a, b) => {
              if (filterObjective === 'PROBABILITY') {
                return b.modelProb - a.modelProb;
              }
              const aAnom = a.isAnomalousEdge || a.edgePct > 10.0;
              const bAnom = b.isAnomalousEdge || b.edgePct > 10.0;
              if (!aAnom && bAnom) return -1;
              if (aAnom && !bAnom) return 1;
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
                    {isLive ? (
                      <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-500/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                        {m.clock || m.statusDisplay || 'EN DIRECTO'}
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
                    {isLive || m.status === 'finished' ? (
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
                    <div className="flex flex-wrap items-center gap-2 min-w-0 font-mono">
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

                      {topSignal.recommendedStake > 0 && (
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          Stake: {formatCurrency(topSignal.recommendedStake)}
                        </span>
                      )}

                      {filterObjective === 'VALUE' && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 hidden lg:inline ml-1 font-sans">
                          (Sin alineaciones)
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400 text-xs">Sin pronóstico destacado dentro del límite de seguridad</span>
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
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 animate-in fade-in">
                    {/* Independent Statistical Models Summary Bar */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px] font-mono">
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">⚽ Dixon-Coles (Goles):</span>{' '}
                        <span>λ={m.prediction.expectedHomeGoals.toFixed(2)} vs μ={m.prediction.expectedAwayGoals.toFixed(2)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
                        <span className="text-blue-600 dark:text-blue-400 font-bold">🚩 Poisson Córners (10P):</span>{' '}
                        <span>Media {m.prediction.expectedCorners ?? 9.5} ({m.homeTeam.cornersForAvg ?? 4.8} + {m.awayTeam.cornersForAvg ?? 4.4})</span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
                        <span className="text-amber-600 dark:text-amber-400 font-bold">🟨 Binomial Neg. Tarjetas:</span>{' '}
                        <span>Media {m.prediction.expectedCards ?? 4.3} (Árbitro: {m.refereeCardsAvg ?? 4.2}/p)</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                      {sortedSignals.slice(0, 12).map((sig, sIdx) => {
                        const isPrimaryProb = filterObjective === 'PROBABILITY' && sig.modelProb >= 0.60;
                        const isAnomalous = sig.isAnomalousEdge || sig.edgePct > 10.0;
                        const isPrimaryValue = filterObjective === 'VALUE' && sig.edgePct >= 4.0 && !isAnomalous;
                        
                        return (
                          <div
                            key={`${sig.pick}_${sIdx}`}
                            className={`p-2 rounded-lg flex items-center justify-between text-xs ${
                              isAnomalous
                                ? 'bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/30'
                                : isPrimaryProb || isPrimaryValue
                                ? 'bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30'
                                : 'bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/60'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate flex items-center gap-1">
                                {isAnomalous && <span title="Edge anómalo superior a +10%">🚩</span>}
                                <span>{sig.selectionName}</span>
                              </div>
                              <div className="text-[10px] text-slate-500">{sig.marketName}</div>
                            </div>

                            <div className="flex items-center gap-2.5 font-mono text-right shrink-0">
                              <span className="text-slate-700 dark:text-slate-300 font-bold">@{sig.bestOdds.toFixed(2)}</span>
                              
                              {filterObjective === 'PROBABILITY' ? (
                                <span className={`font-bold ${sig.modelProb >= 0.60 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                  {(sig.modelProb * 100).toFixed(0)}%
                                </span>
                              ) : isAnomalous ? (
                                <span className="text-rose-600 dark:text-rose-400 font-bold text-[10px] px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/30 border border-rose-300 dark:border-rose-800">
                                  🚩 +{sig.edgePct.toFixed(1)}% (Descartado)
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
