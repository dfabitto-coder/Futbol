/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  History,
  SlidersHorizontal,
  Settings,
} from 'lucide-react';

export type MainTabId =
  | 'top5'
  | 'matches'
  | 'learning'
  | 'markets'
  | 'filters'
  | 'settings';

interface MinimalistTabBarProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  evaluatedCount: number;
  liveMatchesCount: number;
}

export const MinimalistTabBar: React.FC<MinimalistTabBarProps> = ({
  activeTab,
  onSelectTab,
  liveMatchesCount,
}) => {
  const tabs = [
    {
      id: 'top5' as MainTabId,
      label: 'Top Valor',
      icon: Award,
    },
    {
      id: 'matches' as MainTabId,
      label: 'Partidos',
      icon: Calendar,
      badge: liveMatchesCount > 0 ? `${liveMatchesCount} en vivo` : undefined,
    },
    {
      id: 'learning' as MainTabId,
      label: 'Historial',
      icon: History,
    },
    {
      id: 'markets' as MainTabId,
      label: 'Aciertos Mercados',
      icon: BarChart3,
    },
    {
      id: 'filters' as MainTabId,
      label: 'Filtros',
      icon: SlidersHorizontal,
    },
    {
      id: 'settings' as MainTabId,
      label: 'Ajustes',
      icon: Settings,
    },
  ];

  return (
    <nav className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-950/80 backdrop-blur-sm sticky top-14 z-20 overflow-x-auto no-scrollbar">
      <div className="max-w-6xl mx-auto px-4 flex items-center justify-start gap-1.5 py-2 min-w-max">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 dark:bg-slate-800 text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/60'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
