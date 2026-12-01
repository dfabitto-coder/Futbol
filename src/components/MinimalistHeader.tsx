/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  Bell,
  Cloud,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
} from 'lucide-react';
import { BankrollSettings } from '../types/football';
import { PWAInstallButton } from './PWAInstallButton';
import { useCurrency } from '../context/CurrencyContext';

interface MinimalistHeaderProps {
  bankroll: BankrollSettings;
  oddsApiRemainingCredits?: number | null;
  currentUserEmail?: string | null;
  onOpenFirebaseSync: () => void;
  onOpenNotifications?: () => void;
  notificationsEnabled?: boolean;
  notificationsTimesPerDay?: number;
  isAutoSaving?: boolean;
  onRefreshMatches: () => void;
  isRefreshing: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  evaluatedCount: number;
  onOpenMonteCarlo?: () => void;
}

export const MinimalistHeader: React.FC<MinimalistHeaderProps> = ({
  bankroll,
  oddsApiRemainingCredits,
  currentUserEmail,
  onOpenFirebaseSync,
  onOpenNotifications,
  notificationsEnabled,
  notificationsTimesPerDay,
  isAutoSaving,
  onRefreshMatches,
  isRefreshing,
  isDark,
  onToggleTheme,
  onOpenMonteCarlo,
}) => {
  const { currency, formatCurrency } = useCurrency();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold">
            <Activity className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-slate-900 dark:text-slate-100 text-base tracking-tight">
            Futbol
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300">
            <span className="text-emerald-600 dark:text-emerald-400">{currency}</span>
            <span>•</span>
            <span>{formatCurrency(bankroll.totalBankroll)}</span>
          </span>
          {oddsApiRemainingCredits !== null && oddsApiRemainingCredits !== undefined && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-400"
              title={`Créditos restantes de The Odds API: ${oddsApiRemainingCredits}`}
            >
              <span className={oddsApiRemainingCredits <= 50 ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'}>
                API
              </span>
              <span>{oddsApiRemainingCredits}</span>
            </span>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Telegram Cloud Notifications Modal Button */}
          {onOpenNotifications && (
            <button
              onClick={onOpenNotifications}
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 transition flex items-center gap-1.5 text-xs font-bold cursor-pointer shadow-xs"
              title="Configurar horarios de análisis y envío directo a Telegram"
            >
              <Bell className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Notificaciones</span>
              {notificationsEnabled && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-[10px] font-mono">
                  {notificationsTimesPerDay || 3}/día
                </span>
              )}
            </button>
          )}

          {/* Monte Carlo Simulator */}
          {onOpenMonteCarlo && (
            <button
              onClick={onOpenMonteCarlo}
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition flex items-center gap-1.5 text-xs font-medium cursor-pointer shadow-xs"
              title="Simulador Monte Carlo & Riesgo de Ruina"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden md:inline">Monte Carlo</span>
            </button>
          )}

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
