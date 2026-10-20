/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { LeagueId } from '../types/football';

interface LeagueFilterProps {
  selectedLeague: LeagueId | 'all';
  onSelectLeague: (id: LeagueId | 'all') => void;
  leagueCounts: Record<string, number>;
}

export const LEAGUES_DATA: Array<{ id: LeagueId | 'all'; name: string; flag: string }> = [
  { id: 'all', name: 'Todas las Ligas', flag: '🌍' },
  { id: 'col.1', name: 'Liga BetPlay', flag: '🇨🇴' },
  { id: 'eng.1', name: 'Premier League', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 'esp.1', name: 'LaLiga', flag: '🇪🇸' },
  { id: 'uefa.champions', name: 'Champions League', flag: '🇪🇺' },
  { id: 'ita.1', name: 'Serie A', flag: '🇮🇹' },
  { id: 'ger.1', name: 'Bundesliga', flag: '🇩🇪' },
  { id: 'fra.1', name: 'Ligue 1', flag: '🇫🇷' },
  { id: 'uefa.europa', name: 'Europa League', flag: '🇪🇺' },
  { id: 'eng.2', name: 'Championship', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 'ned.1', name: 'Eredivisie', flag: '🇳🇱' },
  { id: 'por.1', name: 'Liga Portugal', flag: '🇵🇹' },
  { id: 'bra.1', name: 'Brasileirão', flag: '🇧🇷' },
  { id: 'arg.1', name: 'Liga Argentina', flag: '🇦🇷' },
  { id: 'mex.1', name: 'Liga MX', flag: '🇲🇽' },
  { id: 'usa.1', name: 'MLS', flag: '🇺🇸' },
  { id: 'uefa.conference', name: 'Conference League', flag: '🇪🇺' },
  { id: 'copa.libertadores', name: 'Libertadores', flag: '🏆' },
];

export const LeagueFilter: React.FC<LeagueFilterProps> = ({
  selectedLeague,
  onSelectLeague,
  leagueCounts,
}) => {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
      {LEAGUES_DATA.map((lg) => {
        const isSelected = selectedLeague === lg.id;
        const count = lg.id === 'all'
          ? Object.values(leagueCounts).reduce((a, b) => a + b, 0)
          : leagueCounts[lg.id] || 0;

        return (
          <button
            key={lg.id}
            onClick={() => onSelectLeague(lg.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
              isSelected
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 shadow-sm shadow-emerald-500/10'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <span className="text-sm">{lg.flag}</span>
            <span>{lg.name}</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                isSelected
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
};
