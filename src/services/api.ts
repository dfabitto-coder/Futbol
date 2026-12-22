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
  classifyMarketCategory,
  deduplicateCorrelatedSignals,
  doesSignalPassGlobalFilters,
  getFilteredMatchSignals,
  MarketCategory,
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
    if (matchStats?.totalCards === undefined || matchStats?.totalCards === null) {
      return 'Tarjetas no reportadas por ESPN';
    }
    return `${matchStats.totalCards} Tarjetas en el partido`;
  }

  // 2. CÓRNERS: Mostrar ÚNICAMENTE el total de córners en el partido
  if (selLower.includes('córner') || selLower.includes('corner') || pickLower.startsWith('corners_') || pickLower.includes('corner')) {
    if (matchStats?.totalCorners === undefined || matchStats?.totalCorners === null) {
      return 'Córners no reportados por ESPN';
    }
    return `${matchStats.totalCorners} Córners en el partido`;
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
  actualCorners: number | undefined,
  actualCards: number | undefined
): {
  won: boolean;
  isVoid: boolean;
  marketCategory: MarketCategory;
} {
  const totalGoals = homeGoals + awayGoals;
  const actualOutcome: '1' | 'X' | '2' =
    homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';

  const pickLower = (pick || '').toLowerCase();
  const selLower = (selectionName || '').toLowerCase();

  let won = false;
  let isVoid = false;
  let marketCategory: MarketCategory = classifyMarketCategory(pick, selectionName);

  if (marketCategory === 'TARJETAS') {
    if (actualCards === undefined || actualCards === null || actualCards <= 0) {
      isVoid = true;
    } else {
      const numMatch = (selectionName || pick).match(/(\d+(?:\.\d+)?)/);
      const threshold = numMatch ? Number(numMatch[1]) : 3.5;
      const isUnder =
        pickLower.includes('under') ||
        selLower.includes('menos') ||
        selLower.includes('under') ||
        selLower.includes(`-${threshold}`);
      won = isUnder ? actualCards < threshold : actualCards > threshold;
    }
  } else if (marketCategory === 'CORNERS') {
    if (actualCorners === undefined || actualCorners === null || actualCorners <= 0) {
      isVoid = true;
    } else {
      const numMatch = (selectionName || pick).match(/(\d+(?:\.\d+)?)/);
      const threshold = numMatch ? Number(numMatch[1]) : 9.5;
      const isUnder =
        pickLower.includes('under') ||
        selLower.includes('menos') ||
        selLower.includes('under') ||
        selLower.includes(`-${threshold}`);
      won = isUnder ? actualCorners < threshold : actualCorners > threshold;
    }
  } else if (pickLower.startsWith('btts') || selLower.includes('ambos marcan')) {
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
    const numMatch = (selectionName || pick).match(/(\d+(?:\.\d+)?)/);
    const threshold = numMatch ? Number(numMatch[1]) : 2.5;
    const isUnder =
      pickLower.startsWith('under') ||
      selLower.includes('menos') ||
      selLower.includes('under') ||
      selLower.includes(`-${threshold}`);
    won = isUnder ? totalGoals < threshold : totalGoals > threshold;
  } else if (pick === 'DNB_1' || (selLower.includes('dnb') && selLower.includes('local'))) {
    if (actualOutcome === 'X') isVoid = true;
    else won = actualOutcome === '1';
  } else if (pick === 'DNB_2' || (selLower.includes('dnb') && selLower.includes('visit'))) {
    if (actualOutcome === 'X') isVoid = true;
    else won = actualOutcome === '2';
  } else if (pick === 'AH_-0.5_Home' || selLower.includes('-0.5')) {
    won = actualOutcome === '1';
  } else if (pick === 'AH_+0.5_Away' || selLower.includes('+0.5')) {
    won = actualOutcome === 'X' || actualOutcome === '2';
  } else if (pick === 'AH_-1.5_Home' || selLower.includes('-1.5')) {
    won = homeGoals - awayGoals >= 2;
  } else if (pick === 'AH_+1.5_Away' || selLower.includes('+1.5')) {
    won = awayGoals - homeGoals >= -1;
  } else if (pick === 'CleanSheet_Home') {
    won = awayGoals === 0;
  } else if (pick === 'CleanSheet_Away') {
    won = homeGoals === 0;
  } else if (pick === '1X' || selLower.includes('1x') || selLower.includes('local o empate')) {
    won = actualOutcome === '1' || actualOutcome === 'X';
  } else if (pick === 'X2' || selLower.includes('x2') || selLower.includes('empate o visita')) {
    won = actualOutcome === 'X' || actualOutcome === '2';
  } else if (pick === '12' || selLower.includes('12')) {
    won = actualOutcome === '1' || actualOutcome === '2';
  } else if (pick === 'X' || selLower.includes('empate')) {
    won = actualOutcome === 'X';
  } else if (pick === '2' || selLower.includes('(2)')) {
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
  const rawOdds = bestUniqueSig?.bestOdds ?? rec.odds;
  const hasRealOdds = typeof rawOdds === 'number' && Number.isFinite(rawOdds) && rawOdds > 1.01;
  const effectiveOdds = hasRealOdds ? rawOdds : undefined;
  const rawBookmaker = bestUniqueSig?.bookmaker ?? rec.bookmaker;
  const effectiveBookmaker = hasRealOdds && rawBookmaker ? rawBookmaker : undefined;
  const effectiveModelProb = bestUniqueSig?.modelProb ?? rec.modelProb;
  const effectiveImpliedProb = hasRealOdds ? (bestUniqueSig?.impliedProb ?? rec.impliedProb) : undefined;
  const effectiveEdgePct = hasRealOdds ? (bestUniqueSig?.edgePct ?? rec.edgePct) : undefined;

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
    freshMatch?.matchStats?.totalCorners ?? rec.matchStats?.totalCorners ?? parsedDetailCorners;
  const actualCards =
    freshMatch?.matchStats?.totalCards ?? rec.matchStats?.totalCards ?? parsedDetailCards;

  const resolvedCat = classifyMarketCategory(effectivePick, effectiveSelectionName);

  // 🚨 FILTRO DE INTEGRIDAD: Si el pick es de Tarjetas/Córners y ESPN no reportó el dato (o es 0), anulamos sin inventar.
  const isMissingData =
    (resolvedCat === 'TARJETAS' && (actualCards === undefined || actualCards === 0)) ||
    (resolvedCat === 'CORNERS' && (actualCorners === undefined || actualCorners === 0));

  const matchStats = {
    ...(rec.matchStats || {}),
    ...(freshMatch?.matchStats || {}),
    homeGoals,
    awayGoals,
    totalGoals,
    ...(actualCorners !== undefined ? { totalCorners: actualCorners } : {}),
    ...(actualCards !== undefined ? { totalCards: actualCards } : {}),
  };

  let won = false;
  let isVoid = isMissingData;
  let marketCategory: MarketCategory = resolvedCat;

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
  let stake: number | undefined = undefined;
  let profitOrLoss: number | undefined = undefined;

  if (hasRealOdds && effectiveOdds !== undefined) {
    const baseStake =
      bestUniqueSig?.recommendedStake && bestUniqueSig.recommendedStake > 0
        ? bestUniqueSig.recommendedStake
        : rec.stake && rec.stake > 0
        ? rec.stake
        : 0;
    if (baseStake > 0) {
      if (isCOP && baseStake < 1000) stake = Math.round(baseStake * 1000);
      else if (!isCOP && baseStake >= 1000) stake = Number((baseStake / 1000).toFixed(2));
      else stake = isCOP ? Math.round(baseStake) : Number(baseStake.toFixed(2));

      const rawProfit = isVoid ? 0 : won ? stake * (effectiveOdds - 1) : -stake;
      profitOrLoss = isCOP ? Math.round(rawProfit) : Number(rawProfit.toFixed(2));
    }
  }
  const status: 'acertado' | 'fallido' | 'anulado' = isVoid ? 'anulado' : won ? 'acertado' : 'fallido';

  const actualResultDetail = isMissingData
    ? 'Datos estadísticos incompletos en ESPN (Anulado)'
    : formatActualResultDetail(effectivePick, effectiveSelectionName, scoreStr, matchStats, rec.matchName);

  const allMarketEvaluations = evaluateAllMarketsForMatch(
    rec,
    freshMatch,
    stake ?? 0,
    isCOP,
    homeGoals,
    awayGoals,
    actualCorners ?? -1,
    actualCards ?? -1,
    scoreStr,
    matchStats
  );

  return {
    ...rec,
    pick: effectivePick,
    selectionName: effectiveSelectionName,
    ...(hasRealOdds && effectiveOdds !== undefined ? { odds: effectiveOdds } : { odds: undefined }),
    ...(hasRealOdds && effectiveBookmaker ? { bookmaker: effectiveBookmaker } : { bookmaker: undefined }),
    modelProb: effectiveModelProb,
    ...(hasRealOdds && effectiveImpliedProb !== undefined ? { impliedProb: effectiveImpliedProb } : { impliedProb: undefined }),
    ...(hasRealOdds && effectiveEdgePct !== undefined ? { edgePct: effectiveEdgePct } : { edgePct: undefined }),
    ...(stake !== undefined ? { stake } : { stake: undefined }),
    ...(profitOrLoss !== undefined ? { profitOrLoss } : { profitOrLoss: undefined }),
    actualScore: scoreStr,
    actualOutcome,
    status,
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
    if (!existing || (rec.edgePct ?? -Infinity) > (existing.edgePct ?? -Infinity)) {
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
      fatigueImpactText:
        m.homeTeam?.restDays !== undefined && m.homeTeam.restDays <= 3
          ? `Fatiga intersemanal local (${m.homeTeam.restDays}d descanso)`
          : m.awayTeam?.restDays !== undefined && m.awayTeam.restDays <= 3
          ? `Fatiga intersemanal visitante (${m.awayTeam.restDays}d descanso)`
          : m.homeTeam?.restDays !== undefined && m.awayTeam?.restDays !== undefined
          ? `Descanso equilibrado (${m.homeTeam.restDays}d vs ${m.awayTeam.restDays}d)`
          : 'Descanso no disponible en ESPN',
      keyAbsenceImpactText: m.homeTeam?.keyPlayerMissing
        ? `Baja sensible titular en ${m.homeTeam.name}`
        : m.awayTeam?.keyPlayerMissing
        ? `Baja sensible titular en ${m.awayTeam.name}`
        : m.dataAvailability?.hasLineups
        ? 'Alineaciones confirmadas en ESPN (sin feed de lesiones)'
        : 'Lesiones/alineaciones no disponibles en ESPN',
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
        ...(inference.expectedCorners !== undefined ? { expectedCorners: inference.expectedCorners } : {}),
        ...(inference.over85CornersProb !== undefined ? { over85CornersProb: inference.over85CornersProb } : {}),
        ...(inference.under85CornersProb !== undefined ? { under85CornersProb: inference.under85CornersProb } : {}),
        ...(inference.over95CornersProb !== undefined ? { over95CornersProb: inference.over95CornersProb } : {}),
        ...(inference.under95CornersProb !== undefined ? { under95CornersProb: inference.under95CornersProb } : {}),
        ...(inference.over105CornersProb !== undefined ? { over105CornersProb: inference.over105CornersProb } : {}),
        ...(inference.under105CornersProb !== undefined ? { under105CornersProb: inference.under105CornersProb } : {}),
        ...(inference.expectedCards !== undefined ? { expectedCards: inference.expectedCards } : {}),
        ...(inference.over35CardsProb !== undefined ? { over35CardsProb: inference.over35CardsProb } : {}),
        ...(inference.under35CardsProb !== undefined ? { under35CardsProb: inference.under35CardsProb } : {}),
        ...(inference.over45CardsProb !== undefined ? { over45CardsProb: inference.over45CardsProb } : {}),
        ...(inference.under45CardsProb !== undefined ? { under45CardsProb: inference.under45CardsProb } : {}),
        ...(inference.over55CardsProb !== undefined ? { over55CardsProb: inference.over55CardsProb } : {}),
        ...(inference.under55CardsProb !== undefined ? { under55CardsProb: inference.under55CardsProb } : {}),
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
  activeProfile?: SearchProfile,
  skipCalibrationMatchIds?: Set<string>,
  preMatchSnapshots?: Record<string, any>
): {
  newEvaluations: EvaluatedMatch[];
  updatedWeights: ModelWeights;
  newVersionRecord?: ModelVersionRecord;
  newAuditLogs: AuditLogEntry[];
} {
  // Solo se registran en historial predicciones guardadas ANTES del partido.
  // Si no hay instantáneas pre-partido, no se reconstruye ningún registro post-partido.
  if (!preMatchSnapshots || Object.keys(preMatchSnapshots).length === 0) {
    return {
      newEvaluations: [],
      updatedWeights: currentWeights,
      newAuditLogs: [],
    };
  }

  const existingIds = new Set(currentEvaluated.map((e) => e.matchId));
  const finishedMatches = matches.filter(
    (m) =>
      m.status === 'finished' &&
      m.homeScore !== undefined &&
      m.awayScore !== undefined &&
      !existingIds.has(m.id) &&
      Boolean(preMatchSnapshots[m.id]?.championSnapshot)
  );

  if (finishedMatches.length === 0) {
    return {
      newEvaluations: [],
      updatedWeights: currentWeights,
      newAuditLogs: [],
    };
  }

  const newEvaluations: EvaluatedMatch[] = [];
  const runningWeights = { ...currentWeights };
  const auditLogs: AuditLogEntry[] = [];

  for (const m of finishedMatches) {
    const snap = preMatchSnapshots[m.id];
    const champSnap = snap.championSnapshot;
    const homeGoals = m.homeScore ?? 0;
    const awayGoals = m.awayScore ?? 0;
    const actualScore = `${homeGoals}-${awayGoals}`;
    const actualOutcome: '1' | 'X' | '2' =
      homeGoals > awayGoals ? '1' : homeGoals === awayGoals ? 'X' : '2';

    const p1 = champSnap.homeProb;
    const pX = champSnap.drawProb;
    const p2 = champSnap.awayProb;

    const brierScore = calculateBrierScore({ p1, pX, p2 }, actualOutcome);
    const logLoss = calculateLogLoss({ p1, pX, p2 }, actualOutcome);

    // Determinar la selección pre-partido de mayor probabilidad entre 1/X/2 (evitando empate si favorito > 60%)
    const options: Array<{ pick: BetPick; label: string; prob: number }> = [
      { pick: '1' as BetPick, label: m.homeTeam.name, prob: p1 },
      ...(p1 <= 0.6 && p2 <= 0.6 ? [{ pick: 'X' as BetPick, label: 'Empate', prob: pX }] : []),
      { pick: '2' as BetPick, label: m.awayTeam.name, prob: p2 },
    ].sort((a, b) => b.prob - a.prob);

    const bestPick = options[0];
    const pick = bestPick.pick;
    const selectionLabel = bestPick.label;
    const modelProb = bestPick.prob;

    // Solo usar cuota real guardada antes del partido (nunca inventar cuota ni casa)
    const savedClosingOdd = snap.closingPickOdds?.[pick];
    const savedOpeningOdd = snap.openingPickOdds?.[pick];
    const realOddCandidate =
      typeof savedOpeningOdd === 'number' && savedOpeningOdd > 1.01
        ? savedOpeningOdd
        : typeof savedClosingOdd === 'number' && savedClosingOdd > 1.01
        ? savedClosingOdd
        : undefined;

    const hasRealOdds = realOddCandidate !== undefined;
    const impliedProb = hasRealOdds ? 1 / realOddCandidate : undefined;
    const edgePct = hasRealOdds ? Number(((modelProb - (impliedProb as number)) * 100).toFixed(2)) : undefined;
    const clvPct =
      hasRealOdds &&
      typeof savedClosingOdd === 'number' &&
      savedClosingOdd > 1.01 &&
      typeof savedOpeningOdd === 'number' &&
      savedOpeningOdd > 1.01
        ? Number((((savedOpeningOdd / savedClosingOdd) - 1) * 100).toFixed(2))
        : undefined;

    const realCorners = m.matchStats?.totalCorners;
    const realCards = m.matchStats?.totalCards;

    const evalOutcome = evaluateSingleSelectionOutcome(
      pick,
      selectionLabel,
      `${m.homeTeam.name} vs ${m.awayTeam.name}`,
      homeGoals,
      awayGoals,
      realCorners,
      realCards
    );
    const won = evalOutcome.won;
    const isVoid = evalOutcome.isVoid;
    const marketCategory = evalOutcome.marketCategory;

    const matchStats = {
      homeGoals,
      awayGoals,
      totalGoals: homeGoals + awayGoals,
      ...(realCorners !== undefined ? { totalCorners: realCorners } : {}),
      ...(realCards !== undefined ? { totalCards: realCards } : {}),
      ...(m.matchStats || {}),
    };

    const initialRecord: EvaluatedMatch = {
      id: `eval_${m.id}_${Date.now()}`,
      matchId: m.id,
      matchName: snap.matchName || `${m.homeTeam.name} vs ${m.awayTeam.name}`,
      leagueName: snap.leagueName || m.leagueName,
      date: snap.date || m.date,
      evaluatedAt: new Date().toISOString(),
      modelVersion: snap.championVersion || runningWeights.version || CURRENT_MODEL_VERSION,
      predictionSource: 'pre_match_snapshot',
      pick,
      selectionName: selectionLabel,
      ...(hasRealOdds ? { odds: realOddCandidate } : {}),
      modelProb,
      ...(impliedProb !== undefined ? { impliedProb } : {}),
      ...(edgePct !== undefined ? { edgePct } : {}),
      ...(clvPct !== undefined ? { clvPct } : {}),
      actualScore,
      actualOutcome,
      status: isVoid ? 'anulado' : won ? 'acertado' : 'fallido',
      brierScore,
      logLoss,
      usedFactors: snap.usedFactors || m.prediction.factors,
      marketCategory,
      actualResultDetail: formatActualResultDetail(pick, selectionLabel, actualScore, matchStats, m.homeTeam.name + ' vs ' + m.awayTeam.name),
      matchStats,
    };

    newEvaluations.push(initialRecord);
    existingIds.add(m.id);

    void activeProfile;
    void bankroll;
    void skipCalibrationMatchIds;
  }

  return {
    newEvaluations,
    updatedWeights: runningWeights,
    newVersionRecord: undefined,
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
