/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { BankrollSettings, Match, ValueEdgeSignal } from '../types/football';

interface MatchCardProps {
  match: Match;
  bankroll: BankrollSettings;
  onTrackBet: (match: Match, signal: ValueEdgeSignal) => void;
  isTracked: boolean;
  onManualValidate?: (matchId: string, outcome: 'acertado' | 'fallido' | 'anulado') => void;
}

export const MatchCard: React.FC<MatchCardProps> = ({
  match,
  bankroll,
  onTrackBet,
  isTracked,
  onManualValidate,
}) => {
  const [showDetails, setShowDetails] = useState(false);

  const { homeTeam, awayTeam, prediction } = match;
  const bestSignal = prediction.bestSignal;

  const kickoffDate = new Date(match.date);
  const formattedTime = kickoffDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const formattedDay = kickoffDate.toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 space-y-3 transition shadow-xs hover:border-slate-300 dark:hover:border-slate-700">
      {/* Header */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="font-semibold text-slate-700 dark:text-slate-300">{match.leagueName}</span>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          {match.status === 'live' ? (
            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-500/30">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping" />
              {match.clock || 'EN DIRECTO'}
            </span>
          ) : match.status === 'finished' ? (
            <span className="text-slate-400">Finalizado</span>
          ) : (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
              {formattedDay} {formattedTime}
            </span>
          )}
        </div>
      </div>

      {/* Teams Row */}
      <div className="flex items-center justify-between gap-3 py-1">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <img
            src={homeTeam.logo}
            alt=""
            className="w-6 h-6 object-contain shrink-0"
            onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
          />
          <span className="font-semibold text-slate-900 dark:text-white text-sm truncate">{homeTeam.name}</span>
        </div>

        <div className="font-mono text-center px-2 shrink-0">
          {match.status === 'live' || match.status === 'finished' ? (
            <span className="font-bold text-sm text-slate-900 dark:text-white px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              {match.homeScore ?? 0} - {match.awayScore ?? 0}
            </span>
          ) : (
            <span className="text-xs text-slate-400">vs</span>
          )}
        </div>

        <div className="flex items-center gap-2 justify-end min-w-0 flex-1 text-right">
          <span className="font-semibold text-slate-900 dark:text-white text-sm truncate">{awayTeam.name}</span>
          <img
            src={awayTeam.logo}
            alt=""
            className="w-6 h-6 object-contain shrink-0"
            onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
          />
        </div>
      </div>

      {/* Recommended Signal */}
      {bestSignal && (
        <div className="space-y-2">
          {/* Real Execution Badges */}
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            {bestSignal.oddsMovement === 'DROPPING' && (
              <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 font-bold flex items-center gap-1">
                <TrendingDown className="w-2.5 h-2.5 text-blue-500" />
                <span>Steam ({bestSignal.oddsMovementPct}%)</span>
              </span>
            )}
            {bestSignal.clvEstimatedPct !== undefined && bestSignal.clvEstimatedPct > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 font-bold flex items-center gap-1">
                <ShieldCheck className="w-2.5 h-2.5 text-emerald-500" />
                <span>CLV +{bestSignal.clvEstimatedPct}%</span>
              </span>
            )}
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-medium">
              Liq. {bestSignal.liquidityTier || 'ALTA'}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{bestSignal.marketName}</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{bestSignal.selectionName}</div>
            </div>

            <div className="flex items-center gap-3 font-mono text-right shrink-0">
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Cuota</div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">@{bestSignal.bestOdds.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Ventaja</div>
                <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">+{bestSignal.edgePct.toFixed(1)}%</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Sugerido</div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  {bestSignal.recommendedStake.toFixed(0)} {bankroll.currency}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toggle Details */}
      <div className="pt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <button
          onClick={() => setShowDetails(!showDetails)}
          className="flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
        >
          <span>{showDetails ? 'Menos detalles' : 'Ver probabilidades & xG'}</span>
          {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {bestSignal && (
          <button
            onClick={() => onTrackBet(match, bestSignal)}
            disabled={isTracked}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
              isTracked
                ? 'bg-slate-200 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold'
            }`}
          >
            {isTracked ? 'En cola' : 'Seguir'}
          </button>
        )}
      </div>

      {showDetails && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2 animate-in fade-in">
          <div className="grid grid-cols-3 gap-2 font-mono text-xs text-slate-700 dark:text-slate-300">
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Victoria Local</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">{(prediction.homeProb * 100).toFixed(0)}%</span>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Empate</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">{(prediction.drawProb * 100).toFixed(0)}%</span>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Victoria Visitante</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">{(prediction.awayProb * 100).toFixed(0)}%</span>
            </div>
          </div>

          {/* xG and Fatigue projection row */}
          <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/60 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 font-mono">
            <span>xG Proyectado: <strong className="text-slate-900 dark:text-slate-200">{prediction.expectedHomeGoals.toFixed(2)} - {prediction.expectedAwayGoals.toFixed(2)}</strong></span>
            <span className="font-sans text-[10px] text-slate-500">{bestSignal?.fatigueImpactText || 'Descanso normal'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
