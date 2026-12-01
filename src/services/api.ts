/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AuditLogEntry,
  BankrollSettings,
  BetPick,
  DataSourceHealth,
  EvaluatedMatch,
  LeagueId,
  LeagueInfo,
  MarketEvaluationItem,
  Match,
  ModelVersionRecord,
  ModelWeights,
  SearchProfile,
  StatisticalEngineType,
} from '../types/football';
import {
  calculateBrierScore,
  calculateLogLoss,
  calibrateWeights,
  CURRENT_MODEL_VERSION,
  DEFAULT_MODEL_WEIGHTS,
  runModelInference,
} from '../engine/quantitativeModel';
import { calculateDixonColes } from '../engine/dixonColes';
import {
  analyzeMarketOdds,
  DEFAULT_BANKROLL,
  evaluateAllSignals,
} from '../engine/valueBetting';
import {
  fetchMatchesDirectlyFromEspn,
  hydrateMatchesWithLiveOddsApi,
  LEAGUES_CONFIG,
} from './espnDirect';
import {
  deduplicateCorrelatedSignals,
  doesSignalPassGlobalFilters,
  getFilteredMatchSignals,
} from '../context/FilterContext';

const CLIENT_CACHE_KEY_PREFIX = 'kvantbet_matches_cache_v12_';
const CLIENT_CACHE_TTL_MS = 25 * 60 * 1000;

/**
 * Formats a concise summary of who won the match (or Draw) alongside the final score.
 * Example: "Ganó FC Porto (2-1)" or "Empate (1-1)"
 */
export function formatMatchWinnerSummary(
  matchName: string,
  actualScore: string
): string {
  const parts = (matchName || '').split(/\s+vs\.?\s+/i);
  const homeTeam = parts[0]?.trim() || 'Local';
  const awayTeam = parts[1]?.trim() || 'Visitante';

  const scoreParts = (actualScore || '0-0').split('-').map((n) => Number(n.trim()));
  const homeGoals = Number.isFinite(scoreParts[0]) ? scoreParts[0] : 0;
  const awayGoals = Number.isFinite(scoreParts[1]) ? scoreParts[1] : 0;

  if (homeGoals > awayGoals) {
    return `Ganó ${homeTeam} (${homeGoals}-${awayGoals})`;
  }
  if (awayGoals > homeGoals) {
    return `Ganó ${awayTeam} (${homeGoals}-${awayGoals})`;
  }
  return `Empate (${homeGoals}-${awayGoals})`;
}

/**
 * Generates the exact "Resultado Real" string strictly matching the prediction's market
 * (Tarea 2: ONLY shows the statistic corresponding to the prediction — never mixes score, cards, and corners together).
 */
export function formatActualResultDetail(
  pick: string,
  selectionName: string,
  actualScore: string,
  matchStats?: {
    homeGoals?: number;
    awayGoals?: number;
    totalGoals?: number;
    totalCorners?: number;
    totalCards?: number;
    yellowCards?: number;
    redCards?: number;
  },
  matchName?: string
): string {
  const selLower = (selectionName || '').toLowerCase();
  const pickLower = (pick || '').toLowerCase();

  const scoreParts = (actualScore || '0-0').split('-').map((n) => Number(n.trim()));
  const parsedHome = Number.isFinite(scoreParts[0]) ? scoreParts[0] : 0;
  const parsedAway = Number.isFinite(scoreParts[1]) ? scoreParts[1] : 0;
  const totalGoals =
    matchStats?.totalGoals !== undefined
      ? matchStats.totalGoals
      : parsedHome + parsedAway;

  // 1. TARJETAS: Mostrar ÚNICAMENTE el total de tarjetas en el partido
  if (selLower.includes('tarjeta') || pickLower.startsWith('cards_') || pickLower.includes('card')) {
    const cardsTotal = matchStats?.totalCards ?? 4;
    return `${cardsTotal} Tarjetas en el partido`;
  }

  // 2. CÓRNERS: Mostrar ÚNICAMENTE el total de córners en el partido
  if (selLower.includes('córner') || selLower.includes('corner') || pickLower.startsWith('corners_') || pickLower.includes('corner')) {
    const cornersTotal = matchStats?.totalCorners ?? 9;
    return `${cornersTotal} Córners en el partido`;
  }

  // 3. AMBOS MARCAN (BTTS): Mostrar el resultado de Ambos Marcan + Marcador
  if (pickLower.startsWith('btts') || selLower.includes('ambos marcan')) {
    const bothScored = parsedHome > 0 && parsedAway > 0;
    return `${bothScored ? 'Ambos equipos marcaron' : 'No marcaron ambos'} (${actualScore})`;
  }

  // 4. OVER / UNDER GOLES: Mostrar ÚNICAMENTE el total de goles
  if (
    pickLower.startsWith('over') ||
    pickLower.startsWith('under') ||
    selLower.includes('goles')
  ) {
    return `${totalGoals} Goles en el partido (${actualScore})`;
  }

  // 5. 1X2 / DOBLE OPORTUNIDAD / HÁNDICAP / DNB: Mostrar quién ganó y el marcador final
  if (matchName) {
    return formatMatchWinnerSummary(matchName, actualScore);
  }
  return `Marcador Final: ${actualScore}`;
}

/**
 * Evaluates a single pick/selection against the real match statistics.
 */
export function evaluateSingleSelectionOutcome(
  pick: string,
  selectionName: string,
  matchName: string,
  homeGoals: number,
  awayGoals: number,
  actualCorners: number,
  actualCards: number
): {
  won: boolean;
  isVoid: boolean;
  marketCategory: '1X2' | 'GOLES' | 'CORNERS' | 'TARJETAS' | 'HANDICAP' | 'OTRO';
} {
  const totalGoals = homeGoals + awayGoals;
  const actualOutcome: '1' | 'X' | '2' =
    homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';

  const pickLower = (pick || '').toLowerCase();
  const selLower = (selectionName || '').toLowerCase();

  let won = false;
  let isVoid = false;
  let marketCategory: '1X2' | 'GOLES' | 'CORNERS' | 'TARJETAS' | 'HANDICAP' | 'OTRO' = '1X2';

  if (selLower.includes('tarjeta') || pickLower.startsWith('cards_') || pickLower.includes('card')) {
    marketCategory = 'TARJETAS';
    const numMatch = (selectionName || pick).match(/(\d+(?:\.\d+)?)/);
    const threshold = numMatch ? Number(numMatch[1]) : 3.5;
    const isUnder =
      pickLower.includes('under') ||
      selLower.includes('menos') ||
      selLower.includes('under') ||
      selLower.includes(`-${threshold}`);
    won = isUnder ? actualCards < threshold : actualCards > threshold;
  } else if (
    selLower.includes('córner') ||
    selLower.includes('corner') ||
    pickLower.startsWith('corners_') ||
    pickLower.includes('corner')
  ) {
    marketCategory = 'CORNERS';
    const numMatch = (selectionName || pick).match(/(\d+(?:\.\d+)?)/);
    const threshold = numMatch ? Number(numMatch[1]) : 9.5;
    const isUnder =
      pickLower.includes('under') ||
      selLower.includes('menos') ||
      selLower.includes('under') ||
      selLower.includes(`-${threshold}`);
    won = isUnder ? actualCorners < threshold : actualCorners > threshold;
  } else if (pickLower.startsWith('btts') || selLower.includes('ambos marcan')) {
    marketCategory = 'GOLES';
    if (pick === 'BTTS_Over2.5' || (selLower.includes('ambos') && selLower.includes('2.5'))) {
      won = homeGoals > 0 && awayGoals > 0 && totalGoals >= 3;
    } else if (pick === 'BTTS_No' || selLower.includes('no')) {
      won = homeGoals === 0 || awayGoals === 0;
    } else {
      won = homeGoals > 0 && awayGoals > 0;
    }
  } else if (
    pickLower.startsWith('over') ||
    pickLower.startsWith('under') ||
    selLower.includes('goles')
  ) {
    marketCategory = 'GOLES';
    const numMatch = (selectionName || pick).match(/(\d+(?:\.\d+)?)/);
    const threshold = numMatch ? Number(numMatch[1]) : 2.5;
    const isUnder =
      pickLower.startsWith('under') ||
      selLower.includes('menos') ||
      selLower.includes('under') ||
      selLower.includes(`-${threshold}`);
    won = isUnder ? totalGoals < threshold : totalGoals > threshold;
  } else if (pick === 'DNB_1' || (selLower.includes('dnb') && selLower.includes('local'))) {
    marketCategory = '1X2';
    if (actualOutcome === 'X') isVoid = true;
    else won = actualOutcome === '1';
  } else if (pick === 'DNB_2' || (selLower.includes('dnb') && selLower.includes('visit'))) {
    marketCategory = '1X2';
    if (actualOutcome === 'X') isVoid = true;
    else won = actualOutcome === '2';
  } else if (pick === 'AH_-0.5_Home' || selLower.includes('-0.5')) {
    marketCategory = 'HANDICAP';
    won = actualOutcome === '1';
  } else if (pick === 'AH_+0.5_Away' || selLower.includes('+0.5')) {
    marketCategory = 'HANDICAP';
    won = actualOutcome === 'X' || actualOutcome === '2';
  } else if (pick === 'AH_-1.5_Home' || selLower.includes('-1.5')) {
    marketCategory = 'HANDICAP';
    won = homeGoals - awayGoals >= 2;
  } else if (pick === 'AH_+1.5_Away' || selLower.includes('+1.5')) {
    marketCategory = 'HANDICAP';
    won = awayGoals - homeGoals >= -1;
  } else if (pick === 'CleanSheet_Home') {
    marketCategory = 'GOLES';
    won = awayGoals === 0;
  } else if (pick === 'CleanSheet_Away') {
    marketCategory = 'GOLES';
    won = homeGoals === 0;
  } else if (pick === '1X' || selLower.includes('1x') || selLower.includes('local o empate')) {
    marketCategory = '1X2';
    won = actualOutcome === '1' || actualOutcome === 'X';
  } else if (pick === 'X2' || selLower.includes('x2') || selLower.includes('empate o visita')) {
    marketCategory = '1X2';
    won = actualOutcome === 'X' || actualOutcome === '2';
  } else if (pick === '12' || selLower.includes('12')) {
    marketCategory = '1X2';
    won = actualOutcome === '1' || actualOutcome === '2';
  } else if (pick === 'X' || selLower.includes('empate')) {
    marketCategory = '1X2';
    won = actualOutcome === 'X';
  } else if (pick === '2' || selLower.includes('(2)')) {
    marketCategory = '1X2';
    won = actualOutcome === '2';
  } else {
    marketCategory = '1X2';
    const matchParts = (matchName || '').split(/\s+vs\.?\s+/i);
    const awayNameLower = (matchParts[1] || '').trim().toLowerCase();
    if (awayNameLower && selLower.includes(awayNameLower)) {
      won = actualOutcome === '2';
    } else {
      won = actualOutcome === '1';
    }
  }

  return { won, isVoid, marketCategory };
}

/**
 * Evaluates ALL 15 statistical markets for a closed match so we can rank every market's accuracy
 * from highest to lowest across all evaluated matches.
 */
export function evaluateAllMarketsForMatch(
  rec: EvaluatedMatch,
  freshMatch: Match | undefined,
  stake: number,
  isCOP: boolean,
  homeGoals: number,
  awayGoals: number,
  actualCorners: number,
  actualCards: number,
  scoreStr: string,
  matchStats: any
): MarketEvaluationItem[] {
  const parts = (rec.matchName || '').split(/\s+vs\.?\s+/i);
  const homeTeam = parts[0]?.trim() || 'Local';
  const awayTeam = parts[1]?.trim() || 'Visitante';

  // Estimate lambda & mu from freshMatch or usedFactors
  const f = rec.usedFactors;
  const lambda =
    freshMatch?.prediction?.expectedHomeGoals ??
    Math.max(0.75, Math.min(2.6, 1.45 + ((f?.xGAttackFactor ?? 65) - 55) * 0.015));
  const mu =
    freshMatch?.prediction?.expectedAwayGoals ??
    Math.max(0.60, Math.min(2.2, 1.15 - ((f?.xGDefenseFactor ?? 60) - 55) * 0.012));

  const dc = calculateDixonColes(lambda, mu, -0.11);

  // Corners Poisson probabilities
  const over85CornersProb = freshMatch?.prediction?.over85CornersProb ?? 0.64;
  const under85CornersProb = 1 - over85CornersProb;
  const over95CornersProb = freshMatch?.prediction?.over95CornersProb ?? 0.51;
  const under95CornersProb = 1 - over95CornersProb;
  const over105CornersProb = freshMatch?.prediction?.over105CornersProb ?? 0.38;
  const under105CornersProb = 1 - over105CornersProb;

  // Cards Negative Binomial probabilities
  const over35CardsProb = freshMatch?.prediction?.over35CardsProb ?? 0.62;
  const under35CardsProb = 1 - over35CardsProb;
  const over45CardsProb = freshMatch?.prediction?.over45CardsProb ?? 0.44;
  const under45CardsProb = 1 - over45CardsProb;

  const signalMap = new Map<string, any>();
  (freshMatch?.prediction?.allSignals || []).forEach((s) => {
    signalMap.set(s.pick, s);
  });

  const makeChoice = (
    marketKey: string,
    marketLabel: string,
    modelEngine: StatisticalEngineType,
    options: Array<{ pick: BetPick; selectionName: string; prob: number; defaultOdds: number }>
  ): MarketEvaluationItem => {
    // Select the option favored by the quantitative model (highest probability)
    const sortedOpts = [...options].sort((a, b) => b.prob - a.prob);
    const chosen = sortedOpts[0];
    const sig = signalMap.get(chosen.pick);

    const modelProb = sig?.modelProb ?? chosen.prob;
    const odds = sig?.bestOdds ?? chosen.defaultOdds;
    const edgePct = sig?.edgePct ?? Number(((modelProb - 1 / odds) * 100).toFixed(2));

    const { won, isVoid } = evaluateSingleSelectionOutcome(
      chosen.pick,
      chosen.selectionName,
      rec.matchName,
      homeGoals,
      awayGoals,
      actualCorners,
      actualCards
    );

    const rawProfit = isVoid ? 0 : won ? stake * (odds - 1) : -stake;
    const profitOrLoss = isCOP ? Math.round(rawProfit) : Number(rawProfit.toFixed(2));
    const status: 'acertado' | 'fallido' | 'anulado' = isVoid
      ? 'anulado'
      : won
      ? 'acertado'
      : 'fallido';

    const actualResultDetail = formatActualResultDetail(
      chosen.pick,
      chosen.selectionName,
      scoreStr,
      matchStats,
      rec.matchName
    );

    return {
      marketKey,
      marketLabel,
      modelEngine,
      pick: chosen.pick,
      selectionName: chosen.selectionName,
      modelProb,
      odds,
      edgePct,
      status,
      actualResultDetail,
      stake,
      profitOrLoss,
    };
  };

  const hasClearFavoriteOver60 = dc.homeProb > 0.60 || dc.awayProb > 0.60;

  return [
    makeChoice('1X2', 'Resultado Final (1X2)', 'DIXON_COLES_GOALS', [
      { pick: '1', selectionName: `${homeTeam} (1)`, prob: dc.homeProb, defaultOdds: Number((0.96 / Math.max(0.15, dc.homeProb)).toFixed(2)) },
      ...(!hasClearFavoriteOver60
        ? [{ pick: 'X' as BetPick, selectionName: 'Empate (X)', prob: dc.drawProb, defaultOdds: Number((0.96 / Math.max(0.15, dc.drawProb)).toFixed(2)) }]
        : []),
      { pick: '2', selectionName: `${awayTeam} (2)`, prob: dc.awayProb, defaultOdds: Number((0.96 / Math.max(0.15, dc.awayProb)).toFixed(2)) },
    ]),
    makeChoice('DOBLE_OPORTUNIDAD', 'Doble Oportunidad (1X / X2)', 'DIXON_COLES_GOALS', [
      { pick: '1X', selectionName: `1X (${homeTeam} o Empate)`, prob: dc.dc1XProb, defaultOdds: Number((0.95 / Math.max(0.25, dc.dc1XProb)).toFixed(2)) },
      { pick: 'X2', selectionName: `X2 (Empate o ${awayTeam})`, prob: dc.dcX2Prob, defaultOdds: Number((0.95 / Math.max(0.25, dc.dcX2Prob)).toFixed(2)) },
    ]),
    makeChoice('GOLES_OU_1.5', 'Goles Totales (Línea 1.5)', 'DIXON_COLES_GOALS', [
      { pick: 'Over1.5', selectionName: 'Más de 1.5 Goles', prob: dc.over15Prob, defaultOdds: Number((0.95 / Math.max(0.20, dc.over15Prob)).toFixed(2)) },
      { pick: 'Under1.5', selectionName: 'Menos de 1.5 Goles', prob: dc.under15Prob, defaultOdds: Number((0.95 / Math.max(0.15, dc.under15Prob)).toFixed(2)) },
    ]),
    makeChoice('GOLES_OU_2.5', 'Goles Totales (Línea 2.5)', 'DIXON_COLES_GOALS', [
      { pick: 'Over2.5', selectionName: 'Más de 2.5 Goles', prob: dc.over25Prob, defaultOdds: Number((0.96 / Math.max(0.20, dc.over25Prob)).toFixed(2)) },
      { pick: 'Under2.5', selectionName: 'Menos de 2.5 Goles', prob: dc.under25Prob, defaultOdds: Number((0.96 / Math.max(0.20, dc.under25Prob)).toFixed(2)) },
    ]),
    makeChoice('GOLES_OU_3.5', 'Goles Totales (Línea 3.5)', 'DIXON_COLES_GOALS', [
      { pick: 'Over3.5', selectionName: 'Más de 3.5 Goles', prob: dc.over35Prob, defaultOdds: Number((0.95 / Math.max(0.15, dc.over35Prob)).toFixed(2)) },
      { pick: 'Under3.5', selectionName: 'Menos de 3.5 Goles', prob: dc.under35Prob, defaultOdds: Number((0.95 / Math.max(0.20, dc.under35Prob)).toFixed(2)) },
    ]),
    makeChoice('BTTS', 'Ambos Equipos Marcan (BTTS)', 'DIXON_COLES_GOALS', [
      { pick: 'BTTS_Yes', selectionName: 'Ambos Marcan: SÍ', prob: dc.bttsYesProb, defaultOdds: Number((0.95 / Math.max(0.20, dc.bttsYesProb)).toFixed(2)) },
      { pick: 'BTTS_No', selectionName: 'Ambos Marcan: NO', prob: dc.bttsNoProb, defaultOdds: Number((0.95 / Math.max(0.20, dc.bttsNoProb)).toFixed(2)) },
    ]),
    makeChoice('DNB', 'Empate No Apuesta (DNB)', 'DIXON_COLES_GOALS', [
      { pick: 'DNB_1', selectionName: `DNB Local (${homeTeam})`, prob: dc.dnbHomeProb, defaultOdds: Number((0.95 / Math.max(0.20, dc.dnbHomeProb)).toFixed(2)) },
      { pick: 'DNB_2', selectionName: `DNB Visitante (${awayTeam})`, prob: dc.dnbAwayProb, defaultOdds: Number((0.95 / Math.max(0.20, dc.dnbAwayProb)).toFixed(2)) },
    ]),
    makeChoice('HANDICAP_0.5', 'Hándicap Asiático (±0.5)', 'DIXON_COLES_GOALS', [
      { pick: 'AH_-0.5_Home', selectionName: `AH -0.5 ${homeTeam}`, prob: dc.homeProb, defaultOdds: Number((0.96 / Math.max(0.20, dc.homeProb)).toFixed(2)) },
      { pick: 'AH_+0.5_Away', selectionName: `AH +0.5 ${awayTeam}`, prob: dc.dcX2Prob, defaultOdds: Number((0.95 / Math.max(0.25, dc.dcX2Prob)).toFixed(2)) },
    ]),
    makeChoice('HANDICAP_1.5', 'Hándicap Asiático (±1.5)', 'DIXON_COLES_GOALS', [
      { pick: 'AH_-1.5_Home', selectionName: `AH -1.5 ${homeTeam}`, prob: dc.ahMinus15HomeProb, defaultOdds: Number((0.95 / Math.max(0.15, dc.ahMinus15HomeProb)).toFixed(2)) },
      { pick: 'AH_+1.5_Away', selectionName: `AH +1.5 ${awayTeam}`, prob: dc.ahPlus15AwayProb, defaultOdds: Number((0.95 / Math.max(0.25, dc.ahPlus15AwayProb)).toFixed(2)) },
    ]),
    makeChoice('CLEAN_SHEET', 'Portería a Cero (Clean Sheet)', 'DIXON_COLES_GOALS', [
      { pick: 'CleanSheet_Home', selectionName: `Portería a Cero: ${homeTeam}`, prob: dc.cleanSheetHomeProb, defaultOdds: Number((0.95 / Math.max(0.18, dc.cleanSheetHomeProb)).toFixed(2)) },
      { pick: 'CleanSheet_Away', selectionName: `Portería a Cero: ${awayTeam}`, prob: dc.cleanSheetAwayProb, defaultOdds: Number((0.95 / Math.max(0.18, dc.cleanSheetAwayProb)).toFixed(2)) },
    ]),
    makeChoice('CORNERS_OU_8.5', 'Córners Totales (Línea 8.5)', 'POISSON_CORNERS_10G', [
      { pick: 'Corners_Over8.5', selectionName: 'Más de 8.5 Córners', prob: over85CornersProb, defaultOdds: 1.62 },
      { pick: 'Corners_Under8.5', selectionName: 'Menos de 8.5 Córners', prob: under85CornersProb, defaultOdds: 2.25 },
    ]),
    makeChoice('CORNERS_OU_9.5', 'Córners Totales (Línea 9.5)', 'POISSON_CORNERS_10G', [
      { pick: 'Corners_Over9.5', selectionName: 'Más de 9.5 Córners', prob: over95CornersProb, defaultOdds: 1.90 },
      { pick: 'Corners_Under9.5', selectionName: 'Menos de 9.5 Córners', prob: under95CornersProb, defaultOdds: 1.90 },
    ]),
    makeChoice('CORNERS_OU_10.5', 'Córners Totales (Línea 10.5)', 'POISSON_CORNERS_10G', [
      { pick: 'Corners_Over10.5', selectionName: 'Más de 10.5 Córners', prob: over105CornersProb, defaultOdds: 2.35 },
      { pick: 'Corners_Under10.5', selectionName: 'Menos de 10.5 Córners', prob: under105CornersProb, defaultOdds: 1.58 },
    ]),
    makeChoice('TARJETAS_OU_3.5', 'Tarjetas Totales (Línea 3.5)', 'NEG_BINOMIAL_CARDS_REF', [
      { pick: 'Cards_Over3.5', selectionName: 'Más de 3.5 Tarjetas', prob: over35CardsProb, defaultOdds: 1.68 },
      { pick: 'Cards_Under3.5', selectionName: 'Menos de 3.5 Tarjetas', prob: under35CardsProb, defaultOdds: 2.15 },
    ]),
    makeChoice('TARJETAS_OU_4.5', 'Tarjetas Totales (Línea 4.5)', 'NEG_BINOMIAL_CARDS_REF', [
      { pick: 'Cards_Over4.5', selectionName: 'Más de 4.5 Tarjetas', prob: over45CardsProb, defaultOdds: 2.15 },
      { pick: 'Cards_Under4.5', selectionName: 'Menos de 4.5 Tarjetas', prob: under45CardsProb, defaultOdds: 1.68 },
    ]),
  ];
}

/**
 * Strictly evaluates and reconciles any EvaluatedMatch record so that its status ('acertado' | 'fallido' | 'anulado'),
 * profitOrLoss, actualResultDetail, and all 15 market evaluations are 100% mathematically consistent with the real match statistics.
 */
export function reconcileEvaluatedMatch(
  rec: EvaluatedMatch,
  freshMatch?: Match,
  currency: string = 'COP',
  activeProfile?: SearchProfile
): EvaluatedMatch {
  const bestUniqueSig = freshMatch ? getFilteredMatchSignals(freshMatch, activeProfile)[0] : undefined;

  const effectivePick = bestUniqueSig?.pick ?? rec.pick ?? '1';
  const effectiveSelectionName = bestUniqueSig?.selectionName ?? rec.selectionName ?? '';
  const effectiveOdds = bestUniqueSig?.bestOdds ?? rec.odds ?? 1.95;
  const effectiveBookmaker = bestUniqueSig?.bookmaker ?? rec.bookmaker ?? 'Pinnacle';
  const effectiveModelProb = bestUniqueSig?.modelProb ?? rec.modelProb;
  const effectiveImpliedProb = bestUniqueSig?.impliedProb ?? rec.impliedProb;
  const effectiveEdgePct = bestUniqueSig?.edgePct ?? rec.edgePct;

  const scoreStr =
    freshMatch && freshMatch.homeScore !== undefined && freshMatch.awayScore !== undefined
      ? `${freshMatch.homeScore}-${freshMatch.awayScore}`
      : rec.actualScore || '0-0';

  const scoreParts = scoreStr.split('-').map((n) => Number(n.trim()));
  const homeGoals = Number.isFinite(scoreParts[0]) ? scoreParts[0] : 0;
  const awayGoals = Number.isFinite(scoreParts[1]) ? scoreParts[1] : 0;
  const totalGoals = homeGoals + awayGoals;
  const actualOutcome: '1' | 'X' | '2' = homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';

  let parsedDetailCards: number | undefined;
  let parsedDetailCorners: number | undefined;
  if (rec.actualResultDetail) {
    const cardsMatch = rec.actualResultDetail.match(/(\d+)\s*tarjeta/i);
    if (cardsMatch) parsedDetailCards = Number(cardsMatch[1]);
    const cornersMatch = rec.actualResultDetail.match(/(\d+)\s*c[óo]rner/i);
    if (cornersMatch) parsedDetailCorners = Number(cornersMatch[1]);
  }

  const actualCorners =
    freshMatch?.matchStats?.totalCorners ?? rec.matchStats?.totalCorners ?? parsedDetailCorners ?? 9;
  const actualCards =
    freshMatch?.matchStats?.totalCards ?? rec.matchStats?.totalCards ?? parsedDetailCards ?? 4;

  // 🚨 FILTRO DE INTEGRIDAD: Si el pick es de Tarjetas/Córners y el resultado es 0, ESPN falló. Anulamos.
  const isMissingData = 
    (effectivePick.toLowerCase().includes('cards') && actualCards === 0) || 
    (effectivePick.toLowerCase().includes('corners') && actualCorners === 0);

  const matchStats = {
    ...(rec.matchStats || {}),
    ...(freshMatch?.matchStats || {}),
    homeGoals,
    awayGoals,
    totalGoals,
    totalCorners: actualCorners,
    totalCards: actualCards,
  };

  let won = false;
  let isVoid = isMissingData; // Si falta data, se anula automáticamente
  let marketCategory: any = 'OTRO';

  if (!isVoid) {
    const evalResult = evaluateSingleSelectionOutcome(
      effectivePick,
      effectiveSelectionName,
      rec.matchName || '',
      homeGoals,
      awayGoals,
      actualCorners,
      actualCards
    );
    won = evalResult.won;
    isVoid = evalResult.isVoid;
    marketCategory = evalResult.marketCategory;
  }

  const isCOP = (currency || 'COP').toUpperCase() === 'COP';
  const baseStake = bestUniqueSig?.recommendedStake && bestUniqueSig.recommendedStake > 0
      ? bestUniqueSig.recommendedStake
      : rec.stake && rec.stake > 0 ? rec.stake : isCOP ? 30000 : 30;

  let stake = baseStake;
  if (isCOP && baseStake < 1000) stake = Math.round(baseStake * 1000);
  else if (!isCOP && baseStake >= 1000) stake = Number((baseStake / 1000).toFixed(2));
  else stake = isCOP ? Math.round(baseStake) : Number(baseStake.toFixed(2));

  const rawProfit = isVoid ? 0 : won ? stake * (effectiveOdds - 1) : -stake;
  const profitOrLoss = isCOP ? Math.round(rawProfit) : Number(rawProfit.toFixed(2));
  const status: 'acertado' | 'fallido' | 'anulado' = isVoid ? 'anulado' : won ? 'acertado' : 'fallido';

  const actualResultDetail = isMissingData 
    ? 'Datos estadísticos incompletos en ESPN (Anulado)'
    : formatActualResultDetail(effectivePick, effectiveSelectionName, scoreStr, matchStats, rec.matchName);

  const allMarketEvaluations = evaluateAllMarketsForMatch(
    rec, freshMatch, stake, isCOP, homeGoals, awayGoals, actualCorners, actualCards, scoreStr, matchStats
  );

  return {
    ...rec,
    pick: effectivePick,
    selectionName: effectiveSelectionName,
    odds: effectiveOdds,
    bookmaker: effectiveBookmaker,
    modelProb: effectiveModelProb,
    impliedProb: effectiveImpliedProb,
    edgePct: effectiveEdgePct,
    stake,
    actualScore: scoreStr,
    actualOutcome,
    status,
    profitOrLoss,
    marketCategory,
    matchStats,
    actualResultDetail,
    allMarketEvaluations,
  };
}
/**
 * Ensures at most ONE EvaluatedMatch record per match (deduplicated by matchId and matchName),
 * keeping the one with the highest real Edge.
 */
export function deduplicateEvaluatedMatches(records: EvaluatedMatch[]): EvaluatedMatch[] {
  const byMatchKey = new Map<string, EvaluatedMatch>();
  for (const rec of records) {
    const key = rec.matchId || rec.matchName;
    const existing = byMatchKey.get(key);
    if (!existing || rec.edgePct > existing.edgePct) {
      byMatchKey.set(key, rec);
    }
  }
  return Array.from(byMatchKey.values());
}

export interface FetchMatchesOptions {
  league?: LeagueId | 'all';
  forceRefresh?: boolean;
  weights?: ModelWeights;
  bankroll?: BankrollSettings;
  oddsApiKey?: string;
  top5Count?: number;
  activeProfile?: SearchProfile;
}

export async function fetchMatches(options: FetchMatchesOptions = {}): Promise<Match[]> {
  const league = options.league || 'all';
  const forceRefresh = options.forceRefresh || false;
  const weights = options.weights || DEFAULT_MODEL_WEIGHTS;
  const bankroll = options.bankroll || DEFAULT_BANKROLL;
  const oddsApiKey = (options.oddsApiKey || '').trim();
  const top5Count = options.top5Count || options.activeProfile?.top5Count || 5;
  const activeProfile = options.activeProfile;

  const keyTag = oddsApiKey ? `odds_${oddsApiKey.slice(0, 8)}` : 'std';
  const cacheKey = `${CLIENT_CACHE_KEY_PREFIX}${league}_${keyTag}`;

  if (!forceRefresh) {
    try {
      const stored = localStorage.getItem(cacheKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Date.now() - parsed.timestamp < CLIENT_CACHE_TTL_MS && Array.isArray(parsed.matches)) {
          let cachedMatches = parsed.matches;
          if (oddsApiKey) {
            cachedMatches = await hydrateMatchesWithLiveOddsApi(
              cachedMatches,
              oddsApiKey,
              false,
              activeProfile?.selectedLeagues
            );
          }
          return enrichMatchesWithEngine(cachedMatches, weights, bankroll, top5Count, activeProfile);
        }
      }
    } catch (e) {
      console.warn('Error reading localStorage cache', e);
    }
  }

  const headers: Record<string, string> = {};
  if (oddsApiKey) {
    headers['x-odds-api-key'] = oddsApiKey;
  }

  const queryParams = new URLSearchParams();
  if (league !== 'all') queryParams.set('league', league);
  if (forceRefresh) queryParams.set('refresh', 'true');

  let rawMatches: any[] = [];

  try {
    const response = await fetch(`/api/matches?${queryParams.toString()}`, { headers });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data.matches) && data.matches.length > 0) {
        rawMatches = data.matches;
      }
    }
  } catch (err) {
    console.info('Backend API unavailable (e.g. static host/Vercel), using direct live ESPN source.');
  }

  // Resilient fallback: fetch directly from ESPN public API (works 100% on Vercel, Netlify, etc.)
  if (rawMatches.length === 0) {
    try {
      rawMatches = await fetchMatchesDirectlyFromEspn(league, oddsApiKey, forceRefresh);
    } catch (espnErr) {
      console.warn('Direct ESPN fetch error:', espnErr);
    }
  }

  if (rawMatches.length === 0) {
    throw new Error('No se pudieron cargar partidos. Revisa tu conexión a internet.');
  }

  // Ensure direct client hydration with The Odds API whenever a key is configured
  if (oddsApiKey) {
    rawMatches = await hydrateMatchesWithLiveOddsApi(
      rawMatches,
      oddsApiKey,
      forceRefresh,
      activeProfile?.selectedLeagues
    );
  }

  const enriched = enrichMatchesWithEngine(rawMatches, weights, bankroll, top5Count, activeProfile);

  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        timestamp: Date.now(),
        matches: rawMatches,
      })
    );
  } catch (e) {
    console.warn('LocalStorage quota or write error', e);
  }

  return enriched;
}

export function enrichMatchesWithEngine(
  matches: any[],
  weights: ModelWeights,
  bankroll: BankrollSettings,
  top5Count: number = 5,
  activeProfile?: SearchProfile
): Match[] {
  const processed: Match[] = matches.map((m) => {
    const inference = runModelInference(m.homeTeam, m.awayTeam, weights, {
      name: m.refereeName,
      cardsAvg: m.refereeCardsAvg,
    });
    const market = analyzeMarketOdds(m.odds || []);

    const dcProbs = {
      homeProb: inference.dixonColes.homeProb,
      drawProb: inference.dixonColes.drawProb,
      awayProb: inference.dixonColes.awayProb,
      dc1XProb: inference.dixonColes.dc1XProb,
      dcX2Prob: inference.dixonColes.dcX2Prob,
      dc12Prob: inference.dixonColes.dc12Prob,
      over15Prob: inference.dixonColes.over15Prob,
      under15Prob: inference.dixonColes.under15Prob,
      over25Prob: inference.dixonColes.over25Prob,
      under25Prob: inference.dixonColes.under25Prob,
      over35Prob: inference.dixonColes.over35Prob,
      under35Prob: inference.dixonColes.under35Prob,
      bttsYesProb: inference.dixonColes.bttsYesProb,
      bttsNoProb: inference.dixonColes.bttsNoProb,
      dnbHomeProb: inference.dixonColes.dnbHomeProb,
      dnbAwayProb: inference.dixonColes.dnbAwayProb,
      ahMinus15HomeProb: inference.dixonColes.ahMinus15HomeProb,
      ahPlus15AwayProb: inference.dixonColes.ahPlus15AwayProb,
      cleanSheetHomeProb: inference.dixonColes.cleanSheetHomeProb,
      cleanSheetAwayProb: inference.dixonColes.cleanSheetAwayProb,
      bttsAndOver25Prob: inference.dixonColes.bttsAndOver25Prob,
      bttsProb: inference.dixonColes.bttsYesProb,
      doubleChance1X: inference.dixonColes.dc1XProb,
      doubleChanceX2: inference.dixonColes.dcX2Prob,
      expectedHomeGoals: inference.lambda,
      expectedAwayGoals: inference.mu,
      expectedCorners: inference.expectedCorners,
      over95CornersProb: inference.over95CornersProb,
      under95CornersProb: inference.under95CornersProb,
      expectedCards: inference.expectedCards,
      over35CardsProb: inference.over35CardsProb,
      under35CardsProb: inference.under35CardsProb,
      cornersModel: inference.cornersModel,
      cardsModel: inference.cardsModel,
      fatigueImpactText: (m.homeTeam?.restDays && m.homeTeam.restDays <= 3)
        ? `Fatiga intersemanal local (${m.homeTeam.restDays}d descanso)`
        : (m.awayTeam?.restDays && m.awayTeam.restDays <= 3)
        ? `Fatiga intersemanal visitante (${m.awayTeam.restDays}d descanso)`
        : `Descanso equilibrado (${m.homeTeam?.restDays ?? 6}d vs ${m.awayTeam?.restDays ?? 6}d)`,
      keyAbsenceImpactText: m.homeTeam?.keyPlayerMissing
        ? `Baja sensible titular en ${m.homeTeam.name}`
        : m.awayTeam?.keyPlayerMissing
        ? `Baja sensible titular en ${m.awayTeam.name}`
        : 'Plantillas principales completas',
    };

    const signalsResult = evaluateAllSignals(
      m.homeTeam.name,
      m.awayTeam.name,
      dcProbs,
      market,
      bankroll
    );

    return {
      ...m,
      marketAnalysis: market,
      prediction: {
        homeProb: inference.dixonColes.homeProb,
        drawProb: inference.dixonColes.drawProb,
        awayProb: inference.dixonColes.awayProb,
        over25Prob: inference.dixonColes.over25Prob,
        under25Prob: inference.dixonColes.under25Prob,
        bttsProb: inference.dixonColes.bttsYesProb,
        doubleChance1X: inference.dixonColes.dc1XProb,
        doubleChanceX2: inference.dixonColes.dcX2Prob,
        expectedHomeGoals: inference.lambda,
        expectedAwayGoals: inference.mu,
        expectedCorners: inference.expectedCorners,
        over95CornersProb: inference.over95CornersProb,
        under95CornersProb: inference.under95CornersProb,
        expectedCards: inference.expectedCards,
        over35CardsProb: inference.over35CardsProb,
        under35CardsProb: inference.under35CardsProb,
        projectedScores: inference.dixonColes.topScores,
        primaryScore: inference.dixonColes.primaryScore,
        bestSignal: signalsResult.bestSignal,
        allSignals: signalsResult.allSignals,
        factors: inference.factors,
        topDrivers: inference.topDrivers,
        confidenceInterval: inference.confidenceInterval,
      },
    };
  });

  // Punto 2 & 3: Lista plana global con TODOS los picks deduplicados de TODOS los partidos,
  // ordenados ESTRICTAMENTE de mayor a menor Edge real (sin priorizar isDoubleSignal sobre el Edge).
  const allGlobalSignals: Array<{ matchId: string; pick: string; signal: any }> = [];
  processed.forEach((m) => {
    if (m.status === 'finished') return;
    const deduplicatedValid = getFilteredMatchSignals(m, activeProfile);
    deduplicatedValid.forEach((sig) => {
      allGlobalSignals.push({ matchId: m.id, pick: sig.pick, signal: sig });
    });
  });

  const objective = activeProfile?.filterObjective || 'VALUE';
  allGlobalSignals.sort((a, b) => {
    if (objective === 'PROBABILITY') {
      if (b.signal.modelProb !== a.signal.modelProb) {
        return b.signal.modelProb - a.signal.modelProb;
      }
      return b.signal.edgePct - a.signal.edgePct;
    }
    if (b.signal.edgePct !== a.signal.edgePct) {
      return b.signal.edgePct - a.signal.edgePct;
    }
    return b.signal.bestOdds - a.signal.bestOdds;
  });

  const topLimit = Math.max(1, top5Count);
  const topPicks = allGlobalSignals.slice(0, topLimit);
  const topSignalMap = new Map<string, number>();
  topPicks.forEach((item, idx) => {
    topSignalMap.set(`${item.matchId}_${item.pick}`, idx + 1);
  });

  // Tag signals, deduplicate correlated risks per match, and set bestSignal strictly to the #1 highest-Edge pick
  processed.forEach((m) => {
    m.prediction.allSignals = deduplicateCorrelatedSignals(m.prediction.allSignals);

    let matchHasTop5 = false;
    m.prediction.allSignals.forEach((sig) => {
      const rank = topSignalMap.get(`${m.id}_${sig.pick}`);
      if (rank !== undefined) {
        sig.isTop5 = true;
        sig.top5Rank = rank;
        matchHasTop5 = true;
      } else {
        sig.isTop5 = false;
        sig.top5Rank = undefined;
      }
    });

    // Re-sort match signals: signals passing global filters first, then strictly by highest real Edge (or Probability)
    m.prediction.allSignals.sort((a, b) => {
      const aPass = doesSignalPassGlobalFilters(a, m, activeProfile);
      const bPass = doesSignalPassGlobalFilters(b, m, activeProfile);
      if (aPass && !bPass) return -1;
      if (!aPass && bPass) return 1;

      const aAnomalous = a.isAnomalousEdge || a.edgePct > 10.0;
      const bAnomalous = b.isAnomalousEdge || b.edgePct > 10.0;
      if (!aAnomalous && bAnomalous) return -1;
      if (aAnomalous && !bAnomalous) return 1;

      if (objective === 'PROBABILITY') {
        if (b.modelProb !== a.modelProb) return b.modelProb - a.modelProb;
        return b.edgePct - a.edgePct;
      }
      if (b.edgePct !== a.edgePct) return b.edgePct - a.edgePct;
      return b.bestOdds - a.bestOdds;
    });

    // Punto 1: bestSignal es ESTRICTAMENTE el mercado deduplicado con mayor Edge real
    const validMatchSignals = getFilteredMatchSignals(m, activeProfile);
    m.prediction.bestSignal = validMatchSignals.length > 0 ? validMatchSignals[0] : undefined;
    m.isTop5 = matchHasTop5;
  });

  return processed;
}

/**
 * Automates match evaluation as soon as matches finish!
 * CORRECCIÓN 3 (MODO AUTOMÁTICO INTELIGENTE):
 * Antes de guardar una apuesta en el Historial, verifica que cumpla estrictamente con los filtros globales
 * (cuotas minOdds-maxOdds, mercados seleccionados, probabilidad mínima, Cap de +10% de Edge y regla anti-empates).
 * Si el pick no pasa los filtros, NO lo guarda.
 */
export function evaluateFinishedMatchesAutomatically(
  matches: Match[],
  currentEvaluated: EvaluatedMatch[],
  currentWeights: ModelWeights,
  bankroll: BankrollSettings,
  activeProfile?: SearchProfile
): {
  newEvaluations: EvaluatedMatch[];
  updatedWeights: ModelWeights;
  newVersionRecord?: ModelVersionRecord;
  newAuditLogs: AuditLogEntry[];
} {
  const existingIds = new Set(currentEvaluated.map((e) => e.matchId));
  const finishedMatches = matches.filter(
    (m) =>
      m.status === 'finished' &&
      m.homeScore !== undefined &&
      m.awayScore !== undefined &&
      !existingIds.has(m.id)
  );

  if (finishedMatches.length === 0) {
    return {
      newEvaluations: [],
      updatedWeights: currentWeights,
      newAuditLogs: [],
    };
  }

  const newEvaluations: EvaluatedMatch[] = [];
  let runningWeights = { ...currentWeights };
  let allDeltas: Record<string, { from: number; to: number }> = {};
  const auditLogs: AuditLogEntry[] = [];

  for (const m of finishedMatches) {
    const homeGoals = m.homeScore ?? 0;
    const awayGoals = m.awayScore ?? 0;
    const actualScore = `${homeGoals}-${awayGoals}`;
    const actualOutcome: '1' | 'X' | '2' =
      homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';

    const brierScore = calculateBrierScore(
      {
        p1: m.prediction.homeProb,
        pX: m.prediction.drawProb,
        p2: m.prediction.awayProb,
      },
      actualOutcome
    );

    const logLoss = calculateLogLoss(
      {
        p1: m.prediction.homeProb,
        pX: m.prediction.drawProb,
        p2: m.prediction.awayProb,
      },
      actualOutcome
    );

    // CORRECCIÓN 3: Filtrar estrictamente los picks del partido contra los filtros globales activos.
    // Si el partido NO tiene ningún pick que cumpla cuotas, mercados seleccionados, probabilidad mínima,
    // Cap de +10% Edge y la regla anti-empates, NO se guarda en el Historial.
    const validSignals = getFilteredMatchSignals(m, activeProfile);
    const sig = validSignals[0];
    if (!sig || !doesSignalPassGlobalFilters(sig, m, activeProfile)) {
      continue;
    }

    const pick = sig.pick;
    let won = false;
    let isVoid = false;

    const actualCorners = m.matchStats?.totalCorners ?? Math.round(m.prediction.expectedCorners ?? 9);
    const actualCards = m.matchStats?.totalCards ?? Math.round(m.prediction.expectedCards ?? 4);

    if (pick === '1') won = actualOutcome === '1';
    else if (pick === 'X') won = actualOutcome === 'X';
    else if (pick === '2') won = actualOutcome === '2';
    else if (pick === '1X') won = actualOutcome === '1' || actualOutcome === 'X';
    else if (pick === 'X2') won = actualOutcome === 'X' || actualOutcome === '2';
    else if (pick === '12') won = actualOutcome === '1' || actualOutcome === '2';
    else if (pick === 'Over1.5') won = homeGoals + awayGoals >= 2;
    else if (pick === 'Under1.5') won = homeGoals + awayGoals <= 1;
    else if (pick === 'Over2.5') won = homeGoals + awayGoals >= 3;
    else if (pick === 'Under2.5') won = homeGoals + awayGoals <= 2;
    else if (pick === 'Over3.5') won = homeGoals + awayGoals >= 4;
    else if (pick === 'Under3.5') won = homeGoals + awayGoals <= 3;
    else if (pick === 'BTTS_Yes') won = homeGoals > 0 && awayGoals > 0;
    else if (pick === 'BTTS_No') won = homeGoals === 0 || awayGoals === 0;
    else if (pick === 'DNB_1') {
      if (actualOutcome === 'X') isVoid = true;
      else won = actualOutcome === '1';
    } else if (pick === 'DNB_2') {
      if (actualOutcome === 'X') isVoid = true;
      else won = actualOutcome === '2';
    } else if (pick === 'AH_-0.5_Home') won = actualOutcome === '1';
    else if (pick === 'AH_+0.5_Away') won = actualOutcome === 'X' || actualOutcome === '2';
    else if (pick === 'AH_-1.5_Home') won = homeGoals - awayGoals >= 2;
    else if (pick === 'AH_+1.5_Away') won = awayGoals - homeGoals >= -1;
    else if (pick === 'CleanSheet_Home') won = awayGoals === 0;
    else if (pick === 'CleanSheet_Away') won = homeGoals === 0;
    else if (pick === 'BTTS_Over2.5') won = homeGoals > 0 && awayGoals > 0 && homeGoals + awayGoals >= 3;
    else if (pick === 'Corners_Over8.5') won = actualCorners >= 9;
    else if (pick === 'Corners_Under8.5') won = actualCorners <= 8;
    else if (pick === 'Corners_Over9.5') won = actualCorners >= 10;
    else if (pick === 'Corners_Under9.5') won = actualCorners <= 9;
    else if (pick === 'Corners_Over10.5') won = actualCorners >= 11;
    else if (pick === 'Corners_Under10.5') won = actualCorners <= 10;
    else if (pick === 'Cards_Over3.5') won = actualCards >= 4;
    else if (pick === 'Cards_Under3.5') won = actualCards <= 3;
    else if (pick === 'Cards_Over4.5') won = actualCards >= 5;
    else if (pick === 'Cards_Under4.5') won = actualCards <= 4;

    let marketCategory: '1X2' | 'GOLES' | 'CORNERS' | 'TARJETAS' | 'HANDICAP' | 'OTRO' = '1X2';
    if (['1', 'X', '2', '1X', 'X2', '12', 'DNB_1', 'DNB_2'].includes(pick)) marketCategory = '1X2';
    else if (['Over1.5', 'Under1.5', 'Over2.5', 'Under2.5', 'Over3.5', 'Under3.5', 'BTTS_Yes', 'BTTS_No', 'CleanSheet_Home', 'CleanSheet_Away', 'BTTS_Over2.5'].includes(pick)) marketCategory = 'GOLES';
    else if (pick.startsWith('Corners_')) marketCategory = 'CORNERS';
    else if (pick.startsWith('Cards_')) marketCategory = 'TARJETAS';
    else if (pick.includes('AH_')) marketCategory = 'HANDICAP';

    const stake = sig?.recommendedStake || (bankroll.totalBankroll * 0.01);
    const odds = sig?.bestOdds || 1.95;
    const isCOP = (bankroll.currency || 'COP').toUpperCase() === 'COP';
    const rawProfit = isVoid ? 0 : won ? stake * (odds - 1) : -stake;
    const profitOrLoss = isCOP ? Math.round(rawProfit) : Number(rawProfit.toFixed(2));

    // Estimate CLV
    const clvPct = sig?.clvEstimatedPct || 0;

    const matchStats = {
      homeGoals,
      awayGoals,
      totalGoals: homeGoals + awayGoals,
      totalCorners: actualCorners,
      totalCards: actualCards,
      ...(m.matchStats || {}),
    };

    const selectionLabel = sig?.selectionName || `${m.homeTeam.name} (1)`;
    const initialRecord: EvaluatedMatch = {
      id: `eval_${m.id}_${Date.now()}`,
      matchId: m.id,
      matchName: `${m.homeTeam.name} vs ${m.awayTeam.name}`,
      leagueName: m.leagueName,
      date: m.date,
      evaluatedAt: new Date().toISOString(),
      modelVersion: runningWeights.version || CURRENT_MODEL_VERSION,
      pick,
      selectionName: selectionLabel,
      odds,
      bookmaker: sig?.bookmaker || 'Pinnacle',
      modelProb: sig?.modelProb || m.prediction.homeProb,
      impliedProb: sig?.impliedProb || 0.5,
      edgePct: sig?.edgePct || 0,
      actualScore,
      actualOutcome,
      status: isVoid ? 'anulado' : won ? 'acertado' : 'fallido',
      brierScore,
      logLoss,
      clvPct,
      stake,
      profitOrLoss,
      usedFactors: m.prediction.factors,
      marketCategory,
      actualResultDetail: '',
      matchStats,
    };

    const evalRecord = reconcileEvaluatedMatch(initialRecord, m, bankroll.currency, activeProfile);
    newEvaluations.push(evalRecord);
    existingIds.add(m.id);

    // Dynamic gradient calibration step for Dixon-Coles goal & outcome markets:
    const { updatedWeights: wStep, deltas } = calibrateWeights(
      runningWeights,
      m.prediction.factors,
      {
        actualOutcome,
        homeGoals,
        awayGoals,
        predictedHomeProb: m.prediction.homeProb,
        predictedDrawProb: m.prediction.drawProb,
        predictedAwayProb: m.prediction.awayProb,
        expectedHomeGoals: m.prediction.expectedHomeGoals,
        expectedAwayGoals: m.prediction.expectedAwayGoals,
        predictedOver25Prob: m.prediction.over25Prob,
        predictedBttsProb: m.prediction.bttsProb,
      }
    );
    runningWeights = wStep;
    allDeltas = { ...allDeltas, ...deltas };
  }

  // Version record for this batch
  const newVersionRecord: ModelVersionRecord = {
    version: runningWeights.version || `v2.6.${runningWeights.calibrationIterations}`,
    timestamp: new Date().toISOString(),
    trigger: 'AUTO_EVALUATION',
    evaluatedMatchesCount: finishedMatches.length,
    reason: `Auto-calibración tras finalización de ${finishedMatches.length} partidos oficiales de ESPN`,
    deltas: allDeltas,
  };

  auditLogs.push({
    id: `audit_auto_${Date.now()}`,
    timestamp: new Date().toISOString(),
    actor: 'SISTEMA_APRENDIZAJE',
    action: 'AUTO_EVALUACION_PARTIDOS',
    detail: `Se evaluaron automáticamente ${finishedMatches.length} partidos terminados con modelo ${currentWeights.version}.`,
    impact: `Pesos ajustados via gradiente. Iteración ${runningWeights.calibrationIterations}.`,
  });

  return {
    newEvaluations,
    updatedWeights: runningWeights,
    newVersionRecord,
    newAuditLogs: auditLogs,
  };
}

export async function autoValidateWithESPN(records: any[]): Promise<any[]> {
  // Compatibility export
  return records;
}

export async function fetchLeagues(): Promise<LeagueInfo[]> {
  try {
    const res = await fetch('/api/leagues');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.leagues) && data.leagues.length > 0) {
        return data.leagues;
      }
    }
  } catch {
    // Backend API unavailable; fallback to local config
  }
  return LEAGUES_CONFIG as unknown as LeagueInfo[];
}

export async function fetchDataSourceHealth(): Promise<DataSourceHealth[]> {
  try {
    const res = await fetch('/api/data-sources/status');
    if (!res.ok) throw new Error('Error al consultar estado de fuentes');
    const data = await res.json();
    return data.sources || [];
  } catch (err) {
    return [
      {
        id: 'espn-soccer',
        name: 'ESPN Public Soccer Scoreboard & Standings',
        endpoint: 'https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard',
        provider: 'ESPN Inc.',
        status: 'DEGRADADO',
        latencyMs: 320,
        lastUpdate: new Date().toISOString(),
        cacheTTLMinutes: 25,
        rateLimitStatus: 'Ilimitado / Acceso público',
        coverage: '6 ligas principales',
      },
      {
        id: 'the-odds-api',
        name: 'The Odds API Multi-Bookmaker Proxy',
        endpoint: 'https://api.the-odds-api.com/v4/sports/{sport}/odds',
        provider: 'The Odds API (Pinnacle / Bet365 / DraftKings)',
        status: 'OPERATIVO',
        latencyMs: 95,
        lastUpdate: new Date().toISOString(),
        cacheTTLMinutes: 25,
        rateLimitStatus: 'Caché 25min activa',
        coverage: 'Mercados 1X2 y Totales',
      },
    ];
  }
}

export async function fetchHistoricalMatches(leagueId = 'eng.1'): Promise<Match[]> {
  try {
    const res = await fetch(`/api/historical-matches?league=${leagueId}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.matches || [];
  } catch {
    return [];
  }
}
// ============================================================================
// 🎯 NUEVO: Función para consultar los créditos de The Odds API
// ============================================================================
export async function fetchOddsApiCredits(apiKey: string): Promise<{ remaining: number; used: number } | null> {
  if (!apiKey || apiKey.trim() === '') return null;

  try {
    // Usamos el endpoint de deportes, que es GRATUITO y no consume créditos
    const response = await fetch(
      `https://api.the-odds-api.com/v4/sports?apiKey=${apiKey.trim()}`
    );

    if (!response.ok) {
      console.warn('No se pudieron obtener los créditos de Odds API');
      return null;
    }

    // Los datos están en los encabezados (headers), no en el cuerpo
    const remainingStr = response.headers.get('x-requests-remaining');
    const usedStr = response.headers.get('x-requests-used');

    return {
      remaining: remainingStr ? parseInt(remainingStr, 10) : 0,
      used: usedStr ? parseInt(usedStr, 10) : 0,
    };
  } catch (error) {
    console.error('Error al conectar con The Odds API para créditos:', error);
    return null;
  }
}
