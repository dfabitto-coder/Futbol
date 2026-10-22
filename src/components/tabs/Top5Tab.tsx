/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Sparkles,
  Target,
} from 'lucide-react';
import { BankrollSettings, FilterObjective, Match, SearchProfile, ValueEdgeSignal } from '../../types/football';
import { useCurrency } from '../../context/CurrencyContext';
import {
  getDynamicTrafficLight,
  getFilteredMatchSignals,
  useFilterContext,
} from '../../context/FilterContext';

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
  activeProfile: propProfile,
  isLoading,
  onOpenMonteCarlo,
  onUpdateProfileObjective,
}) => {
  const { formatCurrency } = useCurrency();
  const filterCtx = useFilterContext();
  const activeProfile = filterCtx?.activeProfile || propProfile;
  const globalMinEdge = filterCtx?.minEdge ?? activeProfile.minEdge ?? 2.5;

  const [selectedMarketCategory, setSelectedMarketCategory] = useState<string>('all');
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const currentObjective: FilterObjective = activeProfile.filterObjective || 'VALUE';
  const topCount = activeProfile.top5Count || 5;

  const handleToggleObjective = (obj: FilterObjective) => {
    if (onUpdateProfileObjective) {
      onUpdateProfileObjective(obj);
    }
  };

  // 3 Independent Statistical Modules:
  // - GOLES (1X2, O/U, BTTS, AH): Dixon-Coles & Matriz de Poisson
  // - CÓRNERS (O/U 8.5, 9.5, 10.5): Distribución de Poisson (promedios últ. 10 partidos ESPN)
  // - TARJETAS (O/U 3.5, 4.5): Binomial Negativa (Árbitro asignado + faltas de equipos)
  const isCoreMarket = (pick: string): boolean => {
    return (
      ['1', 'X', '2', '1X', 'X2', '12', 'DNB_1', 'DNB_2', 'CleanSheet_Home', 'CleanSheet_Away', 'BTTS_Over2.5'].includes(pick) ||
      ['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(pick) ||
      ['BTTS_Yes', 'BTTS_No'].includes(pick) ||
      ['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(pick) ||
      pick.startsWith('Corners_') ||
      pick.startsWith('Cards_')
    );
  };

  const minProbThreshold = (activeProfile.minProbability || (currentObjective === 'PROBABILITY' ? 60 : 40)) / 100;

  // Punto 2 & 3: Lista plana con TODOS los picks válidos y deduplicados de TODOS los partidos
  const allCandidates: Array<{ match: Match; signal: ValueEdgeSignal }> = [];

  matches.forEach((m) => {
    if (m.status === 'finished') return;
    if (
      Array.isArray(activeProfile.selectedLeagues) &&
      activeProfile.selectedLeagues.length > 0 &&
      !activeProfile.selectedLeagues.includes(m.leagueId)
    ) {
      return;
    }

    // getFilteredMatchSignals ya aplica los filtros globales y deduplica X2 vs AH +0.5 (conservando mejor cuota)
    const matchValidDeduplicatedSignals = getFilteredMatchSignals(m, activeProfile);

    matchValidDeduplicatedSignals.forEach((sig) => {
      if (!isCoreMarket(sig.pick)) return;

      if (selectedMarketCategory !== 'all') {
        if (selectedMarketCategory === '1X2' && !['1', 'X', '2', '1X', 'X2', '12'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'OU25' && !['Over2.5', 'Under2.5', 'Over1.5', 'Under1.5', 'Over3.5', 'Under3.5'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'BTTS' && !['BTTS_Yes', 'BTTS_No'].includes(sig.pick)) return;
        if (selectedMarketCategory === 'CORNERS' && !sig.pick.startsWith('Corners_')) return;
        if (selectedMarketCategory === 'CARDS' && !sig.pick.startsWith('Cards_')) return;
        if (selectedMarketCategory === 'AH' && !['AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(sig.pick)) return;
      }

      allCandidates.push({ match: m, signal: sig });
    });
  });

  // Punto 2: Ordenar ESTRICTAMENTE de mayor a menor Edge real (o mayor a menor Probabilidad en modo PROBABILITY)
  allCandidates.sort((a, b) => {
    if (currentObjective === 'PROBABILITY') {
      if (b.signal.modelProb !== a.signal.modelProb) {
        return b.signal.modelProb - a.signal.modelProb;
      }
      return b.signal.edgePct - a.signal.edgePct;
    } else {
      if (b.signal.edgePct !== a.signal.edgePct) {
        return b.signal.edgePct - a.signal.edgePct;
      }
      return b.signal.bestOdds - a.signal.bestOdds;
    }
  });

  const topPicks = allCandidates.slice(0, topCount);

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Top Header Bar (Matches VariablesAndFiltersTab & SettingsTab design) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <Award className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <span>
            {currentObjective === 'PROBABILITY'
              ? 'Selección por Mayor Probabilidad'
              : 'Selección de Puro Valor (EV+)'}
          </span>
        </h2>

        <div className="flex items-center gap-2">
          {onOpenMonteCarlo && (
            <button
              type="button"
              onClick={onOpenMonteCarlo}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              <span>Simulador Monte Carlo</span>
            </button>
          )}
        </div>
      </div>

      {/* Control & Market Filter Card (Same style as VariablesAndFiltersTab) */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Módulos Estadísticos y Criterio Activo
            </span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 w-fit">
            {currentObjective === 'PROBABILITY'
              ? `Objetivo: Mayor Probabilidad (≥${(minProbThreshold * 100).toFixed(0)}%)`
              : `Objetivo: Puro Valor (+${activeProfile.minEdge}% a +10.0% máx)`}
          </span>
        </div>

        {/* Objective Switcher Cards (Compact 2-column selector matching VariablesAndFiltersTab) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleToggleObjective('VALUE')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
              currentObjective === 'VALUE'
                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 ring-1 ring-emerald-500/25'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div>
              <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>💎</span>
                <span>Puro Valor de Mercado (EV+)</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Ventaja matemática frente a cuota justa (Cap +10.0%)
              </div>
            </div>
            {currentObjective === 'VALUE' && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white flex items-center gap-1 shrink-0">
                <Check className="w-3 h-3" /> Activo
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleToggleObjective('PROBABILITY')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
              currentObjective === 'PROBABILITY'
                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 ring-1 ring-emerald-500/25'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div>
              <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>🎯</span>
                <span>Mayor Probabilidad de Acierto</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Prioriza pronósticos con mayor porcentaje de éxito
              </div>
            </div>
            {currentObjective === 'PROBABILITY' && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white flex items-center gap-1 shrink-0">
                <Check className="w-3 h-3" /> Activo
              </span>
            )}
          </button>
        </div>

        {/* Market Category Filter Buttons */}
        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'Todos los Mercados' },
            { id: '1X2', label: '1X2 (Dixon-Coles)' },
            { id: 'OU25', label: 'Goles O/U (Dixon-Coles)' },
            { id: 'BTTS', label: 'Ambos Marcan' },
            { id: 'CORNERS', label: 'Córners (Poisson 10P)' },
            { id: 'CARDS', label: 'Tarjetas (Binomial Neg.)' },
            { id: 'AH', label: 'Hándicap Asiático' },
          ].map((cat) => {
            const isSelected = selectedMarketCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedMarketCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold'
                    : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {currentObjective === 'VALUE' && (
          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-600 dark:text-amber-400">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Alerta: El modelo no tiene en cuenta lesiones ni alineaciones.</span>
            </span>
            <span className="font-mono text-[10px]">
              🛡️ Cap de seguridad: Ignorando edges &gt; +10.0%
            </span>
          </div>
        )}
      </div>

      {/* Grid of Picks (Styled identically to VariablesAndFiltersTab & SettingsTab cards) */}
      {isLoading ? (
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-center text-slate-500 dark:text-slate-400 text-xs font-mono">
          Calculando modelos Dixon-Coles (Goles), Poisson (Córners 10P) y Binomial Negativa (Tarjetas)...
        </div>
      ) : topPicks.length === 0 ? (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-center text-slate-500 dark:text-slate-400 text-xs">
          No hay pronósticos disponibles en esta categoría dentro del límite de seguridad (+10% max edge).
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {topPicks.map((item, idx) => {
            const { match, signal: sig } = item;
            const kickoff = new Date(match.date);
            const timeStr = kickoff.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateStr = kickoff.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
            const isExpanded = expandedIndex === idx;

            const tl = filterCtx
              ? filterCtx.getSignalTrafficLight(sig)
              : getDynamicTrafficLight(sig.edgePct, sig.modelProb, globalMinEdge, sig.isAnomalousEdge);

            const trafficBadgeClass =
              tl.status === 'APOSTAR'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : tl.status === 'DUDOSO'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';

            const engineLabel =
              sig.modelEngine === 'POISSON_CORNERS_10G'
                ? '🚩 Poisson Córners (Últ. 10 ESPN)'
                : sig.modelEngine === 'NEG_BINOMIAL_CARDS_REF'
                ? '🟨 Binomial Negativa (Árbitro + Faltas)'
                : '⚽ Dixon-Coles & Matriz de Poisson';

            return (
              <div
                key={`${match.id}_${sig.pick}_${idx}`}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-xs flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Card Top Bar with Traffic Light Button in Top-Left Corner */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 flex items-center gap-1 ${trafficBadgeClass}`}
                      >
                        <span>{tl.dotEmoji}</span>
                        <span>{tl.label}</span>
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px] truncate">
                        {match.leagueFlag} {match.leagueName}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>{dateStr} {timeStr}</span>
                    </span>
                  </div>

                  {/* Teams Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={match.homeTeam.logo}
                        alt=""
                        className="w-5 h-5 object-contain shrink-0"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                        {match.homeTeam.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">VS</span>
                    <div className="flex items-center gap-2 justify-end min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                        {match.awayTeam.name}
                      </span>
                      <img
                        src={match.awayTeam.logo}
                        alt=""
                        className="w-5 h-5 object-contain shrink-0"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    </div>
                  </div>

                  {/* Inner Pick Box */}
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    {/* Full-width Market & Selection Name (Never truncated) */}
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold break-words">
                        {engineLabel} • {sig.marketName}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white break-words whitespace-normal leading-snug mt-0.5">
                        {sig.selectionName}
                      </div>
                    </div>

                    {/* Metrics Row: Odds + Fair Odds, Edge/Prob, Stake */}
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-3 font-mono">
                      <div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">Cuota Casa / Cuota Justa</div>
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-baseline gap-1.5">
                          <span>@{sig.bestOdds.toFixed(2)}</span>
                          <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                            (Cuota Justa: @{tl.fairOdds})
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 ml-auto text-right">
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {currentObjective === 'PROBABILITY' ? 'Prob.' : 'Edge'}
                          </div>
                          <div
                            className={`text-xs sm:text-sm font-bold ${
                              tl.status === 'APOSTAR'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : tl.status === 'DUDOSO'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {currentObjective === 'PROBABILITY'
                              ? `${(sig.modelProb * 100).toFixed(0)}%`
                              : `${sig.edgePct >= 0 ? '+' : ''}${sig.edgePct.toFixed(1)}%`}
                          </div>
                        </div>

                        <div className="border-l border-slate-200 dark:border-slate-800 pl-3">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">Stake</div>
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                            {tl.status === 'NO_APOSTAR' || sig.recommendedStake <= 0
                              ? '0.0 u (Sin monto)'
                              : formatCurrency(sig.recommendedStake)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Footer of the Pick: Sharp Ref */}
                    <div className="pt-1.5 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      <span>
                        Sharp Ref: <strong className="text-slate-700 dark:text-slate-300">{sig.bookmaker} @ {sig.bestOdds.toFixed(2)}</strong>
                      </span>
                      <span>
                        Cuota Justa: @{tl.fairOdds}
                      </span>
                    </div>

                    {/* International Reference vs Local Bookmaker Margin Warning */}
                    <div className="px-2.5 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/20 text-[10px] text-rose-700 dark:text-rose-300 leading-snug font-medium">
                      ⚠️ Cuota de referencia internacional. Verificar cuota local (ej. Betplay). Si la cuota local es menor a @{tl.fairOdds}, el valor desaparece.
                    </div>
                  </div>

                  {/* Statistical Projection Context */}
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono leading-snug">
                    {sig.secondaryProjectionText ? (
                      <span>{sig.secondaryProjectionText}</span>
                    ) : (
                      <span>
                        Dixon-Coles xG: <strong className="text-slate-800 dark:text-slate-200">{sig.xGExpectedHome?.toFixed(2) || match.prediction.expectedHomeGoals.toFixed(2)}</strong> vs{' '}
                        <strong className="text-slate-800 dark:text-slate-200">{sig.xGExpectedAway?.toFixed(2) || match.prediction.expectedAwayGoals.toFixed(2)}</strong> • {sig.fatigueImpactText || 'Descanso óptimo'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Footer (Matches VariablesAndFiltersTab footer divider) */}
                <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 font-mono">
                      Prob. Modelo: {(sig.modelProb * 100).toFixed(1)}% vs Implícita: {(sig.impliedProb * 100).toFixed(1)}%
                    </span>

                    <button
                      type="button"
                      onClick={() => setExpandedIndex(isExpanded ? null : idx)}
                      className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                    >
                      <span>{isExpanded ? 'Ocultar' : 'Detalles'}</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1.5 font-mono">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Sharp Ref:</span>
                        <span className="font-bold text-slate-900 dark:text-white">{sig.bookmaker} @ {sig.bestOdds.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Fracción Kelly (1/4):</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {tl.status === 'NO_APOSTAR' || sig.recommendedStake <= 0
                            ? '0.0 u (Sin monto)'
                            : `${(sig.kellyFraction * 100).toFixed(2)}% (${formatCurrency(sig.recommendedStake)})`}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Marcador más probable (DC):</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {match.prediction.primaryScore.home}-{match.prediction.primaryScore.away} ({(match.prediction.primaryScore.prob * 100).toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
