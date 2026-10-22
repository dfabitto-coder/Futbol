/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext } from 'react';
import {
  BetPick,
  EvaluatedMatch,
  LeagueId,
  Match,
  SearchProfile,
  SupportedMarketKey,
  ValueEdgeSignal,
} from '../types/football';

/**
 * Maps any specific BetPick to its parent SupportedMarketKey used in SearchProfile.selectedMarkets.
 */
export function mapPickToSupportedMarket(pick: BetPick | string): SupportedMarketKey {
  if (pick === '1' || pick === 'X' || pick === '2') return '1X2';
  if (pick === '1X' || pick === 'X2' || pick === '12') return 'DoubleChance';
  if (pick === 'Over1.5' || pick === 'Under1.5') return 'OverUnder15';
  if (pick === 'Over2.5' || pick === 'Under2.5') return 'OverUnder25';
  if (pick === 'Over3.5' || pick === 'Under3.5') return 'OverUnder35';
  if (pick === 'BTTS_Yes' || pick === 'BTTS_No') return 'BTTS';
  if (pick.startsWith('Corners_')) return 'Corners';
  if (pick.startsWith('Cards_')) return 'Cards';
  if (pick === 'DNB_1' || pick === 'DNB_2') return 'DNB';
  if (pick.startsWith('AH_')) return 'AsianHandicap';
  if (pick.startsWith('CleanSheet_')) return 'CleanSheet';
  if (pick === 'BTTS_Over2.5') return 'Combo';
  return '1X2';
}

/**
 * CORRECCIÓN 2 (BLOQUEO DE EMPATES ASIMÉTRICOS):
 * Regla de seguridad matemática en Dixon-Coles:
 * Si un equipo tiene más del 60% de probabilidad de ganar (homeProb > 0.60 o awayProb > 0.60),
 * o si el pick es un empate con cuota desproporcionada de claro no-favorito, elimina automáticamente el pick de "Empate".
 */
export function isAsymmetricDrawPick(
  pick: BetPick | string,
  homeProb: number,
  awayProb: number,
  selectionName?: string
): boolean {
  const selLower = (selectionName || '').trim().toLowerCase();
  const isDraw =
    pick === 'X' ||
    selLower === 'empate' ||
    selLower === 'empate (x)';

  if (!isDraw) return false;
  return homeProb > 0.60 || awayProb > 0.60;
}

/**
 * CORRECCIÓN 1 & 3 (VALIDADOR ESTRICTO DE FILTROS GLOBALES):
 * Verifica que una señal cumpla estrictamente con:
 * 1. Regla anti-empates asimétricos (ningún equipo > 60% prob de victoria cuando el pick es Empate)
 * 2. Cap de seguridad de Edge (<= +10.0% y no anómalo)
 * 3. Mercados activos seleccionados en Filtros (selectedMarkets)
 * 4. Rango de cuotas admisibles (minOdds <= bestOdds <= maxOdds)
 * 5. Probabilidad mínima configurada en Filtros (modelProb >= minProbability)
 * 6. Ventaja mínima configurada (edgePct >= minEdge en modo VALUE, y >= 0 en modo PROBABILITY)
 */
export function doesSignalPassGlobalFilters(
  signal: ValueEdgeSignal | undefined,
  match: Pick<Match, 'prediction'> & { leagueId?: LeagueId },
  profile?: SearchProfile
): boolean {
  if (!signal) return false;

  const homeProb = match.prediction?.homeProb ?? 0;
  const awayProb = match.prediction?.awayProb ?? 0;

  // 1. Bloqueo matemático de empates asimétricos (favorito > 60%)
  if (isAsymmetricDrawPick(signal.pick, homeProb, awayProb, signal.selectionName)) {
    return false;
  }

  // 2. Cap estricto de seguridad de Edge (+10.0% máximo)
  if (signal.isAnomalousEdge || signal.edgePct > 10.0 || signal.edgePct < 0) {
    return false;
  }

  if (!profile) return true;

  // 3. Mercados seleccionados (ej. solo Córners y Tarjetas)
  const marketKey = mapPickToSupportedMarket(signal.pick);
  if (
    Array.isArray(profile.selectedMarkets) &&
    profile.selectedMarkets.length > 0 &&
    !profile.selectedMarkets.includes(marketKey)
  ) {
    return false;
  }

  // 4. Rango estricto de cuotas (ej. 1.70 - 2.80)
  const minOdds = profile.minOdds ?? 1.20;
  const maxOdds = profile.maxOdds ?? 5.50;
  if (signal.bestOdds < minOdds - 1e-6 || signal.bestOdds > maxOdds + 1e-6) {
    return false;
  }

  // 5. Probabilidad mínima de acierto (ej. >= 60%)
  const minProbPct =
    profile.minProbability !== undefined
      ? profile.minProbability
      : profile.filterObjective === 'PROBABILITY'
      ? 60
      : 40;
  const minProbDecimal = minProbPct / 100;
  if (signal.modelProb < minProbDecimal - 1e-6) {
    return false;
  }

  // 6. Ventaja mínima (Edge %)
  const minEdge =
    profile.filterObjective === 'PROBABILITY'
      ? Math.min(profile.minEdge ?? 0, 1.0)
      : profile.minEdge ?? 0;
  if (signal.edgePct < minEdge - 1e-6) {
    return false;
  }

  return true;
}

/**
 * Verifica si un registro del Historial cumple estrictamente con los filtros globales y las reglas de seguridad.
 */
export function doesEvaluatedRecordPassGlobalFilters(
  rec: EvaluatedMatch,
  match: Match | undefined,
  profile?: SearchProfile
): boolean {
  if (!rec) return false;

  const homeProb = match?.prediction?.homeProb ?? 0;
  const awayProb = match?.prediction?.awayProb ?? 0;

  // Bloqueo de empates asimétricos (favorito > 60% o empate con cuota desproporcionada / prob < 35%)
  if (
    isAsymmetricDrawPick(rec.pick, homeProb, awayProb, rec.selectionName) ||
    ((rec.pick === 'X' || (rec.selectionName || '').toLowerCase().includes('empate')) &&
      (rec.odds > 3.8 || rec.modelProb < 0.35))
  ) {
    return false;
  }

  // Cap de Edge +10.0%
  if (rec.edgePct > 10.0 || rec.edgePct < 0) {
    return false;
  }

  if (!profile) return true;

  // Mercados seleccionados
  const marketKey = mapPickToSupportedMarket(rec.pick);
  if (
    Array.isArray(profile.selectedMarkets) &&
    profile.selectedMarkets.length > 0 &&
    !profile.selectedMarkets.includes(marketKey)
  ) {
    return false;
  }

  // Rango de cuotas
  const minOdds = profile.minOdds ?? 1.20;
  const maxOdds = profile.maxOdds ?? 5.50;
  if (rec.odds < minOdds - 1e-6 || rec.odds > maxOdds + 1e-6) {
    return false;
  }

  // Probabilidad mínima
  const minProbPct =
    profile.minProbability !== undefined
      ? profile.minProbability
      : profile.filterObjective === 'PROBABILITY'
      ? 60
      : 40;
  if (rec.modelProb < minProbPct / 100 - 1e-6) {
    return false;
  }

  // Edge mínimo
  const minEdge =
    profile.filterObjective === 'PROBABILITY'
      ? Math.min(profile.minEdge ?? 0, 1.0)
      : profile.minEdge ?? 0;
  if (rec.edgePct < minEdge - 1e-6) {
    return false;
  }

  return true;
}

/**
 * Devuelve todas las señales de un partido que pasan los filtros globales, ordenadas según el criterio activo.
 */
export function getFilteredMatchSignals(
  match: Match,
  profile?: SearchProfile
): ValueEdgeSignal[] {
  const valid = (match.prediction?.allSignals || []).filter((sig) =>
    doesSignalPassGlobalFilters(sig, match, profile)
  );

  const objective = profile?.filterObjective || 'VALUE';
  return [...valid].sort((a, b) => {
    if (objective === 'PROBABILITY') {
      if (b.modelProb !== a.modelProb) return b.modelProb - a.modelProb;
      return b.edgePct - a.edgePct;
    }
    if (a.isDoubleSignal && !b.isDoubleSignal) return -1;
    if (!a.isDoubleSignal && b.isDoubleSignal) return 1;
    return b.edgePct - a.edgePct;
  });
}

interface FilterContextValue {
  activeProfile: SearchProfile;
  profiles: SearchProfile[];
  onSelectProfile: (profile: SearchProfile) => void;
  onSaveProfile: (profile: SearchProfile) => void;
  onDeleteProfile: (profileId: string) => void;
  doesSignalPassFilters: (signal: ValueEdgeSignal | undefined, match: Match) => boolean;
  getMatchFilteredSignals: (match: Match) => ValueEdgeSignal[];
}

const FilterContext = createContext<FilterContextValue | undefined>(undefined);

export const FilterProvider: React.FC<{
  activeProfile: SearchProfile;
  profiles: SearchProfile[];
  onSelectProfile: (profile: SearchProfile) => void;
  onSaveProfile: (profile: SearchProfile) => void;
  onDeleteProfile: (profileId: string) => void;
  children: React.ReactNode;
}> = ({
  activeProfile,
  profiles,
  onSelectProfile,
  onSaveProfile,
  onDeleteProfile,
  children,
}) => {
  const value: FilterContextValue = {
    activeProfile,
    profiles,
    onSelectProfile,
    onSaveProfile,
    onDeleteProfile,
    doesSignalPassFilters: (signal, match) =>
      doesSignalPassGlobalFilters(signal, match, activeProfile),
    getMatchFilteredSignals: (match) =>
      getFilteredMatchSignals(match, activeProfile),
  };

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
};

export function useFilterContext(): FilterContextValue | undefined {
  return useContext(FilterContext);
}
