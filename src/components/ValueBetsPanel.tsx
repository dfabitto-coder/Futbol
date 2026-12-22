/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle,
  Coins,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import { BankrollSettings, Match, ValueEdgeSignal } from '../types/football';

export type TrafficFilterType = 'ALL' | 'APOSTAR' | 'DOUBLE_SIGNAL' | 'DUDOSO' | 'NO_APOSTAR';

interface ValueBetsPanelProps {
  matches: Match[];
  selectedFilter: TrafficFilterType;
  onSelectFilter: (filter: TrafficFilterType) => void;
  bankroll: BankrollSettings;
  onTrackBet: (match: Match, signal: ValueEdgeSignal) => void;
  trackedBetIds: Set<string>;
}

export const ValueBetsPanel: React.FC<ValueBetsPanelProps> = ({
  matches,
  selectedFilter,
  onSelectFilter,
  bankroll,
  onTrackBet,
  trackedBetIds,
}) => {
  // Extract all best signals from active matches
  const items: Array<{ match: Match; signal: ValueEdgeSignal }> = [];
  matches.forEach((m) => {
    if (m.prediction.bestSignal) {
      items.push({ match: m, signal: m.prediction.bestSignal });
    }
  });

  // Calculate KPI tallies
  const countApostar = items.filter((i) => i.signal.trafficLight === 'APOSTAR').length;
  const countDoubleSignal = items.filter((i) => i.signal.isDoubleSignal).length;
  const countDudoso = items.filter((i) => i.signal.trafficLight === 'DUDOSO').length;
  const countNoApostar = items.filter((i) => i.signal.trafficLight === 'NO_APOSTAR').length;

  // Filter items according to selected KPI filter
  const filteredItems = items.filter((i) => {
    if (selectedFilter === 'APOSTAR') return i.signal.trafficLight === 'APOSTAR';
    if (selectedFilter === 'DOUBLE_SIGNAL') return i.signal.isDoubleSignal;
    if (selectedFilter === 'DUDOSO') return i.signal.trafficLight === 'DUDOSO';
    if (selectedFilter === 'NO_APOSTAR') return i.signal.trafficLight === 'NO_APOSTAR';
    return true;
  });

  // Calculate sum of suggested 1/4 Kelly stakes for current filtered view
  const totalKellyStake = filteredItems.reduce((acc, curr) => acc + curr.signal.recommendedStake, 0);

  return (
    <div className="space-y-4">
      {/* Top Interactive KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {/* 1. 🟢 APOSTAR */}
        <button
          onClick={() => onSelectFilter(selectedFilter === 'APOSTAR' ? 'ALL' : 'APOSTAR')}
          className={`flex flex-col text-left p-3 rounded-2xl border transition-all cursor-pointer relative overflow-hidden ${
            selectedFilter === 'APOSTAR'
              ? 'bg-emerald-950/70 border-emerald-500 shadow-lg shadow-emerald-500/20 ring-2 ring-emerald-500/50'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
              APOSTAR (≥ +4.2%)
            </span>
            <CheckCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-white">{countApostar}</span>
            <span className="text-[11px] text-slate-400 font-medium">partidos</span>
          </div>
          <div className="mt-1 text-[10px] text-emerald-300/80">Ventaja matemática positiva</div>
        </button>

        {/* 2. ⭐ DOBLE SEÑAL */}
        <button
          onClick={() => onSelectFilter(selectedFilter === 'DOUBLE_SIGNAL' ? 'ALL' : 'DOUBLE_SIGNAL')}
          className={`flex flex-col text-left p-3 rounded-2xl border transition-all cursor-pointer relative overflow-hidden ${
            selectedFilter === 'DOUBLE_SIGNAL'
              ? 'bg-amber-950/70 border-amber-500 shadow-lg shadow-amber-500/25 ring-2 ring-amber-500/50'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 fill-amber-400/30" />
              DOBLE SEÑAL
            </span>
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-amber-300">{countDoubleSignal}</span>
            <span className="text-[11px] text-slate-400 font-medium">picks dorados</span>
          </div>
          <div className="mt-1 text-[10px] text-amber-300/80 font-medium">Bate Pinnacle + Modelo</div>
        </button>

        {/* 3. 🟡 DUDOSO */}
        <button
          onClick={() => onSelectFilter(selectedFilter === 'DUDOSO' ? 'ALL' : 'DUDOSO')}
          className={`flex flex-col text-left p-3 rounded-2xl border transition-all cursor-pointer ${
            selectedFilter === 'DUDOSO'
              ? 'bg-amber-950/40 border-yellow-500 shadow-lg shadow-yellow-500/10 ring-2 ring-yellow-500/40'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-yellow-400 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-yellow-400"></span>
              DUDOSO (+2% a +4.2%)
            </span>
            <AlertTriangle className="w-4 h-4 text-yellow-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-white">{countDudoso}</span>
            <span className="text-[11px] text-slate-400 font-medium">partidos</span>
          </div>
          <div className="mt-1 text-[10px] text-yellow-300/80">Margen estrecho</div>
        </button>

        {/* 4. 🔴 NO APOSTAR */}
        <button
          onClick={() => onSelectFilter(selectedFilter === 'NO_APOSTAR' ? 'ALL' : 'NO_APOSTAR')}
          className={`flex flex-col text-left p-3 rounded-2xl border transition-all cursor-pointer ${
            selectedFilter === 'NO_APOSTAR'
              ? 'bg-rose-950/40 border-rose-500 shadow-lg shadow-rose-500/10 ring-2 ring-rose-500/40'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-400"></span>
              NO APOSTAR (&lt; +2%)
            </span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-white">{countNoApostar}</span>
            <span className="text-[11px] text-slate-400 font-medium">partidos</span>
          </div>
          <div className="mt-1 text-[10px] text-rose-300/80">Sin valor esperado</div>
        </button>

        {/* 5. 1/4 Kelly Total Sugerido */}
        <div className="col-span-2 sm:col-span-1 flex flex-col p-3 rounded-2xl border border-slate-800 bg-slate-900/90 shadow-inner">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-cyan-400 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5" />
              1/4 KELLY TOTAL
            </span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono">
              Cap 3%
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-white font-mono">
              {totalKellyStake.toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 font-medium">{bankroll.currency}</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-400">
            {filteredItems.length} apuestas filtradas
          </div>
        </div>
      </div>

      {/* Comparative Interactive Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 backdrop-blur-md overflow-hidden shadow-xl">
        <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white tracking-wide">
              Panel de Valor Cuantitativo & Benchmark Sharp
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
              {filteredItems.length} registros
            </span>
          </div>

          {selectedFilter !== 'ALL' && (
            <button
              onClick={() => onSelectFilter('ALL')}
              className="text-xs text-emerald-400 hover:text-emerald-300 underline font-medium cursor-pointer"
            >
              Restablecer todos los filtros
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider text-[10px] border-b border-slate-800 font-bold">
              <tr>
                <th className="py-2.5 px-3">Partido</th>
                <th className="py-2.5 px-3">Selección</th>
                <th className="py-2.5 px-3">Mejor Cuota</th>
                <th className="py-2.5 px-3">Cuota Justa Pinnacle</th>
                <th className="py-2.5 px-3 text-center">Prob. Modelo vs Implícita</th>
                <th className="py-2.5 px-3 text-center">Ventaja (Edge)</th>
                <th className="py-2.5 px-3 text-right">1/4 Kelly Sugerido</th>
                <th className="py-2.5 px-3 text-center">Semáforo</th>
                <th className="py-2.5 px-3 text-center">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 italic">
                    No hay partidos en esta categoría con el filtro seleccionado.
                  </td>
                </tr>
              ) : (
                filteredItems.map(({ match, signal }) => {
                  const isTracked = trackedBetIds.has(match.id);

                  return (
                    <tr
                      key={`${match.id}_${signal.pick}`}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        signal.isDoubleSignal ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      {/* Match & League */}
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-200">
                          {match.homeTeam.name} vs {match.awayTeam.name}
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1">
                          <span>{match.leagueFlag}</span>
                          <span>{match.leagueName}</span>
                          <span>•</span>
                          <span className={match.status === 'live' ? 'text-rose-400 font-bold' : ''}>
                            {match.statusDisplay}
                          </span>
                        </div>
                      </td>

                      {/* Pick / Selection */}
                      <td className="py-3 px-3">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          {signal.selectionName}
                          {signal.isDoubleSignal && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/40">
                              ⭐ DOBLE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Mercado: {signal.marketName} ({signal.pick})
                        </div>
                      </td>

                      {/* Best Odds */}
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-sm text-emerald-400">
                          {signal.bestOdds.toFixed(2)}
                        </div>
                        <div className="text-[10px] text-slate-400">{signal.bookmaker}</div>
                      </td>

                      {/* Pinnacle Fair Devigged Odds */}
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-slate-200 flex items-center gap-1">
                          {signal.pinnacleFairOdds ? signal.pinnacleFairOdds.toFixed(2) : '-'}
                          {signal.beatsPinnacle && (
                            <span
                              className="text-[10px] px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-bold"
                              title="La cuota de la casa supera la cuota justa de Pinnacle"
                            >
                              ⚡ Bate
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Margen:{' '}
                          {match.marketAnalysis.pinnacleMarginPct !== undefined
                            ? `${match.marketAnalysis.pinnacleMarginPct.toFixed(1)}%`
                            : 'N/D'}
                        </div>
                      </td>

                      {/* Model Prob vs Implied Prob */}
                      <td className="py-3 px-3 text-center">
                        <div className="font-mono font-semibold text-slate-200">
                          {(signal.modelProb * 100).toFixed(1)}% vs {(signal.impliedProb * 100).toFixed(1)}%
                        </div>
                        <div className="w-24 mx-auto bg-slate-800 h-1.5 rounded-full overflow-hidden mt-1 flex">
                          <div
                            className="bg-emerald-400 h-full rounded-full"
                            style={{ width: `${Math.min(100, signal.modelProb * 100)}%` }}
                          />
                        </div>
                      </td>

                      {/* Value Edge % */}
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md font-mono font-bold text-xs ${
                            signal.edgePct >= 4.2
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : signal.edgePct >= 2.0
                              ? 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/40'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          {signal.edgePct >= 0 ? '+' : ''}
                          {signal.edgePct.toFixed(1)}%
                        </span>
                      </td>

                      {/* 1/4 Kelly Stake */}
                      <td className="py-3 px-3 text-right">
                        <div className="font-mono font-bold text-sm text-slate-100">
                          {signal.recommendedStake > 0 ? signal.recommendedStake.toFixed(1) : '0.0'}{' '}
                          <span className="text-[10px] text-slate-400">{bankroll.currency}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {(signal.kellyFraction * 100).toFixed(1)}% banca
                        </div>
                      </td>

                      {/* Semáforo */}
                      <td className="py-3 px-3 text-center">
                        {signal.trafficLight === 'APOSTAR' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                            🟢 APOSTAR
                          </span>
                        )}
                        {signal.trafficLight === 'DUDOSO' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-500/20 text-yellow-400 border border-yellow-500/40">
                            🟡 DUDOSO
                          </span>
                        )}
                        {signal.trafficLight === 'NO_APOSTAR' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40">
                            🔴 NO APOSTAR
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => onTrackBet(match, signal)}
                          disabled={isTracked}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1 mx-auto ${
                            isTracked
                              ? 'bg-slate-800 text-emerald-400 cursor-default border border-emerald-500/30'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm shadow-emerald-500/20 active:scale-95 cursor-pointer'
                          }`}
                        >
                          {isTracked ? (
                            <>
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>En Cola</span>
                            </>
                          ) : (
                            <>
                              <span>Seguir</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
