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

export type MarketCategory = '1X2' | 'GOLES' | 'CORNERS' | 'TARJETAS' | 'HANDICAP' | 'OTRO';

/**
 * Clasificador único y compartido de categoría de mercado para evaluador, historial y selector de Telegram.
 */
export function classifyMarketCategory(
  pick: BetPick | string,
  selectionName?: string
): MarketCategory {
  const pickLower = (pick || '').trim().toLowerCase();
  const selLower = (selectionName || '').trim().toLowerCase();

  if (
    selLower.includes('tarjeta') ||
    pickLower.startsWith('cards_') ||
    pickLower.includes('card')
  ) {
    return 'TARJETAS';
  }
  if (
    selLower.includes('córner') ||
    selLower.includes('corner') ||
    pickLower.startsWith('corners_') ||
    pickLower.includes('corner')
  ) {
    return 'CORNERS';
  }
  if (
    pickLower.startsWith('btts') ||
    selLower.includes('ambos marcan') ||
    pickLower.startsWith('over') ||
    pickLower.startsWith('under') ||
    selLower.includes('goles') ||
    pickLower.startsWith('cleansheet_') ||
    selLower.includes('portería a cero')
  ) {
    return 'GOLES';
  }
  if (
    pickLower.startsWith('ah_') ||
    selLower.includes('hándicap') ||
    selLower.includes('handicap') ||
    selLower.includes('-0.5') ||
    selLower.includes('+0.5') ||
    selLower.includes('-1.5') ||
    selLower.includes('+1.5')
  ) {
    return 'HANDICAP';
  }
  if (
    ['1', 'x', '2', '1x', 'x2', '12', 'dnb_1', 'dnb_2'].includes(pickLower) ||
    selLower.includes('empate') ||
    selLower.includes('dnb') ||
    selLower.includes('1x') ||
    selLower.includes('x2') ||
    selLower.includes('12') ||
    selLower.includes('(1)') ||
    selLower.includes('(2)')
  ) {
    return '1X2';
  }

  return 'OTRO';
}

/**
 * DEDUPLICACIÓN DE RIESGOS EQUIVALENTES (Punto 3):
 * Si en un mismo partido existen mercados que representan exactamente el mismo riesgo matemático:
 * - "X2" (Empate o Visitante) y "AH +0.5 Visitante" ('AH_+0.5_Away')
 * - "1" (Local) y "AH -0.5 Local" ('AH_-0.5_Home')
 * conserva ÚNICAMENTE uno: el que tenga la mejor cuota (bestOdds), o mayor Edge en caso de empate.
 */
export function getRiskEquivalenceKey(pick: BetPick | string): string {
  if (pick === 'X2' || pick === 'AH_+0.5_Away') return 'EQUIV_AWAY_OR_DRAW_PLUS_05';
  if (pick === '1' || pick === 'AH_-0.5_Home') return 'EQUIV_HOME_WIN_MINUS_05';
  return pick;
}

export function deduplicateCorrelatedSignals(signals: ValueEdgeSignal[]): ValueEdgeSignal[] {
  const bestByRiskGroup = new Map<string, ValueEdgeSignal>();

  for (const sig of signals) {
    const groupKey = getRiskEquivalenceKey(sig.pick);
    const existing = bestByRiskGroup.get(groupKey);
    if (!existing) {
      bestByRiskGroup.set(groupKey, sig);
    } else {
      // Conservar estrictamente el de mejor cuota (o mayor edgePct si las cuotas son idénticas)
      if (
        sig.bestOdds > existing.bestOdds + 1e-6 ||
        (Math.abs(sig.bestOdds - existing.bestOdds) <= 1e-6 && sig.edgePct > existing.edgePct)
      ) {
        bestByRiskGroup.set(groupKey, sig);
      }
    }
  }

  return Array.from(bestByRiskGroup.values());
}

/**
 * BLOQUEO DE EMPATES ASIMÉTRICOS:
 * Si un equipo tiene más del 60% de probabilidad de ganar (homeProb > 0.60 o awayProb > 0.60),
 * elimina automáticamente el pick de "Empate".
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
 * Checks whether a pick's market category is enabled in profile.selectedMarkets.
 * Handles composite/equivalent markets (e.g., DoubleChance is enabled if DoubleChance, 1X2, or AsianHandicap is active).
 */
export function isMarketEnabledInProfile(
  pick: BetPick | string,
  selectedMarkets?: SupportedMarketKey[]
): boolean {
  if (!Array.isArray(selectedMarkets) || selectedMarkets.length === 0) return true;

  const marketKey = mapPickToSupportedMarket(pick);
  if (selectedMarkets.includes(marketKey)) return true;

  // Since VariablesAndFiltersTab groups 1X2 / DoubleChance / AsianHandicap (+0.5),
  // allow DoubleChance (1X, X2, 12) and DNB when 1X2 or AsianHandicap is selected:
  if (marketKey === 'DoubleChance' || marketKey === 'DNB') {
    return selectedMarkets.includes('1X2') || selectedMarkets.includes('AsianHandicap');
  }

  return false;
}

/**
 * VALIDADOR ESTRICTO DE FILTROS GLOBALES:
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
  if (typeof signal.bestOdds !== 'number' || !Number.isFinite(signal.bestOdds) || signal.bestOdds <= 1.01) {
    return false;
  }
  if (!signal.bookmaker || !signal.bookmaker.trim()) {
    return false;
  }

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
  if (!isMarketEnabledInProfile(signal.pick, profile.selectedMarkets)) {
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

  const hasRealOdds = typeof rec.odds === 'number' && Number.isFinite(rec.odds) && rec.odds > 1.01;
  const homeProb = match?.prediction?.homeProb ?? 0;
  const awayProb = match?.prediction?.awayProb ?? 0;

  // Bloqueo de empates asimétricos (favorito > 60% o empate con cuota desproporcionada / prob < 35%)
  if (
    isAsymmetricDrawPick(rec.pick, homeProb, awayProb, rec.selectionName) ||
    ((rec.pick === 'X' || (rec.selectionName || '').toLowerCase().includes('empate')) &&
      ((hasRealOdds && (rec.odds as number) > 3.8) || rec.modelProb < 0.35))
  ) {
    return false;
  }

  // Cap de Edge +10.0% (solo si hay cuota real y edge calculado)
  if (hasRealOdds && typeof rec.edgePct === 'number' && (rec.edgePct > 10.0 || rec.edgePct < 0)) {
    return false;
  }

  if (!profile) return true;

  // Mercados seleccionados
  if (!isMarketEnabledInProfile(rec.pick, profile.selectedMarkets)) {
    return false;
  }

  // Rango de cuotas (solo aplica si hay cuota real)
  if (hasRealOdds) {
    const minOdds = profile.minOdds ?? 1.20;
    const maxOdds = profile.maxOdds ?? 5.50;
    if ((rec.odds as number) < minOdds - 1e-6 || (rec.odds as number) > maxOdds + 1e-6) {
      return false;
    }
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

  // Edge mínimo (solo si hay cuota real y edge)
  if (hasRealOdds && typeof rec.edgePct === 'number') {
    const minEdge =
      profile.filterObjective === 'PROBABILITY'
        ? Math.min(profile.minEdge ?? 0, 1.0)
        : profile.minEdge ?? 0;
    if (rec.edgePct < minEdge - 1e-6) {
      return false;
    }
  }

  return true;
}

export interface DynamicTrafficLightInfo {
  status: 'APOSTAR' | 'DUDOSO' | 'NO_APOSTAR';
  label: 'APOSTAR' | 'DUDOSO' | 'NO APOSTAR';
  dotEmoji: '🟢' | '🟡' | '🔴';
  fairOdds: string;
}

/**
 * Calcula dinámicamente el estado del semáforo leyendo el `minEdge` del Estado Global de Filtros (FilterContext):
 * 1. 🟢 VERDE "APOSTAR": Edge >= (minEdge + 1.5%)
 * 2. 🟡 AMARILLO "DUDOSO": Edge >= minEdge y < (minEdge + 1.5%)
 * 3. 🔴 ROJO "NO APOSTAR": Edge < minEdge (o si supera el cap de seguridad de +10%)
 */
export function getDynamicTrafficLight(
  edgePct: number,
  modelProb: number,
  minEdge: number,
  isAnomalousEdge?: boolean
): DynamicTrafficLightInfo {
  const safeProb = modelProb > 0.01 ? modelProb : 0.01;
  const fairOdds = (1 / safeProb).toFixed(2);
  const effectiveMinEdge = Number.isFinite(minEdge) ? minEdge : 2.5;
  const greenThreshold = effectiveMinEdge + 1.5;

  if (isAnomalousEdge || edgePct > 10.0 || edgePct < effectiveMinEdge - 1e-6) {
    return {
      status: 'NO_APOSTAR',
      label: 'NO APOSTAR',
      dotEmoji: '🔴',
      fairOdds,
    };
  }

  if (edgePct >= greenThreshold - 1e-6) {
    return {
      status: 'APOSTAR',
      label: 'APOSTAR',
      dotEmoji: '🟢',
      fairOdds,
    };
  }

  return {
    status: 'DUDOSO',
    label: 'DUDOSO',
    dotEmoji: '🟡',
    fairOdds,
  };
}

/**
 * Devuelve todas las señales de un partido que pasan los filtros globales,
 * DEDUPLICADAS (ej. entre X2 y AH +0.5 Visitante solo queda el de mejor cuota)
 * y ordenadas ESTRICTAMENTE de mayor a menor Edge real (o mayor a menor Probabilidad si el modo es PROBABILITY).
 */
export function getFilteredMatchSignals(
  match: Match,
  profile?: SearchProfile
): ValueEdgeSignal[] {
  const valid = (match.prediction?.allSignals || []).filter((sig) =>
    doesSignalPassGlobalFilters(sig, match, profile)
  );

  // Deduplicar riesgos idénticos (ej. X2 vs AH +0.5 Visitante, 1 vs AH -0.5 Local) conservando la mejor cuota
  const deduplicated = deduplicateCorrelatedSignals(valid);

  const objective = profile?.filterObjective || 'VALUE';
  return [...deduplicated].sort((a, b) => {
    if (objective === 'PROBABILITY') {
      if (b.modelProb !== a.modelProb) return b.modelProb - a.modelProb;
      return b.edgePct - a.edgePct;
    }
    // Punto 1 & 2: Ordenar ESTRICTAMENTE por el Edge real más alto de mayor a menor
    if (b.edgePct !== a.edgePct) return b.edgePct - a.edgePct;
    return b.bestOdds - a.bestOdds;
  });
}

interface FilterContextValue {
  activeProfile: SearchProfile;
  minEdge: number;
  profiles: SearchProfile[];
  onSelectProfile: (profile: SearchProfile) => void;
  onSaveProfile: (profile: SearchProfile) => void;
  onDeleteProfile: (profileId: string) => void;
  doesSignalPassFilters: (signal: ValueEdgeSignal | undefined, match: Match) => boolean;
  getMatchFilteredSignals: (match: Match) => ValueEdgeSignal[];
  getSignalTrafficLight: (signal: ValueEdgeSignal) => DynamicTrafficLightInfo;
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
  const minEdge = activeProfile?.minEdge ?? 2.5;

  const value: FilterContextValue = {
    activeProfile,
    minEdge,
    profiles,
    onSelectProfile,
    onSaveProfile,
    onDeleteProfile,
    doesSignalPassFilters: (signal, match) =>
      doesSignalPassGlobalFilters(signal, match, activeProfile),
    getMatchFilteredSignals: (match) =>
      getFilteredMatchSignals(match, activeProfile),
    getSignalTrafficLight: (signal) =>
      getDynamicTrafficLight(
        signal.edgePct,
        signal.modelProb,
        minEdge,
        signal.isAnomalousEdge
      ),
  };

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
};

export function useFilterContext(): FilterContextValue | undefined {
  return useContext(FilterContext);
}

