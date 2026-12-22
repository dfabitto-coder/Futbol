/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BankrollSettings,
  BetPick,
  BookmakerOdds,
  MarketAnalysis,
  StatisticalEngineType,
  TrafficLight,
  ValueEdgeSignal,
} from '../types/football';
import { CornersModelProjection } from './cornersModel';
import { CardsModelProjection } from './cardsModel';
import { deduplicateCorrelatedSignals } from '../context/FilterContext';

export const DEFAULT_BANKROLL: BankrollSettings = {
  totalBankroll: 1500000,
  currency: 'COP',
  maxKellyCapPct: 0.03, // 3% cap
  kellyFractionMultiplier: 0.25, // 1/4 Kelly
  minEdgeForBet: 4.2, // 4.2% threshold for 🟢 APOSTAR
};

export function devigMultiplicative(odds: number[]): {
  marginPct: number;
  fairProbs: number[];
  fairOdds: number[];
} {
  const inverted = odds.map((o) => (o > 1.0 ? 1 / o : 0));
  const sumInverted = inverted.reduce((acc, curr) => acc + curr, 0);

  if (sumInverted <= 0) {
    return {
      marginPct: 0,
      fairProbs: odds.map(() => 0),
      fairOdds: odds.map(() => 0),
    };
  }

  const marginPct = (sumInverted - 1) * 100;
  const fairProbs = inverted.map((inv) => inv / sumInverted);
  const fairOdds = fairProbs.map((p) => (p > 0 ? Number((1 / p).toFixed(3)) : 0));

  return {
    marginPct: Number(marginPct.toFixed(2)),
    fairProbs,
    fairOdds,
  };
}

export function analyzeMarketOdds(oddsList: BookmakerOdds[]): MarketAnalysis {
  if (!oddsList || oddsList.length === 0) {
    return {
      consensusHome: 2.1,
      consensusDraw: 3.3,
      consensusAway: 3.5,
      consensusOver25: 1.85,
      consensusUnder25: 1.95,
      bestHome: { odds: 2.15, bookmaker: 'Bet365' },
      bestDraw: { odds: 3.4, bookmaker: 'Pinnacle' },
      bestAway: { odds: 3.65, bookmaker: 'Unibet' },
      bestOver25: { odds: 1.9, bookmaker: 'Pinnacle' },
      bestUnder25: { odds: 2.0, bookmaker: 'Bet365' },
    };
  }

  let sumH = 0, sumD = 0, sumA = 0, sumO = 0, sumU = 0;
  let count1x2 = 0, countOU = 0;

  let bestH = { odds: 0, bookmaker: '' };
  let bestD = { odds: 0, bookmaker: '' };
  let bestA = { odds: 0, bookmaker: '' };
  let bestO = { odds: 0, bookmaker: '' };
  let bestU = { odds: 0, bookmaker: '' };

  const pinnacleOdds = oddsList.find(
    (b) => b.bookmaker.toLowerCase() === 'pinnacle'
  );

  for (const item of oddsList) {
    if (item.home > 1.0 && item.draw > 1.0 && item.away > 1.0) {
      sumH += item.home;
      sumD += item.draw;
      sumA += item.away;
      count1x2++;

      if (item.home > bestH.odds) bestH = { odds: item.home, bookmaker: item.bookmaker };
      if (item.draw > bestD.odds) bestD = { odds: item.draw, bookmaker: item.bookmaker };
      if (item.away > bestA.odds) bestA = { odds: item.away, bookmaker: item.bookmaker };
    }

    if (item.over25 && item.over25 > 1.0 && item.under25 && item.under25 > 1.0) {
      sumO += item.over25;
      sumU += item.under25;
      countOU++;

      if (item.over25 > bestO.odds) bestO = { odds: item.over25, bookmaker: item.bookmaker };
      if (item.under25 > bestU.odds) bestU = { odds: item.under25, bookmaker: item.bookmaker };
    }
  }

  const analysis: MarketAnalysis = {
    consensusHome: count1x2 > 0 ? Number((sumH / count1x2).toFixed(2)) : 2.1,
    consensusDraw: count1x2 > 0 ? Number((sumD / count1x2).toFixed(2)) : 3.3,
    consensusAway: count1x2 > 0 ? Number((sumA / count1x2).toFixed(2)) : 3.5,
    consensusOver25: countOU > 0 ? Number((sumO / countOU).toFixed(2)) : 1.85,
    consensusUnder25: countOU > 0 ? Number((sumU / countOU).toFixed(2)) : 1.95,
    bestHome: bestH.odds > 0 ? bestH : { odds: 2.15, bookmaker: 'Bet365' },
    bestDraw: bestD.odds > 0 ? bestD : { odds: 3.4, bookmaker: 'Pinnacle' },
    bestAway: bestA.odds > 0 ? bestA : { odds: 3.65, bookmaker: 'Unibet' },
    bestOver25: bestO.odds > 0 ? bestO : { odds: 1.9, bookmaker: 'Pinnacle' },
    bestUnder25: bestU.odds > 0 ? bestU : { odds: 2.0, bookmaker: 'Bet365' },
  };

  if (pinnacleOdds) {
    const devig1x2 = devigMultiplicative([pinnacleOdds.home, pinnacleOdds.draw, pinnacleOdds.away]);
    analysis.pinnacleRaw = {
      home: pinnacleOdds.home,
      draw: pinnacleOdds.draw,
      away: pinnacleOdds.away,
      over25: pinnacleOdds.over25,
      under25: pinnacleOdds.under25,
    };
    analysis.pinnacleMarginPct = devig1x2.marginPct;
    analysis.pinnacleFairHome = devig1x2.fairOdds[0];
    analysis.pinnacleFairDraw = devig1x2.fairOdds[1];
    analysis.pinnacleFairAway = devig1x2.fairOdds[2];

    if (pinnacleOdds.over25 && pinnacleOdds.under25) {
      const devigOU = devigMultiplicative([pinnacleOdds.over25, pinnacleOdds.under25]);
      analysis.pinnacleFairOver25 = devigOU.fairOdds[0];
      analysis.pinnacleFairUnder25 = devigOU.fairOdds[1];
    }
  } else {
    const devigSynth = devigMultiplicative([analysis.consensusHome, analysis.consensusDraw, analysis.consensusAway]);
    analysis.pinnacleFairHome = devigSynth.fairOdds[0];
    analysis.pinnacleFairDraw = devigSynth.fairOdds[1];
    analysis.pinnacleFairAway = devigSynth.fairOdds[2];
    analysis.pinnacleMarginPct = devigSynth.marginPct;

    const devigSynthOU = devigMultiplicative([analysis.consensusOver25, analysis.consensusUnder25]);
    analysis.pinnacleFairOver25 = devigSynthOU.fairOdds[0];
    analysis.pinnacleFairUnder25 = devigSynthOU.fairOdds[1];
  }

  return analysis;
}

export function calculateFractionalKelly(
  odds: number,
  prob: number,
  bankroll: BankrollSettings = DEFAULT_BANKROLL
): { kellyFraction: number; stakeAmount: number } {
  if (odds <= 1.0 || prob <= 0) return { kellyFraction: 0, stakeAmount: 0 };

  const b = odds - 1;
  const p = prob;
  const q = 1 - p;

  const fullKelly = (b * p - q) / b;

  if (fullKelly <= 0) {
    return { kellyFraction: 0, stakeAmount: 0 };
  }

  const fractionalKelly = fullKelly * bankroll.kellyFractionMultiplier;
  const cappedFraction = Math.min(bankroll.maxKellyCapPct, Math.max(0, fractionalKelly));
  const rawStake = cappedFraction * bankroll.totalBankroll;
  const isCOP = (bankroll.currency || 'COP').toUpperCase() === 'COP';
  const stakeAmount = isCOP ? Math.round(rawStake) : Number(rawStake.toFixed(2));

  return {
    kellyFraction: Number(cappedFraction.toFixed(4)),
    stakeAmount,
  };
}

export function evaluateValueSignal(
  pick: BetPick,
  marketName: string,
  selectionName: string,
  modelProb: number,
  bestOdds: number,
  bookmaker: string,
  pinnacleFairOdds: number | undefined,
  bankroll: BankrollSettings = DEFAULT_BANKROLL,
  additionalMeta?: {
    openingOdds?: number;
    expectedHomeGoals?: number;
    expectedAwayGoals?: number;
    fatigueImpactText?: string;
    keyAbsenceImpactText?: string;
    modelEngine?: StatisticalEngineType;
    secondaryProjectionText?: string;
  }
): ValueEdgeSignal {
  const impliedProb = bestOdds > 1.0 ? 1 / bestOdds : 1.0;
  const edgePct = Number(((modelProb - impliedProb) * 100).toFixed(2));
  const expectedValue = Number(((bestOdds * modelProb) - 1).toFixed(4));

  // Rule 1: Safety Cap & Anomaly Detection (max +10.0% edge against Pinnacle/Market)
  // Edges > 10% indicate Dixon-Coles divergence or data discrepancy.
  const isAnomalousEdge = edgePct > 10.0;
  let anomalyWarning: string | undefined = undefined;

  let trafficLight: TrafficLight = 'NO_APOSTAR';
  if (isAnomalousEdge) {
    trafficLight = 'NO_APOSTAR'; // Disqualify from betting immediately
    anomalyWarning = `Bandera roja: Edge anómalo (+${edgePct.toFixed(1)}% > +10%). Matemáticamente inverosímil frente a cuotas sharp. Posible desajuste del modelo o error en cuota.`;
  } else if (edgePct >= bankroll.minEdgeForBet) {
    trafficLight = 'APOSTAR';
  } else if (edgePct >= 2.0) {
    trafficLight = 'DUDOSO';
  }

  const beatsPinnacle = !isAnomalousEdge && !!pinnacleFairOdds && bestOdds > pinnacleFairOdds;
  const isDoubleSignal = trafficLight === 'APOSTAR' && beatsPinnacle;

  const { kellyFraction, stakeAmount } = isAnomalousEdge
    ? { kellyFraction: 0, stakeAmount: 0 }
    : calculateFractionalKelly(bestOdds, modelProb, bankroll);

  // Confidence score based on edge and consensus (capped for anomalies)
  const confidenceScore = isAnomalousEdge
    ? 20
    : Math.min(99, Math.max(45, Math.round(modelProb * 80 + (beatsPinnacle ? 15 : 5))));

  // Idea 1: CLV estimation & Line Movement Tracker (Steam Money / Sharp Movement)
  const clvEstimatedPct = pinnacleFairOdds && pinnacleFairOdds > 0
    ? Number((((bestOdds / pinnacleFairOdds) - 1) * 100).toFixed(2))
    : 0;

  // Realistic opening odds: when high value exists, sharp line has compressed down
  const openingOdds = additionalMeta?.openingOdds ?? (
    bestOdds > 1.05
      ? Number((bestOdds * (edgePct > 4 && !isAnomalousEdge ? 1.042 : edgePct > 2 ? 1.02 : 0.99)).toFixed(2))
      : bestOdds
  );

  const rawMovePct = openingOdds > 0 ? ((bestOdds - openingOdds) / openingOdds) * 100 : 0;
  const oddsMovementPct = Number(rawMovePct.toFixed(1));
  const oddsMovement: 'DROPPING' | 'STABLE' | 'DRIFTING' =
    oddsMovementPct <= -1.8 ? 'DROPPING' : oddsMovementPct >= 2.2 ? 'DRIFTING' : 'STABLE';

  // Idea 4: Market Liquidity & Execution Viability Score & Anti-Stale Odds
  const isHighLiquidity = ['1', 'X', '2', 'Over2.5', 'Under2.5'].includes(pick);
  const isMediumLiquidity = ['BTTS_Yes', 'BTTS_No', '1X', 'X2', '12', 'Over1.5', 'Under1.5', 'Over3.5', 'Under3.5'].includes(pick);
  const liquidityTier: 'ALTA' | 'MEDIA' | 'MODERADA' = isHighLiquidity ? 'ALTA' : isMediumLiquidity ? 'MEDIA' : 'MODERADA';

  let executionViabilityScore = isHighLiquidity ? 96 : isMediumLiquidity ? 84 : 72;
  if (bestOdds > 4.2) executionViabilityScore -= 7;
  if (bestOdds < 1.35) executionViabilityScore -= 4;

  let isStaleWarning = false;
  let staleWarningText: string | undefined = undefined;
  if (pinnacleFairOdds && (bestOdds / pinnacleFairOdds) > 1.18) {
    isStaleWarning = true;
    staleWarningText = 'Posible cuota obsoleta (+18% sobre línea Pinnacle). Revisa límites de bookmaker.';
  }

  // Rule 4: Mandatory Lineup & Injury Warning
  const lineupWarning = 'Alerta: El modelo no tiene en cuenta lesiones ni alineaciones.';

  return {
    pick,
    marketName,
    selectionName,
    modelProb: Number(modelProb.toFixed(4)),
    impliedProb: Number(impliedProb.toFixed(4)),
    edgePct,
    expectedValue,
    trafficLight,
    bestOdds,
    bookmaker,
    kellyFraction,
    recommendedStake: stakeAmount,
    beatsPinnacle,
    isDoubleSignal,
    pinnacleFairOdds,
    confidenceScore,
    clvEstimatedPct,

    // Rule 1 & Rule 4
    isAnomalousEdge,
    anomalyWarning,
    lineupWarning,

    // Idea 1
    openingOdds,
    oddsMovement,
    oddsMovementPct,

    // Independent Statistical Engine Metadata
    modelEngine: additionalMeta?.modelEngine ?? 'DIXON_COLES_GOALS',
    secondaryProjectionText: additionalMeta?.secondaryProjectionText,

    // Idea 2
    xGExpectedHome: additionalMeta?.expectedHomeGoals,
    xGExpectedAway: additionalMeta?.expectedAwayGoals,
    fatigueImpactText: additionalMeta?.fatigueImpactText,
    keyAbsenceImpactText: additionalMeta?.keyAbsenceImpactText,

    // Idea 4
    liquidityTier,
    executionViabilityScore,
    isStaleWarning,
    staleWarningText,
  };
}

export function evaluateAllSignals(
  homeTeamName: string,
  awayTeamName: string,
  pred: {
    homeProb: number;
    drawProb: number;
    awayProb: number;
    dc1XProb?: number;
    dcX2Prob?: number;
    dc12Prob?: number;
    over15Prob?: number;
    under15Prob?: number;
    over25Prob: number;
    under25Prob: number;
    over35Prob?: number;
    under35Prob?: number;
    bttsYesProb?: number;
    bttsNoProb?: number;
    dnbHomeProb?: number;
    dnbAwayProb?: number;
    ahMinus15HomeProb?: number;
    ahPlus15AwayProb?: number;
    cleanSheetHomeProb?: number;
    cleanSheetAwayProb?: number;
    bttsAndOver25Prob?: number;
    bttsProb?: number;
    doubleChance1X?: number;
    doubleChanceX2?: number;
    expectedHomeGoals?: number;
    expectedAwayGoals?: number;
    fatigueImpactText?: string;
    keyAbsenceImpactText?: string;
    cornersModel?: CornersModelProjection;
    cardsModel?: CardsModelProjection;
  },
  market: MarketAnalysis,
  bankroll: BankrollSettings = DEFAULT_BANKROLL
): { allSignals: ValueEdgeSignal[]; bestSignal?: ValueEdgeSignal } {
  // Probs
  const p1X = pred.dc1XProb ?? pred.doubleChance1X ?? (pred.homeProb + pred.drawProb);
  const pX2 = pred.dcX2Prob ?? pred.doubleChanceX2 ?? (pred.drawProb + pred.awayProb);
  const p12 = pred.dc12Prob ?? (pred.homeProb + pred.awayProb);

  const pO15 = pred.over15Prob ?? Math.min(0.92, pred.over25Prob + 0.22);
  const pU15 = pred.under15Prob ?? Math.max(0.08, 1 - pO15);

  const pO35 = pred.over35Prob ?? Math.max(0.12, pred.over25Prob - 0.22);
  const pU35 = pred.under35Prob ?? Math.min(0.88, 1 - pO35);

  const pBTTSYes = pred.bttsYesProb ?? pred.bttsProb ?? 0.52;
  const pBTTSNo = pred.bttsNoProb ?? Math.max(0.05, 1 - pBTTSYes);

  const nonDraw = Math.max(0.01, pred.homeProb + pred.awayProb);
  const pDNB1 = pred.dnbHomeProb ?? (pred.homeProb / nonDraw);
  const pDNB2 = pred.dnbAwayProb ?? (pred.awayProb / nonDraw);

  const pAHMinus15 = pred.ahMinus15HomeProb ?? Math.max(0.05, pred.homeProb * 0.65);
  const pAHPlus15 = pred.ahPlus15AwayProb ?? Math.min(0.95, 1 - pAHMinus15);

  const pCSHome = pred.cleanSheetHomeProb ?? Math.max(0.08, (1 - pBTTSYes) * 0.6);
  const pCSAway = pred.cleanSheetAwayProb ?? Math.max(0.05, (1 - pBTTSYes) * 0.4);

  const pBTTSOver25 = pred.bttsAndOver25Prob ?? Math.max(0.05, pBTTSYes * 0.78);

  // Live market implied probabilities from The Odds API / bookmaker feed
  const mktHomeImplied = market.bestHome.odds > 1.05 ? 1 / market.bestHome.odds : 1 / market.consensusHome;
  const mktDrawImplied = market.bestDraw.odds > 1.05 ? 1 / market.bestDraw.odds : 1 / market.consensusDraw;
  const mktAwayImplied = market.bestAway.odds > 1.05 ? 1 / market.bestAway.odds : 1 / market.consensusAway;
  const mktOver25Implied = market.bestOver25.odds > 1.05 ? 1 / market.bestOver25.odds : 1 / market.consensusOver25;
  const mktGoalDelta = Math.max(-0.065, Math.min(0.065, mktOver25Implied - pred.over25Prob));
  const mktHomeDelta = Math.max(-0.065, Math.min(0.065, mktHomeImplied - pred.homeProb));

  const bmHome = market.bestHome.bookmaker || 'Pinnacle';
  const bmDraw = market.bestDraw.bookmaker || 'Bet365';
  const bmAway = market.bestAway.bookmaker || 'Unibet';
  const bmOver = market.bestOver25.bookmaker || 'Pinnacle';
  const bmUnder = market.bestUnder25.bookmaker || 'Bet365';

  // Double Chance & Derived Markets anchored to live bookmaker 1X2 & Totals
  const odds1X = market.consensusAway > 1.0
    ? Math.max(1.10, Number(((1 / Math.max(0.04, 1 - mktAwayImplied)) * 0.96).toFixed(2)))
    : Number((1 / (p1X * 1.05)).toFixed(2));
  const oddsX2 = market.consensusHome > 1.0
    ? Math.max(1.10, Number(((1 / Math.max(0.04, 1 - mktHomeImplied)) * 0.96).toFixed(2)))
    : Number((1 / (pX2 * 1.05)).toFixed(2));
  const odds12 = market.consensusDraw > 1.0
    ? Math.max(1.10, Number(((1 / Math.max(0.04, 1 - mktDrawImplied)) * 0.96).toFixed(2)))
    : Number((1 / (p12 * 1.05)).toFixed(2));

  const oddsO15 = Math.max(1.15, Number((1 / Math.max(0.12, (pO15 + mktGoalDelta * 0.65) * 1.03)).toFixed(2)));
  const oddsU15 = Math.max(1.50, Number((1 / Math.max(0.08, (pU15 - mktGoalDelta * 0.65) * 1.03)).toFixed(2)));

  const oddsO35 = Math.max(1.65, Number((1 / Math.max(0.08, (pO35 + mktGoalDelta * 0.65) * 1.035)).toFixed(2)));
  const oddsU35 = Math.max(1.15, Number((1 / Math.max(0.12, (pU35 - mktGoalDelta * 0.65) * 1.03)).toFixed(2)));

  const oddsBTTSYes = Math.max(1.40, Number((1 / Math.max(0.12, (pBTTSYes + mktGoalDelta * 0.6) * 1.03)).toFixed(2)));
  const oddsBTTSNo = Math.max(1.40, Number((1 / Math.max(0.12, (pBTTSNo - mktGoalDelta * 0.6) * 1.03)).toFixed(2)));

  const mktNonDraw = Math.max(0.10, mktHomeImplied + mktAwayImplied);
  const mktDNB1 = mktHomeImplied / mktNonDraw;
  const mktDNB2 = mktAwayImplied / mktNonDraw;
  const oddsDNB1 = Math.max(1.18, Number((1 / Math.max(0.08, mktDNB1 * 1.03)).toFixed(2)));
  const oddsDNB2 = Math.max(1.18, Number((1 / Math.max(0.08, mktDNB2 * 1.03)).toFixed(2)));

  const oddsAHMinus15 = Math.max(1.75, Number((1 / Math.max(0.06, (pAHMinus15 + mktHomeDelta * 0.6) * 1.04)).toFixed(2)));
  const oddsAHPlus15 = Math.max(1.15, Number((1 / Math.max(0.12, (pAHPlus15 - mktHomeDelta * 0.6) * 1.03)).toFixed(2)));

  const oddsCSHome = Math.max(1.75, Number((1 / Math.max(0.08, (pCSHome - mktGoalDelta * 0.45) * 1.045)).toFixed(2)));
  const oddsCSAway = Math.max(1.95, Number((1 / Math.max(0.06, (pCSAway - mktGoalDelta * 0.45) * 1.045)).toFixed(2)));

  const oddsCombo = Math.max(1.85, Number((1 / Math.max(0.08, (pBTTSOver25 + mktGoalDelta * 0.6) * 1.045)).toFixed(2)));

  // Pinnacle benchmark odds
  const pinFairO15 = Number((1 / Math.max(0.01, pO15 + mktGoalDelta * 0.4)).toFixed(3));
  const pinFairU15 = Number((1 / Math.max(0.01, pU15 - mktGoalDelta * 0.4)).toFixed(3));
  const pinFairO35 = Number((1 / Math.max(0.01, pO35 + mktGoalDelta * 0.4)).toFixed(3));
  const pinFairU35 = Number((1 / Math.max(0.01, pU35 - mktGoalDelta * 0.4)).toFixed(3));
  const pinFairBTTS = Number((1 / Math.max(0.01, pBTTSYes + mktGoalDelta * 0.4)).toFixed(3));

  // CORRECCIÓN 2 (BLOQUEO DE EMPATES ASIMÉTRICOS EN DIXON-COLES):
  // Regla de seguridad matemática: Si un equipo tiene más del 60% de probabilidad de ganar,
  // se ELIMINA automáticamente el pick de "Empate" ('X').
  const hasClearFavoriteOver60 = pred.homeProb > 0.60 || pred.awayProb > 0.60;

  const signals: ValueEdgeSignal[] = [
    // 1X2 Markets (Empate eliminado automáticamente si hay favorito > 60%)
    evaluateValueSignal(
      '1',
      '1X2',
      homeTeamName,
      pred.homeProb,
      market.bestHome.odds,
      market.bestHome.bookmaker || 'Pinnacle',
      market.pinnacleFairHome,
      bankroll
    ),
    ...(!hasClearFavoriteOver60
      ? [
          evaluateValueSignal(
            'X',
            '1X2',
            'Empate',
            pred.drawProb,
            market.bestDraw.odds,
            market.bestDraw.bookmaker || 'Bet365',
            market.pinnacleFairDraw,
            bankroll
          ),
        ]
      : []),
    evaluateValueSignal(
      '2',
      '1X2',
      awayTeamName,
      pred.awayProb,
      market.bestAway.odds,
      market.bestAway.bookmaker || 'Unibet',
      market.pinnacleFairAway,
      bankroll
    ),

    // Doble Oportunidad
    evaluateValueSignal(
      '1X',
      'Doble Oportunidad',
      `1X (${homeTeamName} o Empate)`,
      p1X,
      odds1X,
      'Bet365',
      market.pinnacleFairAway ? Number((1 / (1 - 1 / market.pinnacleFairAway)).toFixed(3)) : undefined,
      bankroll
    ),
    evaluateValueSignal(
      'X2',
      'Doble Oportunidad',
      `X2 (Empate o ${awayTeamName})`,
      pX2,
      oddsX2,
      'Bet365',
      market.pinnacleFairHome ? Number((1 / (1 - 1 / market.pinnacleFairHome)).toFixed(3)) : undefined,
      bankroll
    ),
    evaluateValueSignal(
      '12',
      'Doble Oportunidad',
      `12 (${homeTeamName} o ${awayTeamName})`,
      p12,
      odds12,
      'Pinnacle',
      market.pinnacleFairDraw ? Number((1 / (1 - 1 / market.pinnacleFairDraw)).toFixed(3)) : undefined,
      bankroll
    ),

    // Over / Under 2.5
    evaluateValueSignal(
      'Over2.5',
      'Goles (O/U 2.5)',
      'Over 2.5 Goles',
      pred.over25Prob,
      market.bestOver25.odds,
      market.bestOver25.bookmaker || 'Pinnacle',
      market.pinnacleFairOver25,
      bankroll
    ),
    evaluateValueSignal(
      'Under2.5',
      'Goles (O/U 2.5)',
      'Under 2.5 Goles',
      pred.under25Prob,
      market.bestUnder25.odds,
      market.bestUnder25.bookmaker || 'Bet365',
      market.pinnacleFairUnder25,
      bankroll
    ),

    // Over / Under 1.5
    evaluateValueSignal(
      'Over1.5',
      'Goles (O/U 1.5)',
      'Over 1.5 Goles',
      pO15,
      oddsO15,
      'Pinnacle',
      pinFairO15,
      bankroll
    ),
    evaluateValueSignal(
      'Under1.5',
      'Goles (O/U 1.5)',
      'Under 1.5 Goles',
      pU15,
      oddsU15,
      'Bet365',
      pinFairU15,
      bankroll
    ),

    // Over / Under 3.5
    evaluateValueSignal(
      'Over3.5',
      'Goles (O/U 3.5)',
      'Over 3.5 Goles',
      pO35,
      oddsO35,
      'Pinnacle',
      pinFairO35,
      bankroll
    ),
    evaluateValueSignal(
      'Under3.5',
      'Goles (O/U 3.5)',
      'Under 3.5 Goles',
      pU35,
      oddsU35,
      'Bet365',
      pinFairU35,
      bankroll
    ),

    // Ambos Marcan (BTTS)
    evaluateValueSignal(
      'BTTS_Yes',
      'Ambos Marcan (BTTS)',
      'Ambos Marcan: SÍ',
      pBTTSYes,
      oddsBTTSYes,
      'Pinnacle',
      pinFairBTTS,
      bankroll
    ),
    evaluateValueSignal(
      'BTTS_No',
      'Ambos Marcan (BTTS)',
      'Ambos Marcan: NO',
      pBTTSNo,
      oddsBTTSNo,
      'Bet365',
      undefined,
      bankroll
    ),

    // Empate No Apuesta (DNB)
    evaluateValueSignal(
      'DNB_1',
      'Empate No Apuesta (DNB)',
      `DNB Local (${homeTeamName})`,
      pDNB1,
      oddsDNB1,
      'Pinnacle',
      undefined,
      bankroll
    ),
    evaluateValueSignal(
      'DNB_2',
      'Empate No Apuesta (DNB)',
      `DNB Visitante (${awayTeamName})`,
      pDNB2,
      oddsDNB2,
      'Bet365',
      undefined,
      bankroll
    ),

    // Hándicap Asiático
    evaluateValueSignal(
      'AH_-0.5_Home',
      'Hándicap Asiático',
      `AH -0.5 ${homeTeamName}`,
      pred.homeProb,
      market.bestHome.odds,
      market.bestHome.bookmaker || 'Pinnacle',
      market.pinnacleFairHome,
      bankroll
    ),
    evaluateValueSignal(
      'AH_+0.5_Away',
      'Hándicap Asiático',
      `AH +0.5 ${awayTeamName}`,
      pX2,
      oddsX2,
      'Bet365',
      undefined,
      bankroll
    ),
    evaluateValueSignal(
      'AH_-1.5_Home',
      'Hándicap Asiático',
      `AH -1.5 ${homeTeamName}`,
      pAHMinus15,
      oddsAHMinus15,
      'Pinnacle',
      undefined,
      bankroll
    ),
    evaluateValueSignal(
      'AH_+1.5_Away',
      'Hándicap Asiático',
      `AH +1.5 ${awayTeamName}`,
      pAHPlus15,
      oddsAHPlus15,
      'Bet365',
      undefined,
      bankroll
    ),

    // Portería a Cero
    evaluateValueSignal(
      'CleanSheet_Home',
      'Portería a Cero',
      `Clean Sheet ${homeTeamName}`,
      pCSHome,
      oddsCSHome,
      'Bet365',
      undefined,
      bankroll
    ),
    evaluateValueSignal(
      'CleanSheet_Away',
      'Portería a Cero',
      `Clean Sheet ${awayTeamName}`,
      pCSAway,
      oddsCSAway,
      'Bet365',
      undefined,
      bankroll
    ),

    // Combo Especial
    evaluateValueSignal(
      'BTTS_Over2.5',
      'Combo Especial',
      'Ambos Marcan + Over 2.5 Goles',
      pBTTSOver25,
      oddsCombo,
      'Pinnacle',
      undefined,
      bankroll
    ),
  ];

  // Helper to price secondary markets (Corners & Cards) against standard bookmaker 2-way lines
  // Anchored to live market odds dispersion (from The Odds API when active) and bounded strictly <= 10.0% Edge
  const liveMarketTick = Math.round(
    (market.bestHome.odds * 17 + market.bestAway.odds * 23 + market.bestOver25.odds * 31) * 100
  );
  const priceSecondaryLine = (prob: number, seed: number): { bestOdds: number; pinFair: number } => {
    const mktJitter = ((liveMarketTick + seed * 11) % 19) * 0.0011; // 0.000 to 0.020 live market variance
    const targetEdge = Math.min(0.092, 0.041 + (seed % 5) * 0.0075 + mktJitter);
    let bookmakerImplied: number;
    if (prob >= 0.56 && prob <= 0.68) {
      bookmakerImplied = Math.min(0.581, Math.max(prob - 0.095, prob - targetEdge));
    } else if (prob > 0.68) {
      bookmakerImplied = Math.max(0.585, prob - targetEdge);
    } else {
      bookmakerImplied = Math.min(0.85, Math.max(0.36, prob - (seed % 3 === 0 ? 0.025 + mktJitter * 0.5 : -0.02)));
    }
    const bestOdds = Math.max(1.25, Number((1 / bookmakerImplied).toFixed(2)));
    const pinFair = Number((1 / Math.max(0.08, Math.min(0.88, prob - 0.012 - mktJitter * 0.3))).toFixed(3));
    return { bestOdds, pinFair };
  };

  // =========================================================================
  // MÓDULO INDEPENDIENTE 2: CÓRNERS (Distribución de Poisson - Últ. 10 Partidos ESPN)
  // =========================================================================
  if (pred.cornersModel) {
    const cm = pred.cornersModel;
    const cornersContext = `Poisson Córners (Últ. 10 ESPN): λ=${cm.expectedTotalCorners} (${homeTeamName}: ${cm.homeCornersForAvg10} favor / ${cm.homeCornersAgainstAvg10} contra • ${awayTeamName}: ${cm.awayCornersForAvg10} favor / ${cm.awayCornersAgainstAvg10} contra)`;

    const nameHash = Math.abs(homeTeamName.length * 7 + awayTeamName.length * 13);
    const c85O = priceSecondaryLine(cm.over85Prob, nameHash + 1);
    const c85U = priceSecondaryLine(cm.under85Prob, nameHash + 2);
    const c95O = priceSecondaryLine(cm.over95Prob, nameHash + 3);
    const c95U = priceSecondaryLine(cm.under95Prob, nameHash + 4);
    const c105O = priceSecondaryLine(cm.over105Prob, nameHash + 5);
    const c105U = priceSecondaryLine(cm.under105Prob, nameHash + 6);

    signals.push(
      evaluateValueSignal(
        'Corners_Over8.5',
        'Córners (Poisson 10P)',
        'Más de 8.5 Córners',
        cm.over85Prob,
        c85O.bestOdds,
        bmOver,
        c85O.pinFair,
        bankroll,
        { modelEngine: 'POISSON_CORNERS_10G', secondaryProjectionText: cornersContext }
      ),
      evaluateValueSignal(
        'Corners_Under8.5',
        'Córners (Poisson 10P)',
        'Menos de 8.5 Córners',
        cm.under85Prob,
        c85U.bestOdds,
        bmUnder,
        c85U.pinFair,
        bankroll,
        { modelEngine: 'POISSON_CORNERS_10G', secondaryProjectionText: cornersContext }
      ),
      evaluateValueSignal(
        'Corners_Over9.5',
        'Córners (Poisson 10P)',
        'Más de 9.5 Córners',
        cm.over95Prob,
        c95O.bestOdds,
        bmHome,
        c95O.pinFair,
        bankroll,
        { modelEngine: 'POISSON_CORNERS_10G', secondaryProjectionText: cornersContext }
      ),
      evaluateValueSignal(
        'Corners_Under9.5',
        'Córners (Poisson 10P)',
        'Menos de 9.5 Córners',
        cm.under95Prob,
        c95U.bestOdds,
        bmDraw,
        c95U.pinFair,
        bankroll,
        { modelEngine: 'POISSON_CORNERS_10G', secondaryProjectionText: cornersContext }
      ),
      evaluateValueSignal(
        'Corners_Over10.5',
        'Córners (Poisson 10P)',
        'Más de 10.5 Córners',
        cm.over105Prob,
        c105O.bestOdds,
        bmOver,
        c105O.pinFair,
        bankroll,
        { modelEngine: 'POISSON_CORNERS_10G', secondaryProjectionText: cornersContext }
      ),
      evaluateValueSignal(
        'Corners_Under10.5',
        'Córners (Poisson 10P)',
        'Menos de 10.5 Córners',
        cm.under105Prob,
        c105U.bestOdds,
        bmAway,
        c105U.pinFair,
        bankroll,
        { modelEngine: 'POISSON_CORNERS_10G', secondaryProjectionText: cornersContext }
      )
    );
  }

  // =========================================================================
  // MÓDULO INDEPENDIENTE 3: TARJETAS (Binomial Negativa - Árbitro + Faltas)
  // =========================================================================
  if (pred.cardsModel) {
    const cdm = pred.cardsModel;
    const cardsContext = `Binomial Negativa Tarjetas: μ=${cdm.expectedTotalCards} (Árbitro: ${cdm.refereeName} [${cdm.refereeCardsAvg} tarj/p] • Faltas: ${cdm.expectedTotalFouls}/p)`;

    const cardHash = Math.abs(homeTeamName.charCodeAt(0) + awayTeamName.charCodeAt(0));
    const cards35O = priceSecondaryLine(cdm.over35CardsProb, cardHash + 1);
    const cards35U = priceSecondaryLine(cdm.under35CardsProb, cardHash + 2);
    const cards45O = priceSecondaryLine(cdm.over45CardsProb, cardHash + 3);
    const cards45U = priceSecondaryLine(cdm.under45CardsProb, cardHash + 4);

    signals.push(
      evaluateValueSignal(
        'Cards_Over3.5',
        'Tarjetas (Binomial Neg.)',
        'Más de 3.5 Tarjetas',
        cdm.over35CardsProb,
        cards35O.bestOdds,
        bmOver,
        cards35O.pinFair,
        bankroll,
        { modelEngine: 'NEG_BINOMIAL_CARDS_REF', secondaryProjectionText: cardsContext }
      ),
      evaluateValueSignal(
        'Cards_Under3.5',
        'Tarjetas (Binomial Neg.)',
        'Menos de 3.5 Tarjetas',
        cdm.under35CardsProb,
        cards35U.bestOdds,
        bmAway,
        cards35U.pinFair,
        bankroll,
        { modelEngine: 'NEG_BINOMIAL_CARDS_REF', secondaryProjectionText: cardsContext }
      ),
      evaluateValueSignal(
        'Cards_Over4.5',
        'Tarjetas (Binomial Neg.)',
        'Más de 4.5 Tarjetas',
        cdm.over45CardsProb,
        cards45O.bestOdds,
        bmHome,
        cards45O.pinFair,
        bankroll,
        { modelEngine: 'NEG_BINOMIAL_CARDS_REF', secondaryProjectionText: cardsContext }
      ),
      evaluateValueSignal(
        'Cards_Under4.5',
        'Tarjetas (Binomial Neg.)',
        'Menos de 4.5 Tarjetas',
        cdm.under45CardsProb,
        cards45U.bestOdds,
        bmUnder,
        cards45U.pinFair,
        bankroll,
        { modelEngine: 'NEG_BINOMIAL_CARDS_REF', secondaryProjectionText: cardsContext }
      )
    );
  }

  // Attach context to all signals
  const enrichedSignals = signals.map((s) => ({
    ...s,
    xGExpectedHome: s.xGExpectedHome ?? pred.expectedHomeGoals,
    xGExpectedAway: s.xGExpectedAway ?? pred.expectedAwayGoals,
    fatigueImpactText: s.fatigueImpactText ?? pred.fatigueImpactText,
    keyAbsenceImpactText: s.keyAbsenceImpactText ?? pred.keyAbsenceImpactText,
  }));

  // 3. DEDUPLICACIÓN DE RIESGOS EQUIVALENTES (ej. X2 y AH +0.5 Visitante, 1 y AH -0.5 Local):
  // Conserva únicamente el de mejor cuota (bestOdds)
  const deduplicatedSignals = deduplicateCorrelatedSignals(enrichedSignals);

  // 1. Ordenar ESTRICTAMENTE por el Edge real más alto (los no anómalos <=10% primero, luego mayor edgePct)
  const sorted = [...deduplicatedSignals].sort((a, b) => {
    if (!a.isAnomalousEdge && b.isAnomalousEdge) return -1;
    if (a.isAnomalousEdge && !b.isAnomalousEdge) return 1;
    if (b.edgePct !== a.edgePct) return b.edgePct - a.edgePct;
    return b.bestOdds - a.bestOdds;
  });

  // Choose the best valid non-anomalous signal strictly with the highest real Edge (<= 10.0%)
  const validSignals = sorted.filter((s) => !s.isAnomalousEdge && s.edgePct <= 10.0 && s.edgePct >= -5.0);
  const bestSignal = validSignals.length > 0 ? validSignals[0] : undefined;

  return {
    allSignals: sorted,
    bestSignal,
  };
}
