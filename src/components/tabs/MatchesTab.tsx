/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Search,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import { FilterObjective, LeagueId, Match, SearchProfile, ValueEdgeSignal } from '../../types/football';
import { LEAGUES_DATA } from '../LeagueFilter';
import { useCurrency } from '../../context/CurrencyContext';
import {
  deduplicateCorrelatedSignals,
  doesSignalPassGlobalFilters,
  getDynamicTrafficLight,
  getFilteredMatchSignals,
  isAsymmetricDrawPick,
  isMarketEnabledInProfile,
  useFilterContext,
} from '../../context/FilterContext';

/**
 * Determines whether a match is currently live in play based on official ESPN status & clock tokens.
 * Includes a real-world time check to prevent ESPN API lag from showing "ghost" live matches.
 */
export function isMatchCurrentlyLive(m: Match): boolean {
  // 1. Verificación por estado explícito
  if (
    m.status === 'scheduled' ||
    m.status === 'finished' ||
    m.status === 'postponed' ||
    m.status === 'cancelled'
  ) {
    return false;
  }

  // 2. Verificación por tiempo real (Evita el bug de ESPN de partidos "zombis")
  if (m.date) {
    const now = new Date().getTime();
    const matchTime = new Date(m.date).getTime();
    const diffHours = (now - matchTime) / (1000 * 60 * 60);

    // Si el partido empezó hace más de 2.5 horas, ya terminó (incluso con tiempo extra).
    if (diffHours > 2.5) return false;
    
    // Si el partido empieza en el futuro (más de 10 minutos), no está en vivo.
    if (diffHours < -0.16) return false;
  }

  // 3. Si ESPN dice explícitamente que está en vivo, y estamos en el rango de tiempo, es verdad.
  if (m.status === 'live') return true;

  const disp = (m.statusDisplay || '').toUpperCase().trim();
  const clk = (m.clock || '').toUpperCase().trim();
  
  if (disp === 'SCHEDULED' || disp === 'PROGRAMADO' || clk === "0'" || disp === "0'") {
    return false;
  }

  const liveTokens = [
    'IN',
    'LIVE',
    '1H',
    '2H',
    'HT',
    'ET',
    'PEN',
    'EN JUEGO',
    'EN VIVO',
    'ENTRETIEMPO',
    'FIRST HALF',
    'SECOND HALF',
  ];
  
  if (liveTokens.includes(disp) || liveTokens.includes(clk)) return true;
  if (/^[1-9]\d*(\+\d+)?'$/.test(disp) || /^[1-9]\d*(\+\d+)?'$/.test(clk)) return true;

  return false;
}

/**
 * Determines if a match is scheduled for TODAY (based on Bogota timezone).
 */
export function isMatchToday(matchDateStr?: string): boolean {
  if (!matchDateStr) return false;
  try {
    const matchDate = new Date(matchDateStr);
    const now = new Date();
    
    const matchDay = matchDate.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    const today = now.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    
    return matchDay === today;
  } catch {
    return false;
  }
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
  activeProfile: propProfile,
  onUpdateProfileObjective,
}) => {
  const { formatCurrency } = useCurrency();
  const filterCtx = useFilterContext();
  const activeProfile = filterCtx?.activeProfile || propProfile;
  const globalMinEdge = filterCtx?.minEdge ?? activeProfile?.minEdge ?? 2.5;

  // Añadimos 'TODAY' a los tipos de filtro
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TODAY' | 'LIVE' | 'SCHEDULED' | 'FINISHED'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);

  const filterObjective: FilterObjective = activeProfile?.filterObjective || 'VALUE';

  const handleToggleObjective = (objective: FilterObjective) => {
    if (onUpdateProfileObjective) {
      onUpdateProfileObjective(objective);
    }
  };

  const isCompatibleMultiEngineMarket = (pick: string): boolean => {
    return (
      ['1', 'X', '2', '1X', 'X2', '12', 'DNB_1', 'DNB_2', 'CleanSheet_Home', 'CleanSheet_Away', 'BTTS_Over2.5'].includes(pick) ||
      ['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(pick) ||
      ['BTTS_Yes', 'BTTS_No'].includes(pick) ||
      ['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(pick) ||
      pick.startsWith('Corners_') ||
      pick.startsWith('Cards_')
    );
  };

  const getMatchHighestProbSignal = (m: Match): ValueEdgeSignal | undefined => {
    const signals = deduplicateCorrelatedSignals(
      (m.prediction.allSignals || []).filter(
        (s) => isCompatibleMultiEngineMarket(s.pick) && doesSignalPassGlobalFilters(s, m, activeProfile)
      )
    );
    if (signals.length === 0) return undefined;
    return [...signals].sort((a, b) => {
      if (b.modelProb !== a.modelProb) return b.modelProb - a.modelProb;
      return b.edgePct - a.edgePct;
    })[0];
  };

  const getMatchBestValueSignal = (m: Match): ValueEdgeSignal | undefined => {
    const signals = deduplicateCorrelatedSignals(
      (m.prediction.allSignals || []).filter(
        (s) => isCompatibleMultiEngineMarket(s.pick) && doesSignalPassGlobalFilters(s, m, activeProfile)
      )
    );
    if (signals.length === 0) return undefined;
    return [...signals].sort((a, b) => {
      if (b.edgePct !== a.edgePct) return b.edgePct - a.edgePct;
      return b.bestOdds - a.bestOdds;
    })[0];
  };

  const leagueAndSearchFiltered = matches.filter((m) => {
    if (selectedLeague !== 'all' && m.leagueId !== selectedLeague) return false;
    if (
      selectedLeague === 'all' &&
      activeProfile?.selectedLeagues &&
      activeProfile.selectedLeagues.length > 0 &&
      !activeProfile.selectedLeagues.includes(m.leagueId)
    ) {
      return false;
    }

    const hasQualifyingSignal = (m.prediction.allSignals || []).some(
      (s) => isCompatibleMultiEngineMarket(s.pick) && doesSignalPassGlobalFilters(s, m, activeProfile)
    );
    if (!hasQualifyingSignal) return false;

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

  const countAll = leagueAndSearchFiltered.length;
  const countToday = leagueAndSearchFiltered.filter((m) => isMatchToday(m.date)).length;
  const countLive = leagueAndSearchFiltered.filter((m) => isMatchCurrentlyLive(m)).length;
  const countScheduled = leagueAndSearchFiltered.filter(
    (m) => !isMatchCurrentlyLive(m) && m.status !== 'finished'
  ).length;
  const countFinished = leagueAndSearchFiltered.filter((m) => m.status === 'finished').length;

  const filtered = leagueAndSearchFiltered.filter((m) => {
    const liveNow = isMatchCurrentlyLive(m);
    const isFinished = m.status === 'finished';
    const isUpcoming = !liveNow && !isFinished;

    if (statusFilter === 'TODAY') return isMatchToday(m.date);
    if (statusFilter === 'LIVE') return liveNow;
    if (statusFilter === 'SCHEDULED') return isUpcoming;
    if (statusFilter === 'FINISHED') return isFinished;
    return true;
  });

  filtered.sort((a, b) => {
    const aLive = isMatchCurrentlyLive(a);
    const bLive = isMatchCurrentlyLive(b);
    const aRank = aLive ? 0 : a.status !== 'finished' ? 1 : 2;
    const bRank = bLive ? 0 : b.status !== 'finished' ? 1 : 2;

    if (statusFilter === 'ALL' && aRank !== bRank) {
      return aRank - bRank;
    }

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

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <Calendar className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <span>Partidos y Mercados Oficiales</span>
        </h2>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar equipo o competición..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      </div>

      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Estado de Jornada y Criterio de Ordenación
            </span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 w-fit">
            Mostrando: {filtered.length} de {countAll} partidos ({countToday} hoy • {countLive} en vivo • {countScheduled} próximos)
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: `Todos (${countAll})` },
              { id: 'TODAY', label: `📅 Hoy (${countToday})` },
              { id: 'LIVE', label: `En Directo (${countLive})` },
              { id: 'SCHEDULED', label: `Próximos (${countScheduled})` },
              { id: 'FINISHED', label: `Finalizados (${countFinished})` },
            ].map((st) => {
              const isSelected = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                  <span>{st.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: 'VALUE' as FilterObjective, label: '💎 Puro Valor (EV+)' },
              { id: 'PROBABILITY' as FilterObjective, label: '🎯 Mayor Probabilidad' },
            ].map((obj) => {
              const isSelected = filterObjective === obj.id;
              return (
                <button
                  key={obj.id}
                  type="button"
                  onClick={() => handleToggleObjective(obj.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-slate-800 text-white font-semibold shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                  }`}
                >
                  <span>{obj.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              <span>Competición Activa</span>
            </span>
            {selectedLeague !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectLeague('all')}
                className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Ver todas las ligas
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {LEAGUES_DATA.map((lg) => {
              const isSelected = selectedLeague === lg.id;
              return (
                <button
                  key={lg.id}
                  type="button"
                  onClick={() => onSelectLeague(lg.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-slate-800 text-white font-semibold shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                  }`}
                >
                  <span>{lg.flag}</span>
                  <span>{lg.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filterObjective === 'VALUE' && (
          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-600 dark:text-amber-400">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Alerta: El modelo no tiene en cuenta lesiones ni alineaciones.</span>
            </span>
            <span className="font-mono text-[10px]">
              🛡️ Límite de seguridad activo: Cap máximo +10.0% Edge
            </span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-center text-slate-500 dark:text-slate-400 text-xs font-mono">
          Sincronizando calendario oficial de ESPN (En Directo, Próximos y Finalizados)...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-center space-y-2 shadow-xs">
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            {statusFilter === 'TODAY'
              ? 'No hay partidos programados para hoy en esta liga específica.'
              : statusFilter === 'LIVE'
              ? 'No hay partidos en directo en este instante para el filtro seleccionado.'
              : statusFilter === 'SCHEDULED'
              ? 'No hay próximos partidos programados en esta liga específica.'
              : statusFilter === 'FINISHED'
              ? 'No hay partidos finalizados registrados en esta liga hoy.'
              : 'No se encontraron partidos con los filtros actuales.'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Prueba cambiar al estado «Todos ({countAll})» o seleccionar «Todas las Ligas».
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            {statusFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-xs font-semibold cursor-pointer"
              >
                Ver Todos ({countAll})
              </button>
            )}
            {selectedLeague !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectLeague('all')}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Seleccionar Todas las Ligas
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const isExpanded = expandedMatchId === m.id;
            const isLive = isMatchCurrentlyLive(m);
            const isFinished = m.status === 'finished';
            const kickoff = new Date(m.date);
            const timeStr = kickoff.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateStr = kickoff.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

            const sortedSignals = getFilteredMatchSignals(m, activeProfile).filter((s) =>
              isCompatibleMultiEngineMarket(s.pick)
            );

            const expandedMarketSignals = deduplicateCorrelatedSignals(
              (m.prediction.allSignals || []).filter((s) => {
                if (!isCompatibleMultiEngineMarket(s.pick)) return false;
                if (isAsymmetricDrawPick(s.pick, m.prediction.homeProb, m.prediction.awayProb, s.selectionName)) {
                  return false;
                }
                if (s.isAnomalousEdge || s.edgePct > 10.0) return false;
                if (activeProfile && !isMarketEnabledInProfile(s.pick, activeProfile.selectedMarkets)) {
                  return false;
                }
                if (activeProfile) {
                  const minO = activeProfile.minOdds ?? 1.20;
                  const maxO = activeProfile.maxOdds ?? 5.50;
                  if (s.bestOdds < minO - 1e-6 || s.bestOdds > maxO + 1e-6) return false;
                }
                return true;
              })
            ).sort((a, b) => {
              if (filterObjective === 'PROBABILITY') {
                if (b.modelProb !== a.modelProb) return b.modelProb - a.modelProb;
                return b.edgePct - a.edgePct;
              }
              if (b.edgePct !== a.edgePct) return b.edgePct - a.edgePct;
              return b.bestOdds - a.bestOdds;
            });

            const topSignal = sortedSignals[0];
            const topTl = topSignal
              ? filterCtx
                ? filterCtx.getSignalTrafficLight(topSignal)
                : getDynamicTrafficLight(
                    topSignal.edgePct,
                    topSignal.modelProb,
                    globalMinEdge,
                    topSignal.isAnomalousEdge
                  )
              : null;

            const topBadgeClass = topTl
              ? topTl.status === 'APOSTAR'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : topTl.status === 'DUDOSO'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
              : '';

            return (
              <div
                key={m.id}
                className={`p-3.5 rounded-xl border bg-white dark:bg-slate-900/60 space-y-2.5 shadow-xs transition ${
                  isLive
                    ? 'border-emerald-400 dark:border-emerald-500/50 ring-1 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                      {m.leagueFlag} {m.leagueName}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                      {m.roundName}
                    </span>
                  </div>

                  <div className="font-mono text-[11px] flex items-center gap-1.5">
                    {isLive ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                        <span>EN DIRECTO • {m.clock || m.statusDisplay}</span>
                      </span>
                    ) : isFinished ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        FINALIZADO • {dateStr}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>PRÓXIMO • {dateStr} {timeStr}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <img
                      src={m.homeTeam.logo}
                      alt=""
                      className="w-5 h-5 object-contain shrink-0"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                    <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                      {m.homeTeam.name}
                    </span>
                  </div>

                  <div className="font-mono px-2.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center shrink-0">
                    {isLive || isFinished ? (
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                        {m.homeScore ?? 0} - {m.awayScore ?? 0}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">VS</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 justify-end min-w-0 flex-1 text-right">
                    <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                      {m.awayTeam.name}
                    </span>
                    <img
                      src={m.awayTeam.logo}
                      alt=""
                      className="w-5 h-5 object-contain shrink-0"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {topSignal && topTl ? (
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 flex items-center gap-1 ${topBadgeClass}`}
                        >
                          <span>{topTl.dotEmoji}</span>
                          <span>{topTl.label}</span>
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {filterObjective === 'PROBABILITY' ? '🎯 Mayor Prob:' : '💎 Mejor Valor:'}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white break-words whitespace-normal leading-snug">
                          {topSignal.selectionName}
                        </span>
                        <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                          @{topSignal.bestOdds.toFixed(2)}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          (Cuota Justa: @{topTl.fairOdds})
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            topTl.status === 'APOSTAR'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : topTl.status === 'DUDOSO'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {filterObjective === 'PROBABILITY'
                            ? `${(topSignal.modelProb * 100).toFixed(0)}% prob`
                            : `${topSignal.edgePct >= 0 ? '+' : ''}${topSignal.edgePct.toFixed(1)}% edge`}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          • Stake:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {topTl.status === 'NO_APOSTAR' || topSignal.recommendedStake <= 0
                              ? '0.0 u (Sin monto)'
                              : formatCurrency(topSignal.recommendedStake)}
                          </strong>
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        Sharp Ref: <strong className="text-slate-700 dark:text-slate-300">{topSignal.bookmaker} @ {topSignal.bestOdds.toFixed(2)}</strong>
                      </div>
                      <div className="text-[10px] text-rose-600 dark:text-rose-400 leading-tight font-medium">
                        ⚠️ Cuota de referencia internacional. Verificar cuota local (ej. Betplay). Si la cuota local es menor a <strong className="font-mono">@{topTl.fairOdds}</strong>, el valor desaparece.
                      </div>
                    </div>
                  ) : !m.marketAnalysis?.oddsAvailable ? (
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700">
                          sin cuota
                        </span>
                        <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          Prob. modelo: <strong>1</strong> {(m.prediction.homeProb * 100).toFixed(0)}% •{' '}
                          <strong>X</strong> {(m.prediction.drawProb * 100).toFixed(0)}% •{' '}
                          <strong>2</strong> {(m.prediction.awayProb * 100).toFixed(0)}% •{' '}
                          <strong>O/U 2.5</strong> {(m.prediction.over25Prob * 100).toFixed(0)}% / {(m.prediction.under25Prob * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Sin pronóstico dentro del rango de seguridad
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedMatchId(isExpanded ? null : m.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-[11px] font-medium flex items-center gap-1 transition cursor-pointer shrink-0"
                  >
                    <span>
                      {isExpanded
                        ? 'Ocultar mercados'
                        : `Ver mercados (${expandedMarketSignals.length})`}
                    </span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {isExpanded && (
                  <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2.5 animate-in fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
                          ⚽ Goles (Dixon-Coles)
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                          λ={m.prediction.expectedHomeGoals.toFixed(2)} vs μ={m.prediction.expectedAwayGoals.toFixed(2)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
                          🚩 Córners (Poisson 10P)
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                          {m.prediction.expectedCorners !== undefined
                            ? `Media λ=${m.prediction.expectedCorners} (${m.homeTeam.cornersForAvg ?? 'N/D'} + ${m.awayTeam.cornersForAvg ?? 'N/D'})`
                            : 'Sin datos suficientes'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
                          🟨 Tarjetas (Binomial Neg.)
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                          {m.prediction.expectedCards !== undefined
                            ? `Media μ=${m.prediction.expectedCards} (Árbitro: ${m.refereeCardsAvg ?? 'N/D'}/p)`
                            : 'Sin datos suficientes'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {expandedMarketSignals.slice(0, 14).map((sig, sIdx) => {
                        const sigTl = filterCtx
                          ? filterCtx.getSignalTrafficLight(sig)
                          : getDynamicTrafficLight(
                              sig.edgePct,
                              sig.modelProb,
                              globalMinEdge,
                              sig.isAnomalousEdge
                            );

                        const sigBadgeClass =
                          sigTl.status === 'APOSTAR'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : sigTl.status === 'DUDOSO'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';

                        return (
                          <div
                            key={`${sig.pick}_${sIdx}`}
                            className={`p-2.5 rounded-lg border space-y-1.5 text-xs ${
                              sigTl.status === 'APOSTAR'
                                ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30'
                                : sigTl.status === 'DUDOSO'
                                ? 'bg-amber-50/60 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 flex items-center gap-1 ${sigBadgeClass}`}
                              >
                                <span>{sigTl.dotEmoji}</span>
                                <span>{sigTl.label}</span>
                              </span>

                              <div className="flex items-center gap-2 font-mono text-right shrink-0">
                                <span className="text-slate-900 dark:text-white font-bold">
                                  @{sig.bestOdds.toFixed(2)}
                                </span>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                  Cuota Justa: @{sigTl.fairOdds}
                                </span>
                              </div>
                            </div>

                            <div className="w-full">
                              <div className="font-bold text-slate-900 dark:text-white break-words whitespace-normal leading-snug">
                                {sig.selectionName}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                {sig.marketName} • Prob: {(sig.modelProb * 100).toFixed(0)}%
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 font-mono pt-0.5">
                              <div
                                className={`font-bold ${
                                  sigTl.status === 'APOSTAR'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : sigTl.status === 'DUDOSO'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                Edge: {sig.edgePct >= 0 ? `+${sig.edgePct.toFixed(1)}%` : `${sig.edgePct.toFixed(1)}%`}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                Stake:{' '}
                                <strong className="text-slate-800 dark:text-slate-200">
                                  {sigTl.status === 'NO_APOSTAR' || sig.recommendedStake <= 0
                                    ? '0.0 u (Sin monto)'
                                    : formatCurrency(sig.recommendedStake)}
                                </strong>
                              </div>
                            </div>

                            <div className="px-2 py-1 rounded bg-rose-500/10 border border-rose-500/20 text-[10px] text-rose-600 dark:text-rose-400 leading-tight font-medium">
                              ⚠️ Cuota de referencia internacional. Verificar cuota local (ej. Betplay). Si la cuota local es menor a <strong className="font-mono">@{sigTl.fairOdds}</strong>, el valor desaparece.
                            </div>

                            <div className="pt-1 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              <span>
                                Sharp Ref: <strong className="text-slate-700 dark:text-slate-300">{sig.bookmaker} @ {sig.bestOdds.toFixed(2)}</strong>
                              </span>
                              <span>
                                Cuota Justa: @{sigTl.fairOdds}
                              </span>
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
