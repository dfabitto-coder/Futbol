/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart2,
  Calendar,
  CheckCircle,
  Play,
  RotateCcw,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { EvaluatedMatch, LeagueId, Match, ModelWeights } from '../../types/football';
import { fetchHistoricalMatches } from '../../services/api';
import { calculateBrierScore, calculateLogLoss, runModelInference } from '../../engine/quantitativeModel';
import { analyzeMarketOdds, evaluateAllSignals } from '../../engine/valueBetting';
import { classifyMarketCategory } from '../../context/FilterContext';
import { isNonPnlSecondaryMarket } from '../../services/telegramNotifications';
import { LEAGUES_DATA } from '../LeagueFilter';

interface BacktestingTabProps {
  weights: ModelWeights;
}

export const BacktestingTab: React.FC<BacktestingTabProps> = ({ weights }) => {
  const [selectedLeague, setSelectedLeague] = useState<LeagueId>('eng.1');
  const [minEdgeFilter, setMinEdgeFilter] = useState<number>(3.5);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [backtestRecords, setBacktestRecords] = useState<EvaluatedMatch[]>([]);
  const [hasRun, setHasRun] = useState<boolean>(false);

  const runWalkForwardSimulation = async () => {
    setIsSimulating(true);
    setHasRun(true);

    try {
      const historicalMatches = await fetchHistoricalMatches(selectedLeague);
      const simulated: EvaluatedMatch[] = [];

      // Walk-forward: sort chronologically
      historicalMatches.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      historicalMatches.forEach((m) => {
        if (m.homeScore === undefined || m.awayScore === undefined) return;

        // Inference using pre-match data only (no future data leakage)
        const inference = runModelInference(m.homeTeam, m.awayTeam, weights);
        const market = analyzeMarketOdds(m.odds || []);
        const sigs = evaluateAllSignals(m.homeTeam.name, m.awayTeam.name, {
          homeProb: inference.dixonColes.homeProb,
          drawProb: inference.dixonColes.drawProb,
          awayProb: inference.dixonColes.awayProb,
          over25Prob: inference.dixonColes.over25Prob,
          under25Prob: inference.dixonColes.under25Prob,
        }, market);

        const best = sigs.bestSignal;
        if (!best || best.edgePct < minEdgeFilter) return;

        const homeG = m.homeScore;
        const awayG = m.awayScore;
        const actualOutcome: '1' | 'X' | '2' = homeG > awayG ? '1' : homeG === awayG ? 'X' : '2';

        const brier = calculateBrierScore({
          p1: inference.dixonColes.homeProb,
          pX: inference.dixonColes.drawProb,
          p2: inference.dixonColes.awayProb,
        }, actualOutcome);

        const logLoss = calculateLogLoss({
          p1: inference.dixonColes.homeProb,
          pX: inference.dixonColes.drawProb,
          p2: inference.dixonColes.awayProb,
        }, actualOutcome);

        let won = false;
        if (best.pick === '1' && actualOutcome === '1') won = true;
        else if (best.pick === 'X' && actualOutcome === 'X') won = true;
        else if (best.pick === '2' && actualOutcome === '2') won = true;
        else if (best.pick === 'Over2.5' && homeG + awayG > 2.5) won = true;
        else if (best.pick === 'Under2.5' && homeG + awayG < 2.5) won = true;

        const stake = 25.0; // standard testing unit
        const profit = won ? Number((stake * (best.bestOdds - 1)).toFixed(2)) : -stake;

        simulated.push({
          id: `backtest_${m.id}`,
          matchId: m.id,
          matchName: `${m.homeTeam.name} vs ${m.awayTeam.name}`,
          leagueName: m.leagueName,
          date: m.date,
          evaluatedAt: new Date().toISOString(),
          modelVersion: 'WalkForward-PreGame',
          pick: best.pick,
          selectionName: best.selectionName,
          odds: best.bestOdds,
          bookmaker: best.bookmaker,
          modelProb: best.modelProb,
          impliedProb: best.impliedProb,
          edgePct: best.edgePct,
          actualScore: `${homeG}-${awayG}`,
          actualOutcome,
          status: won ? 'acertado' : 'fallido',
          brierScore: brier,
          logLoss,
          clvPct: best.clvEstimatedPct,
          stake,
          profitOrLoss: profit,
          usedFactors: inference.factors,
        });
      });

      setBacktestRecords(simulated);
    } catch (err) {
      console.error('Backtesting error:', err);
    } finally {
      setIsSimulating(false);
    }
  };

  useEffect(() => {
    runWalkForwardSimulation();
  }, [selectedLeague, minEdgeFilter]);

  // Aggregate stats
  const total = backtestRecords.length;
  const won = backtestRecords.filter((r) => r.status === 'acertado').length;
  const hitRate = total > 0 ? (won / total) * 100 : 0;
  const financialRecords = backtestRecords.filter((r) => {
    const cat = r.marketCategory || classifyMarketCategory(r.pick, r.selectionName);
    return !r.isSimulatedOdds && !isNonPnlSecondaryMarket(cat);
  });
  const totalStaked = financialRecords.length * 25.0;
  const netProfit = financialRecords.reduce(
    (acc, curr) => acc + (typeof curr.profitOrLoss === 'number' ? curr.profitOrLoss : 0),
    0
  );
  const roi = totalStaked > 0 ? (netProfit / totalStaked) * 100 : 0;
  const avgBrier = total > 0 ? backtestRecords.reduce((acc, curr) => acc + curr.brierScore, 0) / total : 0;
  const avgLogLoss = total > 0 ? backtestRecords.reduce((acc, curr) => acc + curr.logLoss, 0) / total : 0;
  const clvRecords = backtestRecords.filter((curr) => typeof curr.clvPct === 'number' && Number.isFinite(curr.clvPct));
  const avgClv =
    clvRecords.length > 0
      ? clvRecords.reduce((acc, curr) => acc + (curr.clvPct as number), 0) / clvRecords.length
      : 0;

  return (
    <div className="space-y-4 text-xs text-slate-200">
      {/* Configuration Header */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-slate-400" />
            Backtesting Walk-Forward con Datos Históricos Reales
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Evaluación cronológica estricta sin fuga de datos: solo se emplean cuotas y estadísticas anteriores al pitido inicial.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* League Selector */}
          <select
            value={selectedLeague}
            onChange={(e) => setSelectedLeague(e.target.value as LeagueId)}
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-medium outline-none"
          >
            {LEAGUES_DATA.filter((l) => l.id !== 'all').map((l) => (
              <option key={l.id} value={l.id}>
                {l.flag} {l.name}
              </option>
            ))}
          </select>

          {/* Min Edge */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg text-[11px]">
            <span className="text-slate-400">Min Edge:</span>
            <input
              type="number"
              step="0.5"
              min="1.0"
              max="10.0"
              value={minEdgeFilter}
              onChange={(e) => setMinEdgeFilter(Number(e.target.value))}
              className="w-10 bg-transparent text-white font-mono font-bold outline-none text-right"
            />
            <span className="text-slate-400">%</span>
          </div>

          <button
            onClick={runWalkForwardSimulation}
            disabled={isSimulating}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold flex items-center gap-1.5 transition"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isSimulating ? 'animate-spin' : ''}`} />
            <span>Recalcular</span>
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Tasa de Acierto (Hit Rate)</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">{hitRate.toFixed(1)}%</div>
          <div className="text-[10px] text-slate-500 mt-0.5">{won} de {total} partidos simulados</div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">ROI Teórico</div>
          <div className={`text-lg font-mono font-bold mt-1 ${roi >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {roi >= 0 ? '+' : ''}{roi.toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            P/L: {netProfit >= 0 ? '+' : ''}{netProfit.toFixed(1)} u.
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">CLV Medio (vs Línea de Cierre)</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">+{avgClv.toFixed(1)}%</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Ventaja sobre cuota de cierre Pinnacle</div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Brier Score / Log-Loss</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">{avgBrier.toFixed(3)}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Log-Loss: {avgLogLoss.toFixed(3)}</div>
        </div>
      </div>

      {/* Walk-Forward Match-by-Match Simulation Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 font-semibold text-slate-300 flex justify-between items-center text-xs">
          <span>Evaluaciones Cronológicas del Backtest ({total} partidos)</span>
          <span className="text-[10px] text-slate-500 font-mono">Walk-Forward Execution</span>
        </div>

        {isSimulating ? (
          <div className="p-12 text-center text-slate-400">
            Simulando partidos históricos sin fuga de datos...
          </div>
        ) : total === 0 ? (
          <div className="p-12 text-center text-slate-400">
            No se encontraron partidos históricos para esta liga con el umbral seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Partido</th>
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3">Selección</th>
                  <th className="py-2.5 px-3 font-mono">Cuota Pre-Game</th>
                  <th className="py-2.5 px-3 text-center font-mono">Prob. Modelo</th>
                  <th className="py-2.5 px-3 text-center font-mono">Edge</th>
                  <th className="py-2.5 px-3 text-center font-mono">Marcador Real</th>
                  <th className="py-2.5 px-3 text-center">Resultado</th>
                  <th className="py-2.5 px-3 text-right font-mono">P/L (25u)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {backtestRecords.map((r) => {
                  const hasRealOdds = typeof r.odds === 'number' && Number.isFinite(r.odds) && r.odds > 1.01;
                  const hasPnl = hasRealOdds && typeof r.profitOrLoss === 'number';
                  return (
                    <tr key={r.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 font-sans font-medium text-slate-200">
                        {r.matchName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 text-[11px]">
                        {new Date(r.date).toLocaleDateString([], { month: 'numeric', day: 'numeric' })}
                      </td>
                      <td className="py-2.5 px-3 font-sans text-white">
                        {r.selectionName}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-200">
                        {hasRealOdds ? r.odds!.toFixed(2) : 'sin cuota'}
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-300">
                        {(r.modelProb * 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-3 text-center text-emerald-400">
                        {hasRealOdds && typeof r.edgePct === 'number' ? `+${r.edgePct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-white">
                        {r.actualScore}
                      </td>
                      <td className="py-2.5 px-3 text-center font-sans">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            r.status === 'acertado'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {r.status === 'acertado' ? 'ACERTADO' : 'FALLIDO'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold">
                        {hasPnl ? (
                          <span className={r.profitOrLoss! >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {r.profitOrLoss! >= 0 ? '+' : ''}{r.profitOrLoss!.toFixed(1)} u.
                          </span>
                        ) : (
                          <span className="text-slate-500 font-normal">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Disclaimer */}
      <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/40 text-[11px] text-slate-500 text-center">
        El rendimiento histórico y el CLV estimado reflejan simulaciones probabilísticas sobre cuotas reales archivadas. No implican garantía alguna de retornos futuros.
      </div>
    </div>
  );
};
