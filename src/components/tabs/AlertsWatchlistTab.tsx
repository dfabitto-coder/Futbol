/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Bell,
  Eye,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Match, WatchlistEntry } from '../../types/football';

interface AlertsWatchlistTabProps {
  watchlist: WatchlistEntry[];
  matches: Match[];
  onAddToWatchlist: (entry: WatchlistEntry) => void;
  onRemoveFromWatchlist: (id: string) => void;
}

export const AlertsWatchlistTab: React.FC<AlertsWatchlistTabProps> = ({
  watchlist,
  matches,
  onAddToWatchlist,
  onRemoveFromWatchlist,
}) => {
  const [newTargetName, setNewTargetName] = useState<string>('');
  const [compareMatchIdA, setCompareMatchIdA] = useState<string>(matches[0]?.id || '');
  const [compareMatchIdB, setCompareMatchIdB] = useState<string>(matches[1]?.id || '');

  const matchA = matches.find((m) => m.id === compareMatchIdA);
  const matchB = matches.find((m) => m.id === compareMatchIdB);

  const handleAdd = () => {
    if (!newTargetName.trim()) return;
    onAddToWatchlist({
      id: `watch_${Date.now()}`,
      type: 'TEAM',
      targetId: newTargetName.trim().toLowerCase(),
      targetName: newTargetName.trim(),
      addedAt: new Date().toISOString(),
      notifyOnOddsMove: true,
    });
    setNewTargetName('');
  };

  return (
    <div className="space-y-4 text-xs text-slate-200">
      {/* Header */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-400" />
            Watchlist de Seguimiento & Alertas de Cuotas
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Seguimiento de clubes de interés, monitorización de oscilaciones de cuotas y comparador cuantitativo.
          </p>
        </div>

        {/* Add Club input */}
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Añadir equipo a watchlist..."
            value={newTargetName}
            onChange={(e) => setNewTargetName(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 outline-none w-48"
          />
          <button
            onClick={handleAdd}
            disabled={!newTargetName.trim()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir</span>
          </button>
        </div>
      </div>

      {/* Grid: Watchlist on Left, Comparator on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Watchlist & Alerts Section */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/40 space-y-3">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Eye className="w-4 h-4 text-slate-400" />
            <span>Clubes & Partidos en Seguimiento ({watchlist.length})</span>
          </h3>

          {watchlist.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs italic">
              No tienes equipos en tu lista de seguimiento. Escribe el nombre de un equipo arriba para agregarlo.
            </div>
          ) : (
            <div className="space-y-2">
              {watchlist.map((item) => {
                // Find any active match for this team
                const activeMatch = matches.find(
                  (m) =>
                    m.homeTeam.name.toLowerCase().includes(item.targetName.toLowerCase()) ||
                    m.awayTeam.name.toLowerCase().includes(item.targetName.toLowerCase())
                );

                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-slate-100 text-sm">{item.targetName}</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {activeMatch ? (
                          <span className="text-slate-300">
                            Próximo: {activeMatch.homeTeam.name} vs {activeMatch.awayTeam.name} ({new Date(activeMatch.date).toLocaleDateString()})
                          </span>
                        ) : (
                          'Sin partidos programados en las próximas 48h'
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {activeMatch?.prediction.bestSignal && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-emerald-400 border border-slate-700">
                          +{activeMatch.prediction.bestSignal.edgePct}% Edge
                        </span>
                      )}
                      <button
                        onClick={() => onRemoveFromWatchlist(item.id)}
                        className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Match Quantitative Comparator Section */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/40 space-y-3">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Scale className="w-4 h-4 text-slate-400" />
            <span>Comparador Cuantitativo Cara a Cara</span>
          </h3>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Partido A:</label>
              <select
                value={compareMatchIdA}
                onChange={(e) => setCompareMatchIdA(e.target.value)}
                className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-white outline-none"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.homeTeam.shortName} vs {m.awayTeam.shortName} ({m.leagueName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Partido B:</label>
              <select
                value={compareMatchIdB}
                onChange={(e) => setCompareMatchIdB(e.target.value)}
                className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-white outline-none"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.homeTeam.shortName} vs {m.awayTeam.shortName} ({m.leagueName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {matchA && matchB && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2 font-mono text-[11px]">
              <div className="grid grid-cols-3 text-center pb-2 border-b border-slate-800 font-sans font-bold">
                <span className="truncate">{matchA.homeTeam.name}</span>
                <span className="text-slate-500 text-[10px]">Métrica</span>
                <span className="truncate">{matchB.homeTeam.name}</span>
              </div>

              <div className="grid grid-cols-3 text-center">
                <span className="text-slate-200">{matchA.homeTeam.xGAvg?.toFixed(2) || '1.5'}</span>
                <span className="text-slate-500 font-sans">xG Ataque</span>
                <span className="text-slate-200">{matchB.homeTeam.xGAvg?.toFixed(2) || '1.5'}</span>
              </div>

              <div className="grid grid-cols-3 text-center">
                <span className="text-slate-200">{(matchA.prediction.homeProb * 100).toFixed(0)}%</span>
                <span className="text-slate-500 font-sans">Prob. Victoria</span>
                <span className="text-slate-200">{(matchB.prediction.homeProb * 100).toFixed(0)}%</span>
              </div>

              <div className="grid grid-cols-3 text-center">
                <span className="text-emerald-400">+{matchA.prediction.bestSignal?.edgePct.toFixed(1)}%</span>
                <span className="text-slate-500 font-sans">Ventaja (Edge)</span>
                <span className="text-emerald-400">+{matchB.prediction.bestSignal?.edgePct.toFixed(1)}%</span>
              </div>

              <div className="grid grid-cols-3 text-center">
                <span className="text-slate-200">{matchA.marketAnalysis.pinnacleFairHome?.toFixed(2) || '-'}</span>
                <span className="text-slate-500 font-sans">Cuota Justa</span>
                <span className="text-slate-200">{matchB.marketAnalysis.pinnacleFairHome?.toFixed(2) || '-'}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
