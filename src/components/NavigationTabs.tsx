/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Award, Flame, Radio, Clock } from 'lucide-react';

export type TabType = 'top5' | 'all' | 'live' | 'pending';

interface NavigationTabsProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  top5Count: number;
  allCount: number;
  liveCount: number;
  pendingCount: number;
}

export const NavigationTabs: React.FC<NavigationTabsProps> = ({
  currentTab,
  onSelectTab,
  top5Count,
  allCount,
  liveCount,
  pendingCount,
}) => {
  const tabs = [
    {
      id: 'top5' as TabType,
      label: 'Top 5 Oficial',
      icon: Award,
      badge: top5Count,
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
      activeColor: 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20',
    },
    {
      id: 'all' as TabType,
      label: 'Todos los Partidos',
      icon: Flame,
      badge: allCount,
      badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
      activeColor: 'bg-emerald-500 text-slate-950 font-bold shadow-lg shadow-emerald-500/20',
    },
    {
      id: 'live' as TabType,
      label: 'En Directo',
      icon: Radio,
      badge: liveCount,
      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30 animate-pulse',
      activeColor: 'bg-rose-500 text-white font-bold shadow-lg shadow-rose-500/20',
      isLiveTab: true,
    },
    {
      id: 'pending' as TabType,
      label: 'Por Validar',
      icon: Clock,
      badge: pendingCount,
      badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
      activeColor: 'bg-cyan-500 text-slate-950 font-bold shadow-lg shadow-cyan-500/20',
    },
  ];

  return (
    <div className="w-full flex items-center justify-between border-b border-slate-800 bg-slate-900/60 p-1.5 rounded-2xl backdrop-blur-md overflow-x-auto no-scrollbar gap-1.5">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = currentTab === tab.id;

        return (
          <button
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
              isActive
                ? tab.activeColor
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Icon className={`w-4 h-4 ${tab.isLiveTab && liveCount > 0 ? 'text-rose-400 animate-pulse' : ''}`} />
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                isActive
                  ? 'bg-slate-950/20 text-current border-transparent'
                  : tab.badgeColor
              }`}
            >
              {tab.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
};
