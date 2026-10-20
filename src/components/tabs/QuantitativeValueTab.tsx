/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  Filter,
  Info,
  Layers,
  Scale,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  BankrollSettings,
  LeagueId,
  Match,
  SearchProfile,
  ValueEdgeSignal,
} from '../../types/football';

interface QuantitativeValueTabProps {
  matches: Match[];
  bankroll: BankrollSettings;
  activeProfile: SearchProfile;
  selectedLeague: LeagueId | 'all';
  onSelectLeague: (league: LeagueId | 'all') => void;
  isLoading: boolean;
}

export const QuantitativeValueTab: React.FC<QuantitativeValueTabProps> = ({
  matches,
  bankroll,
  activeProfile,
  selectedLeague,
  onSelectLeague,
  isLoading,
}) => {
  const [marketFilter, setMarketFilter] = useState<'ALL' | '1X2' | 'OU' | 'OTHER'>('ALL');
  const [minOddsFilter, setMinOddsFilter] = useState<number>(activeProfile.minOdds || 1.2);
  const [maxOddsFilter, setMaxOddsFilter] = useState<number>(activeProfile.maxOdds || 10.0);
  const [sortBy, setSortBy] = useState<'edge' | 'prob' | 'ev' | 'odds'>(
    activeProfile.filterObjective === 'PROBABILITY' ? 'prob' : 'edge'
  );
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const isCompatibleMarket = (pick: string) =>
    ['1', 'X', '2', 'Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5', 'BTTS_Yes', 'BTTS_No', 'AH_-0.5_Home', 'AH_+0.5_Away', 'AH_-1.5_Home', 'AH_+1.5_Away'].includes(pick);

  // Extract all signals from matches
  const rows: Array<{ match: Match; signal: ValueEdgeSignal }> = [];
  matches.forEach((m) => {
    (m.prediction.allSignals || []).forEach((sig) => {
      // Rule 2: Compatible markets only
      if (!isCompatibleMarket(sig.pick)) return;

      // Rule 1: Strict safety cap at +10.0%
      if (sig.isAnomalousEdge || sig.edgePct > 10.0) return;

      // Filter by league
      if (selectedLeague !== 'all' && m.leagueId !== selectedLeague) return;

      // Filter by profile min edge
      if (sig.edgePct < activeProfile.minEdge) return;

      // Filter by odds
      if (sig.bestOdds < minOddsFilter || sig.bestOdds > maxOddsFilter) return;

      // Filter by market type
      if (marketFilter === '1X2' && !['1', 'X', '2'].includes(sig.pick)) return;
      if (marketFilter === 'OU' && !['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(sig.pick)) return;
      if (marketFilter === 'OTHER' && ['1', 'X', '2', 'Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5'].includes(sig.pick)) return;

      rows.push({ match: m, signal: sig });
    });
  });

  // Sort rows
  rows.sort((a, b) => {
    let diff = 0;
    if (sortBy === 'edge') diff = b.signal.edgePct - a.signal.edgePct;
    else if (sortBy === 'prob') diff = b.signal.modelProb - a.signal.modelProb;
    else if (sortBy === 'ev') diff = b.signal.expectedValue - a.signal.expectedValue;
    else if (sortBy === 'odds') diff = b.signal.bestOdds - a.signal.bestOdds;
    return sortAsc ? -diff : diff;
  });

  return (
    <div className="space-y-4 text-xs text-slate-200">
      {/* Rule 4 & Rule 1: Mandatory Lineup Warning + Edge Cap Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium">
        <span>⚠️ <strong>Alerta:</strong> El modelo no tiene en cuenta lesiones ni alineaciones.</span>
        <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
          🛡️ Cap de Seguridad: Ignorando edges &gt; +10.0%
        </span>
      </div>

      {/* Tab Header & Control Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-800 bg-slate-900/60">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Scale className="w-4 h-4 text-slate-400" />
            Panel de Valor Cuantitativo & Benchmark Sharp
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Detección de ineficiencias matemáticas: Modelo Dixon-Coles vs Consenso y Pinnacle desmargenado.
          </p>
        </div>

        {/* Quick Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Market Filter */}
          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
            <button
              onClick={() => setMarketFilter('ALL')}
              className={`px-2.5 py-1 rounded ${marketFilter === 'ALL' ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'}`}
            >
              Todos
            </button>
            <button
              onClick={() => setMarketFilter('1X2')}
              className={`px-2.5 py-1 rounded ${marketFilter === '1X2' ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'}`}
            >
              1X2
            </button>
            <button
              onClick={() => setMarketFilter('OU')}
              className={`px-2.5 py-1 rounded ${marketFilter === 'OU' ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'}`}
            >
              O/U 2.5
            </button>
            <button
              onClick={() => setMarketFilter('OTHER')}
              className={`px-2.5 py-1 rounded ${marketFilter === 'OTHER' ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'}`}
            >
              Doble/BTTS
            </button>
          </div>

          {/* Odds Range inputs */}
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 px-2 py-1 rounded-lg text-[11px]">
            <span className="text-slate-500">Cuota:</span>
            <input
              type="number"
              step="0.1"
              min="1.05"
              max="20"
              value={minOddsFilter}
              onChange={(e) => setMinOddsFilter(Number(e.target.value))}
              className="w-12 bg-transparent text-white font-mono outline-none text-right"
              placeholder="Min"
            />
            <span className="text-slate-600">-</span>
            <input
              type="number"
              step="0.1"
              min="1.1"
              max="50"
              value={maxOddsFilter}
              onChange={(e) => setMaxOddsFilter(Number(e.target.value))}
              className="w-12 bg-transparent text-white font-mono outline-none text-right"
              placeholder="Max"
            />
          </div>
        </div>
      </div>

      {/* Summary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Oportunidades de Valor</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">{rows.length}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Umbral: +{activeProfile.minEdge}% edge</div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Baten Pinnacle (Sharp)</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">
            {rows.filter((r) => r.signal.beatsPinnacle).length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Ineficiencia frente a cuota justa</div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Doble Señal (Máx. Valor)</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">
            {rows.filter((r) => r.signal.isDoubleSignal).length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Modelo + Ineficiencia Pinnacle</div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Stake Total Sugerido (Kelly 1/4)</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">
            {rows.reduce((acc, curr) => acc + curr.signal.recommendedStake, 0).toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-400">{bankroll.currency}</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Gestión fraccional con tope 3%</div>
        </div>
      </div>

      {/* Main Quantitative Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-400">
            Cargando partidos y evaluando cuotas de mercado...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="text-slate-300 font-medium">Sin resultados con los filtros actuales</div>
            <p className="text-slate-500 text-[11px] max-w-md mx-auto">
              Ningún partido supera el umbral de valor de +{activeProfile.minEdge}% con las cuotas seleccionadas ({minOddsFilter} - {maxOddsFilter}). Ajusta el umbral en la pestaña «Variables y filtros» para ampliar el rango.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Partido & Torneo</th>
                  <th className="py-2.5 px-3">Mercado / Selección</th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white"
                    onClick={() => {
                      if (sortBy === 'odds') setSortAsc(!sortAsc);
                      else { setSortBy('odds'); setSortAsc(false); }
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Mejor Cuota</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </div>
                  </th>
                  <th className="py-2.5 px-3">Cuota Justa Pinnacle</th>
                  <th
                    className="py-2.5 px-3 text-center cursor-pointer hover:text-white"
                    onClick={() => {
                      if (sortBy === 'prob') setSortAsc(!sortAsc);
                      else { setSortBy('prob'); setSortAsc(false); }
                    }}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>Prob. Modelo</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 text-center cursor-pointer hover:text-white"
                    onClick={() => {
                      if (sortBy === 'edge') setSortAsc(!sortAsc);
                      else { setSortBy('edge'); setSortAsc(false); }
                    }}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>Ventaja (Edge)</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 text-center cursor-pointer hover:text-white"
                    onClick={() => {
                      if (sortBy === 'ev') setSortAsc(!sortAsc);
                      else { setSortBy('ev'); setSortAsc(false); }
                    }}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>EV</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </div>
                  </th>
                  <th className="py-2.5 px-3 text-right">Stake 1/4 Kelly</th>
                  <th className="py-2.5 px-3 text-center">Señal Sharp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {rows.map(({ match, signal }) => (
                  <tr key={`${match.id}_${signal.pick}`} className="hover:bg-slate-800/30 transition-colors">
                    {/* Match & League */}
                    <td className="py-2.5 px-3 font-sans">
                      <div className="font-semibold text-slate-100">
                        {match.homeTeam.name} vs {match.awayTeam.name}
                      </div>
                      <div className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                        <span>{match.leagueName}</span>
                        <span>•</span>
                        <span>{new Date(match.date).toLocaleDateString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    </td>

                    {/* Pick */}
                    <td className="py-2.5 px-3 font-sans">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <span>{signal.selectionName}</span>
                        {signal.isDoubleSignal && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold border border-amber-500/30">
                            DOBLE
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">{signal.marketName}</div>
                    </td>

                    {/* Best Odds & Bookmaker */}
                    <td className="py-2.5 px-3 font-mono">
                      <div className="font-bold text-slate-100">{signal.bestOdds.toFixed(2)}</div>
                      <div className="text-[10px] text-slate-500 font-sans">{signal.bookmaker}</div>
                    </td>

                    {/* Pinnacle Fair Odds */}
                    <td className="py-2.5 px-3 font-mono">
                      <div className="text-slate-300">
                        {signal.pinnacleFairOdds ? signal.pinnacleFairOdds.toFixed(2) : '-'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-sans">
                        {signal.beatsPinnacle ? (
                          <span className="text-emerald-400 font-medium">Bate línea sharp</span>
                        ) : (
                          'Dentro de margen'
                        )}
                      </div>
                    </td>

                    {/* Model Probability */}
                    <td className="py-2.5 px-3 text-center">
                      <div className="font-bold text-slate-100">{(signal.modelProb * 100).toFixed(1)}%</div>
                      <div className="text-[10px] text-slate-500">
                        Implícita: {(signal.impliedProb * 100).toFixed(1)}%
                      </div>
                    </td>

                    {/* Edge % */}
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-bold ${
                          signal.edgePct >= 4.2
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                            : 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30'
                        }`}
                      >
                        +{signal.edgePct.toFixed(1)}%
                      </span>
                    </td>

                    {/* Expected Value */}
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`text-[11px] font-bold ${
                          signal.expectedValue > 0 ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {signal.expectedValue > 0 ? '+' : ''}
                        {(signal.expectedValue * 100).toFixed(1)}%
                      </span>
                    </td>

                    {/* Stake */}
                    <td className="py-2.5 px-3 text-right">
                      <div className="font-bold text-slate-100">
                        {signal.recommendedStake.toFixed(1)}{' '}
                        <span className="text-[10px] text-slate-400">{bankroll.currency}</span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {(signal.kellyFraction * 100).toFixed(1)}% banca
                      </div>
                    </td>

                    {/* Signal Status */}
                    <td className="py-2.5 px-3 text-center font-sans">
                      {signal.isDoubleSignal ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                          <Sparkles className="w-3 h-3 text-amber-400" />
                          Doble Señal
                        </span>
                      ) : signal.beatsPinnacle ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
                          <Zap className="w-3 h-3 text-slate-400" />
                          Bate Pinnacle
                        </span>
                      ) : (
                        <span className="text-slate-500 text-[10px]">Estándar</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transparent Explanation Banner */}
      <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p>
          <strong>Transparencia metodológica:</strong> Las cuotas provienen de feeds reales protegidos con caché TTL de 25 minutos. Las probabilidades son generadas por la distribución Poisson Dixon-Coles calibrada con los 12 factores de fútbol. Los montos sugeridos aplican el criterio 1/4 Kelly con tope de seguridad del 3% sobre tu banca editable ({bankroll.totalBankroll} {bankroll.currency}).
        </p>
      </div>
    </div>
  );
};
