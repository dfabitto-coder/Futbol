/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  CheckCircle2,
  Cloud,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { BankrollSettings, ValidationRecord } from '../types/football';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderUser {
  email?: string | null;
  photoURL?: string | null;
}

interface HeaderProps {
  bankroll: BankrollSettings;
  records: ValidationRecord[];
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  onOpenCloudSync: () => void;
  onOpenFirebaseSync: () => void;
  currentUser: HeaderUser | null;
  isAutoSaving?: boolean;
  onAutoValidate: () => void;
  isValidating: boolean;
  onRefreshMatches: () => void;
  isRefreshing: boolean;
  cacheTime?: number;
}

export const Header: React.FC<HeaderProps> = ({
  bankroll,
  records,
  isDark,
  onToggleTheme,
  onOpenSettings,
  onOpenHistory,
  onOpenCloudSync,
  onOpenFirebaseSync,
  currentUser,
  isAutoSaving,
  onAutoValidate,
  isValidating,
  onRefreshMatches,
  isRefreshing,
}) => {
  // Compute settled performance stats
  const settled = records.filter((r) => r.status === 'acertado' || r.status === 'fallido');
  const won = records.filter((r) => r.status === 'acertado');
  const winRate = settled.length > 0 ? (won.length / settled.length) * 100 : 0;
  const netProfit = settled.reduce((acc, curr) => acc + (curr.profitOrLoss || 0), 0);
  const pendingCount = records.filter((r) => r.status === 'pendiente').length;

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Logo & Title */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <div className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-700 shadow-lg shadow-emerald-500/25 border border-emerald-400/40">
            <Activity className="w-5 h-5 sm:w-6 sm:h-6 text-slate-950 font-black" />
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border border-slate-950"></span>
            </span>
          </div>

          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base sm:text-lg font-black tracking-tight text-white">
                KVANT<span className="text-emerald-400">BET</span>
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase tracking-widest hidden xs:inline">
                PRO 1/4 KELLY
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden md:block">
              Terminal Cuantitativo & Value Betting · Benchmark Pinnacle
            </p>
          </div>
        </div>

        {/* Bankroll & Performance Stats pill */}
        <div className="hidden lg:flex items-center gap-3 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5 shadow-inner">
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-slate-400">Banca:</span>
            <span className="font-bold text-white tracking-wide">
              {bankroll.totalBankroll.toLocaleString()} {bankroll.currency}
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800" />

          <div className="flex items-center gap-1.5 text-xs">
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-slate-400">P/L:</span>
            <span
              className={`font-bold font-mono ${
                netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {netProfit >= 0 ? '+' : ''}
              {netProfit.toFixed(1)} {bankroll.currency}
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800" />

          <div className="flex items-center gap-1 text-xs">
            <span className="text-slate-400">Win Rate:</span>
            <span className="font-semibold text-slate-200">
              {winRate.toFixed(0)}% ({won.length}/{settled.length})
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Refresh ESPN & Odds button */}
          <button
            onClick={onRefreshMatches}
            disabled={isRefreshing}
            className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition flex items-center gap-1.5 text-xs"
            title="Refrescar partidos y cuotas ESPN"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : ''}`} />
            <span className="hidden sm:inline">Refrescar</span>
          </button>

          {/* Auto-Validate Button */}
          <button
            onClick={onAutoValidate}
            disabled={isValidating}
            className="relative px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 transition flex items-center gap-1.5 text-xs font-semibold"
            title="Auto-validar pronósticos con resultados oficiales ESPN"
          >
            <CheckCircle2 className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Auto-Validar</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-bold">
                {pendingCount}
              </span>
            )}
          </button>

          {/* Firebase Auto-Sync Button */}
          <button
            onClick={onOpenFirebaseSync}
            className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border transition flex items-center gap-1.5 text-xs font-semibold ${
              currentUser
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/40'
                : 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-sky-400 hover:text-sky-300 shadow-sm'
            }`}
            title={
              currentUser
                ? `Sincronizado con Firebase: ${currentUser.email}`
                : 'Iniciar sesión con correo para auto-guardado en Firebase'
            }
          >
            {currentUser?.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt=""
                className="w-4 h-4 rounded-full border border-emerald-400 shrink-0"
              />
            ) : (
              <Cloud className={`w-3.5 h-3.5 ${currentUser ? 'text-emerald-400' : 'text-sky-400 animate-pulse'}`} />
            )}
            <span className="hidden sm:inline truncate max-w-[120px] font-mono">
              {currentUser ? currentUser.email?.split('@')[0] : 'Sincronizar'}
            </span>
            {currentUser && (
              <span
                className={`h-2 w-2 rounded-full ${
                  isAutoSaving ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'
                }`}
                title={isAutoSaving ? 'Guardando en Firebase...' : 'Al día'}
              />
            )}
          </button>

          {/* Historial & P/L Modal Trigger */}
          <button
            onClick={onOpenHistory}
            className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition flex items-center gap-1.5 text-xs"
            title="Historial de apuestas y calibración"
          >
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">Historial</span>
          </button>

          {/* Settings */}
          <button
            onClick={onOpenSettings}
            className="p-2 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition"
            title="Ajustes de banca, The Odds API y modelo"
          >
            <Settings className="w-4 h-4 text-slate-300" />
          </button>

          {/* Theme Switcher */}
          <button
            onClick={onToggleTheme}
            className="p-2 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition"
            title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-300" />}
          </button>

          {/* PWA Install Button */}
          <PWAInstallButton />
        </div>
      </div>
    </header>
  );
};
