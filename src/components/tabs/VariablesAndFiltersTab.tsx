/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Check,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AuditLogEntry,
  LeagueId,
  ModelWeights,
  SearchProfile,
  SupportedMarketKey,
} from '../../types/football';
import { LEAGUES_DATA } from '../LeagueFilter';

interface VariablesAndFiltersTabProps {
  activeProfile: SearchProfile;
  profiles: SearchProfile[];
  onSelectProfile: (profile: SearchProfile) => void;
  onSaveProfile: (profile: SearchProfile) => void;
  onDeleteProfile: (profileId: string) => void;
  onUpdateWeights: (weights: ModelWeights) => void;
  onLogAudit: (entry: AuditLogEntry) => void;
}

export const VariablesAndFiltersTab: React.FC<VariablesAndFiltersTabProps> = ({
  activeProfile,
  profiles,
  onSelectProfile,
  onSaveProfile,
  onLogAudit,
}) => {
  const [profileForm, setProfileForm] = useState<SearchProfile>({ ...activeProfile });
  const [feedback, setFeedback] = useState<string>('');

  const updateField = (field: keyof SearchProfile, value: any) => {
    const oldVal = profileForm[field];
    const updated = { ...profileForm, [field]: value, updatedAt: new Date().toISOString() };
    setProfileForm(updated);
    onSaveProfile(updated);

    onLogAudit({
      id: `audit_man_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actor: 'USUARIO',
      action: 'AJUSTE_PARAMETRO_BUSQUEDA',
      parameter: String(field),
      oldValue: typeof oldVal === 'object' ? JSON.stringify(oldVal) : String(oldVal),
      newValue: typeof value === 'object' ? JSON.stringify(value) : String(value),
      detail: `Modificación de ${String(field)}.`,
      impact: 'Recálculo de cuotas y Top valor.',
    });
  };

  const toggleMarket = (marketKey: SupportedMarketKey) => {
    const current = profileForm.selectedMarkets || ['1X2', 'DoubleChance', 'OverUnder25', 'BTTS'];
    const exists = current.includes(marketKey);
    let updatedMarkets: SupportedMarketKey[];

    if (exists) {
      if (current.length === 1) return;
      updatedMarkets = current.filter((m) => m !== marketKey);
    } else {
      updatedMarkets = [...current, marketKey];
    }

    updateField('selectedMarkets', updatedMarkets);
  };

  const toggleLeague = (leagueId: LeagueId) => {
    const current = profileForm.selectedLeagues || [];
    const exists = current.includes(leagueId);
    let updatedLeagues: LeagueId[];

    if (exists) {
      if (current.length === 1) return;
      updatedLeagues = current.filter((l) => l !== leagueId);
    } else {
      updatedLeagues = [...current, leagueId];
    }

    updateField('selectedLeagues', updatedLeagues);
  };

  const handleResetDefaults = () => {
    const defProf: SearchProfile = {
      ...profileForm,
      minEdge: 3.5,
      minConfidence: 60,
      minOdds: 1.25,
      maxOdds: 5.5,
      top5Count: 5,
      selectedMarkets: ['1X2', 'DoubleChance', 'OverUnder25', 'BTTS'],
      selectedLeagues: ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'uefa.champions'],
      updatedAt: new Date().toISOString(),
    };
    setProfileForm(defProf);
    onSaveProfile(defProf);
    setFeedback('Filtros restablecidos.');
    setTimeout(() => setFeedback(''), 2000);
  };

  const marketOptions: Array<{ key: SupportedMarketKey; label: string }> = [
    { key: '1X2', label: '1X2 (Ganador)' },
    { key: 'DoubleChance', label: 'Doble Oportunidad' },
    { key: 'OverUnder25', label: 'Over / Under 2.5' },
    { key: 'BTTS', label: 'Ambos Marcan' },
    { key: 'OverUnder15', label: 'Más/Menos 1.5' },
    { key: 'OverUnder35', label: 'Más/Menos 3.5' },
    { key: 'DNB', label: 'Empate No Apuesta' },
    { key: 'AsianHandicap', label: 'Hándicap Asiático' },
    { key: 'CleanSheet', label: 'Portería a Cero' },
    { key: 'Combo', label: 'Combo BTTS + Over' },
  ];

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      {/* Top Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          <span>Filtros y Búsqueda</span>
        </h2>

        <div className="flex items-center gap-2">
          {feedback && <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{feedback}</span>}
          <button
            onClick={handleResetDefaults}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs cursor-pointer transition shadow-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>
        </div>
      </div>

      {/* Profile quick buttons */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {profiles.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              onSelectProfile(p);
              setProfileForm({ ...p });
            }}
            className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
              profileForm.id === p.id
                ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* Thresholds */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Min Edge */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2 shadow-xs">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Ventaja Mínima (Edge)</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">+{profileForm.minEdge}%</span>
          </div>
          <input
            type="range"
            min="1.0"
            max="12.0"
            step="0.5"
            value={profileForm.minEdge}
            onChange={(e) => updateField('minEdge', parseFloat(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </div>

        {/* Odds range */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2 shadow-xs">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Rango de Cuotas</span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-200">
              @{profileForm.minOdds || 1.25} — @{profileForm.maxOdds || 5.5}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="1.05"
              max="3.0"
              step="0.05"
              value={profileForm.minOdds || 1.25}
              onChange={(e) => updateField('minOdds', parseFloat(e.target.value))}
              className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white"
              placeholder="Mín"
            />
            <input
              type="number"
              min="2.0"
              max="15.0"
              step="0.5"
              value={profileForm.maxOdds || 5.5}
              onChange={(e) => updateField('maxOdds', parseFloat(e.target.value))}
              className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white"
              placeholder="Máx"
            />
          </div>
        </div>
      </div>

      {/* Active Markets */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2.5 shadow-xs">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Mercados a Monitorear</span>
        <div className="flex flex-wrap gap-1.5">
          {marketOptions.map((mkt) => {
            const isSelected = (profileForm.selectedMarkets || []).includes(mkt.key);

            return (
              <button
                key={mkt.key}
                onClick={() => toggleMarket(mkt.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold'
                    : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                <span>{mkt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Leagues */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2.5 shadow-xs">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Ligas Seleccionadas</span>
        <div className="flex flex-wrap gap-1.5">
          {LEAGUES_DATA.filter((lg) => lg.id !== 'all').map((lg) => {
            const isIncluded = (profileForm.selectedLeagues || []).includes(lg.id as LeagueId);

            return (
              <button
                key={lg.id}
                onClick={() => toggleLeague(lg.id as LeagueId)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                  isIncluded
                    ? 'bg-slate-900 dark:bg-slate-800 text-white font-semibold shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
                }`}
              >
                <span>{lg.flag}</span>
                <span>{lg.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
