/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  Cloud,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { BankrollSettings } from '../types/football';
import { PWAInstallButton } from './PWAInstallButton';

interface MinimalistHeaderProps {
  bankroll: BankrollSettings;
  currentUserEmail?: string | null;
  onOpenFirebaseSync: () => void;
  isAutoSaving?: boolean;
  onRefreshMatches: () => void;
  isRefreshing: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  evaluatedCount: number;
}

export const MinimalistHeader: React.FC<MinimalistHeaderProps> = ({
  bankroll,
  currentUserEmail,
  onOpenFirebaseSync,
  isAutoSaving,
  onRefreshMatches,
  isRefreshing,
  isDark,
  onToggleTheme,
}) => {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold">
            <Activity className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-slate-900 dark:text-slate-100 text-sm tracking-tight">
            KVANTBET
          </span>
        </div>

        {/* Bankroll */}
        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">Banca:</span>
          <span className="font-bold text-slate-900 dark:text-slate-200">
            {bankroll.totalBankroll.toLocaleString()} {bankroll.currency}
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Refresh */}
          <button
            onClick={onRefreshMatches}
            disabled={isRefreshing}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex items-center gap-1.5 text-xs font-medium cursor-pointer shadow-xs"
            title="Refrescar partidos oficiales"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-500 dark:text-emerald-400' : ''}`} />
            <span className="hidden sm:inline">Refrescar</span>
          </button>

          {/* Cloud Sync */}
          <button
            onClick={onOpenFirebaseSync}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1.5 cursor-pointer font-medium shadow-xs"
            title={currentUserEmail ? `Conectado: ${currentUserEmail}` : 'Sincronizar en la nube'}
          >
            <Cloud className={`w-3.5 h-3.5 ${currentUserEmail ? 'text-emerald-500 dark:text-emerald-400' : 'text-slate-400'}`} />
            <span className="hidden sm:inline font-mono">
              {currentUserEmail ? currentUserEmail.split('@')[0] : 'Sincronizar'}
            </span>
            {currentUserEmail && (
              <span
                className={`h-1.5 w-1.5 rounded-full ${isAutoSaving ? 'bg-amber-400 animate-ping' : 'bg-emerald-500 dark:bg-emerald-400'}`}
              />
            )}
          </button>

          {/* Light / Dark Mode Toggle */}
          <button
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer shadow-xs"
            title={isDark ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          {/* PWA Install */}
          <PWAInstallButton />
        </div>
      </div>
    </header>
  );
};
