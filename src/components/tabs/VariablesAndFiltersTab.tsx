/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Check,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Sparkles,
  TrendingUp,
  Percent,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  AuditLogEntry,
  FilterObjective,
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

  // Sync state whenever activeProfile is modified externally
  useEffect(() => {
    setProfileForm({ ...activeProfile });
  }, [activeProfile]);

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
      impact: 'Recálculo dinámico de pronósticos y filtros.',
    });
  };

  const handleSelectObjective = (objective: FilterObjective) => {
    const isProb = objective === 'PROBABILITY';
    const updated: SearchProfile = {
      ...profileForm,
      filterObjective: objective,
      // If switching to probability mode and minProbability wasn't set, default to 60%
      minProbability: isProb ? (profileForm.minProbability || 60) : profileForm.minProbability,
      // Adjust minEdge default for probability mode if user wants softer edge constraint
      minEdge: isProb && profileForm.minEdge > 2.0 ? 1.0 : profileForm.minEdge,
      updatedAt: new Date().toISOString(),
    };
    setProfileForm(updated);
    onSaveProfile(updated);
    setFeedback(isProb ? 'Modo: Mayor Probabilidad activado' : 'Modo: Puro Valor de Mercado activado');
    setTimeout(() => setFeedback(''), 2500);

    onLogAudit({
      id: `audit_mode_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actor: 'USUARIO',
      action: 'CAMBIO_CRITERIO_BUSQUEDA',
      parameter: 'filterObjective',
      oldValue: profileForm.filterObjective || 'VALUE',
      newValue: objective,
      detail: `Criterio de búsqueda cambiado a ${objective === 'PROBABILITY' ? 'Mayor Probabilidad de Acertar' : 'Puro Valor de Mercado (EV)'}`,
      impact: 'Reordenamiento de partidos y señales en vivo.',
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
    const isProb = profileForm.filterObjective === 'PROBABILITY';
    const defProf: SearchProfile = {
      ...profileForm,
      filterObjective: profileForm.filterObjective || 'VALUE',
      minEdge: isProb ? 1.0 : 3.5,
      minProbability: isProb ? 60 : 40,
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
    setFeedback('Filtros restablecidos a valores óptimos.');
    setTimeout(() => setFeedback(''), 2500);
  };

  const currentObjective: FilterObjective = profileForm.filterObjective || 'VALUE';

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
          <span>Filtros y Criterios de Búsqueda</span>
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

      {/* Selector Principal: Por Puro Valor vs Mayor Probabilidad */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Criterio de Búsqueda Principal
            </span>
          </div>
          <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 w-fit">
            {currentObjective === 'PROBABILITY'
              ? '🎯 Filtro: Mayor Probabilidad de Acierto'
              : '💎 Filtro: Puro Valor de Mercado (EV+)'}
          </span>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Elige si prefieres que el algoritmo busque partidos priorizando el <strong>valor matemático puro</strong> (diferencia de cuotas y valor esperado a largo plazo) o por <strong>mayor probabilidad de acertar</strong> (pronósticos con más alto porcentaje de éxito estimado).
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Opción 1: Puro Valor de Mercado */}
          <button
            type="button"
            onClick={() => handleSelectObjective('VALUE')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between relative group ${
              currentObjective === 'VALUE'
                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 ring-2 ring-emerald-500/30 dark:ring-emerald-500/20'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="text-base">💎</span>
                  <span>Puro Valor de Mercado</span>
                </span>
                {currentObjective === 'VALUE' ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white flex items-center gap-1">
                    <Check className="w-3 h-3" /> Activo
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 font-medium">Seleccionar</span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                Detecta partidos donde la cuota ofrecida en las casas supera el precio real calculado por el modelo (Edge %, cuotas desmargenadas de Pinnacle y EV positivo).
              </p>
            </div>

            <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-[10px]">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Objetivo: Ventaja matemática EV+
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono">
                Min Edge: +{profileForm.minEdge}%
              </span>
            </div>
          </button>

          {/* Opción 2: Mayor Probabilidad de Acertar */}
          <button
            type="button"
            onClick={() => handleSelectObjective('PROBABILITY')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between relative group ${
              currentObjective === 'PROBABILITY'
                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 ring-2 ring-emerald-500/30 dark:ring-emerald-500/20'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="text-base">🎯</span>
                  <span>Mayor Probabilidad de Acertar</span>
                </span>
                {currentObjective === 'PROBABILITY' ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white flex items-center gap-1">
                    <Check className="w-3 h-3" /> Activo
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 font-medium">Seleccionar</span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                Busca y prioriza pronósticos con la probabilidad matemática de victoria o acierto más alta (favoritos sólidos, dobles oportunidades seguras y picks de máxima certeza).
              </p>
            </div>

            <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-[10px]">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Objetivo: Máxima tasa de acierto (Win Rate)
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono">
                Min Prob: {profileForm.minProbability || 60}%
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Thresholds & Sliders (Modificables en ambos modos) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Slider 1: Probabilidad Mínima de Acierto */}
        <div className={`p-3.5 rounded-xl border bg-white dark:bg-slate-900/50 space-y-2 shadow-xs transition ${
          currentObjective === 'PROBABILITY'
            ? 'border-emerald-300 dark:border-emerald-500/40 ring-1 ring-emerald-500/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <span>🎯</span>
              <span>Probabilidad Mínima de Acierto</span>
            </span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {profileForm.minProbability || (currentObjective === 'PROBABILITY' ? 60 : 40)}%
            </span>
          </div>
          <input
            type="range"
            min="35"
            max="85"
            step="1"
            value={profileForm.minProbability || (currentObjective === 'PROBABILITY' ? 60 : 40)}
            onChange={(e) => updateField('minProbability', parseInt(e.target.value, 10))}
            className="w-full accent-emerald-500 cursor-pointer"
          />
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span>35% (Abierto)</span>
            <span>60% (Recomendado)</span>
            <span>85% (Alta Certeza)</span>
          </div>
        </div>

        {/* Slider 2: Ventaja Mínima (Edge %) */}
        <div className={`p-3.5 rounded-xl border bg-white dark:bg-slate-900/50 space-y-2 shadow-xs transition ${
          currentObjective === 'VALUE'
            ? 'border-emerald-300 dark:border-emerald-500/40 ring-1 ring-emerald-500/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <span>💎</span>
              <span>Ventaja Mínima en Cuota (Edge)</span>
            </span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              +{profileForm.minEdge.toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min="0.0"
            max="12.0"
            step="0.5"
            value={profileForm.minEdge}
            onChange={(e) => updateField('minEdge', parseFloat(e.target.value))}
            className="w-full accent-emerald-500 cursor-pointer"
          />
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span>0.0% (Sin filtro edge)</span>
            <span>+3.5% (Estándar)</span>
            <span>+12.0% (Alto Valor)</span>
          </div>
        </div>

        {/* Odds range */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2 shadow-xs sm:col-span-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Rango de Cuotas Admisibles</span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-200">
              @{profileForm.minOdds || 1.25} — @{profileForm.maxOdds || 5.5}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 block mb-1">Cuota Mínima</label>
              <input
                type="number"
                min="1.05"
                max="3.0"
                step="0.05"
                value={profileForm.minOdds || 1.25}
                onChange={(e) => updateField('minOdds', parseFloat(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white"
                placeholder="Mín"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 block mb-1">Cuota Máxima</label>
              <input
                type="number"
                min="1.5"
                max="20.0"
                step="0.5"
                value={profileForm.maxOdds || 5.5}
                onChange={(e) => updateField('maxOdds', parseFloat(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-white"
                placeholder="Máx"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Active Markets */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2.5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Mercados a Monitorear</span>
          <span className="text-[11px] font-mono text-slate-400">
            {(profileForm.selectedMarkets || []).length} activos
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {marketOptions.map((mkt) => {
            const isSelected = (profileForm.selectedMarkets || []).includes(mkt.key);

            return (
              <button
                key={mkt.key}
                type="button"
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
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Ligas Seleccionadas</span>
          <span className="text-[11px] font-mono text-slate-400">
            {(profileForm.selectedLeagues || []).length} ligas
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {LEAGUES_DATA.filter((lg) => lg.id !== 'all').map((lg) => {
            const isIncluded = (profileForm.selectedLeagues || []).includes(lg.id as LeagueId);

            return (
              <button
                key={lg.id}
                type="button"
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
