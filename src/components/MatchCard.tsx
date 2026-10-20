/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Clock,
  ChevronDown,
  ChevronUp,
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
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3 transition shadow-xs hover:border-slate-700">
      {/* Header */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-semibold text-slate-300">{match.leagueName}</span>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          {match.status === 'live' ? (
            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold flex items-center gap-1.5 border border-rose-500/30">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping" />
              {match.clock || 'EN DIRECTO'}
            </span>
          ) : match.status === 'finished' ? (
            <span className="text-slate-400">Finalizado</span>
          ) : (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-500" />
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
          <span className="font-semibold text-white text-sm truncate">{homeTeam.name}</span>
        </div>

        <div className="font-mono text-center px-2 shrink-0">
          {match.status === 'live' || match.status === 'finished' ? (
            <span className="font-bold text-sm text-white px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
              {match.homeScore ?? 0} - {match.awayScore ?? 0}
            </span>
          ) : (
            <span className="text-xs text-slate-500">vs</span>
          )}
        </div>

        <div className="flex items-center gap-2 justify-end min-w-0 flex-1 text-right">
          <span className="font-semibold text-white text-sm truncate">{awayTeam.name}</span>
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
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">{bestSignal.marketName}</div>
            <div className="text-sm font-bold text-white truncate">{bestSignal.selectionName}</div>
          </div>

          <div className="flex items-center gap-3 font-mono text-right shrink-0">
            <div>
              <div className="text-[10px] text-slate-400">Cuota</div>
              <div className="text-sm font-bold text-slate-100">@{bestSignal.bestOdds.toFixed(2)}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Ventaja</div>
              <div className="text-sm font-bold text-emerald-400">+{bestSignal.edgePct.toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Sugerido</div>
              <div className="text-sm font-bold text-slate-200">
                {bestSignal.recommendedStake.toFixed(0)} {bankroll.currency}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toggle Details */}
      <div className="pt-1 flex items-center justify-between text-xs text-slate-400">
        <button
          onClick={() => setShowDetails(!showDetails)}
          className="flex items-center gap-1 text-slate-400 hover:text-white transition cursor-pointer"
        >
          <span>{showDetails ? 'Menos detalles' : 'Ver probabilidades'}</span>
          {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {bestSignal && (
          <button
            onClick={() => onTrackBet(match, bestSignal)}
            disabled={isTracked}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
              isTracked
                ? 'bg-slate-800 text-emerald-400'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {isTracked ? 'En cola' : 'Seguir'}
          </button>
        )}
      </div>

      {showDetails && (
        <div className="pt-2 border-t border-slate-800 grid grid-cols-3 gap-2 font-mono text-xs text-slate-300 animate-in fade-in">
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <span className="text-[10px] text-slate-400 block font-sans">Victoria Local</span>
            <span className="font-bold">{(prediction.homeProb * 100).toFixed(0)}%</span>
          </div>
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <span className="text-[10px] text-slate-400 block font-sans">Empate</span>
            <span className="font-bold">{(prediction.drawProb * 100).toFixed(0)}%</span>
          </div>
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <span className="text-[10px] text-slate-400 block font-sans">Victoria Visitante</span>
            <span className="font-bold">{(prediction.awayProb * 100).toFixed(0)}%</span>
          </div>
        </div>
      )}
    </div>
  );
};
