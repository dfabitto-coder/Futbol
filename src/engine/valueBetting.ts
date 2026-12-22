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
      oddsAvailable: false,
      has1X2Odds: false,
      hasOverUnder25Odds: false,
      statusMessage: 'Cuotas no disponibles',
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
    if (
      typeof item.home === 'number' && item.home > 1.01 &&
      typeof item.draw === 'number' && item.draw > 1.01 &&
      typeof item.away === 'number' && item.away > 1.01
    ) {
      sumH += item.home;
      sumD += item.draw;
      sumA += item.away;
      count1x2++;

      if (item.home > bestH.odds) bestH = { odds: item.home, bookmaker: item.bookmaker };
      if (item.draw > bestD.odds) bestD = { odds: item.draw, bookmaker: item.bookmaker };
      if (item.away > bestA.odds) bestA = { odds: item.away, bookmaker: item.bookmaker };
    }

    if (
      typeof item.over25 === 'number' && item.over25 > 1.01 &&
      typeof item.under25 === 'number' && item.under25 > 1.01
    ) {
      sumO += item.over25;
      sumU += item.under25;
      countOU++;

      if (item.over25 > bestO.odds) bestO = { odds: item.over25, bookmaker: item.bookmaker };
      if (item.under25 > bestU.odds) bestU = { odds: item.under25, bookmaker: item.bookmaker };
    }
  }

  const has1X2Odds = count1x2 > 0;
  const hasOverUnder25Odds = countOU > 0;
  const oddsAvailable = has1X2Odds || hasOverUnder25Odds;

  const analysis: MarketAnalysis = {
    oddsAvailable,
    has1X2Odds,
    hasOverUnder25Odds,
    ...(oddsAvailable ? {} : { statusMessage: 'Cuotas no disponibles' }),
    ...(has1X2Odds
      ? {
          consensusHome: Number((sumH / count1x2).toFixed(2)),
          consensusDraw: Number((sumD / count1x2).toFixed(2)),
          consensusAway: Number((sumA / count1x2).toFixed(2)),
          bestHome: bestH,
          bestDraw: bestD,
          bestAway: bestA,
        }
      : {}),
    ...(hasOverUnder25Odds
      ? {
          consensusOver25: Number((sumO / countOU).toFixed(2)),
          consensusUnder25: Number((sumU / countOU).toFixed(2)),
          bestOver25: bestO,
          bestUnder25: bestU,
        }
      : {}),
  };

  if (
    pinnacleOdds &&
    typeof pinnacleOdds.home === 'number' && pinnacleOdds.home > 1.01 &&
    typeof pinnacleOdds.draw === 'number' && pinnacleOdds.draw > 1.01 &&
    typeof pinnacleOdds.away === 'number' && pinnacleOdds.away > 1.01
  ) {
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
  } else if (
    has1X2Odds &&
    analysis.consensusHome &&
    analysis.consensusDraw &&
    analysis.consensusAway
  ) {
    const devigConsensus = devigMultiplicative([
      analysis.consensusHome,
      analysis.consensusDraw,
      analysis.consensusAway,
    ]);
    analysis.pinnacleFairHome = devigConsensus.fairOdds[0];
    analysis.pinnacleFairDraw = devigConsensus.fairOdds[1];
    analysis.pinnacleFairAway = devigConsensus.fairOdds[2];
    analysis.pinnacleMarginPct = devigConsensus.marginPct;
  }

  if (
    pinnacleOdds &&
    typeof pinnacleOdds.over25 === 'number' && pinnacleOdds.over25 > 1.01 &&
    typeof pinnacleOdds.under25 === 'number' && pinnacleOdds.under25 > 1.01
  ) {
    const devigOU = devigMultiplicative([pinnacleOdds.over25, pinnacleOdds.under25]);
    analysis.pinnacleFairOver25 = devigOU.fairOdds[0];
    analysis.pinnacleFairUnder25 = devigOU.fairOdds[1];
  } else if (
    hasOverUnder25Odds &&
    analysis.consensusOver25 &&
    analysis.consensusUnder25
  ) {
    const devigConsensusOU = devigMultiplicative([
      analysis.consensusOver25,
      analysis.consensusUnder25,
    ]);
    analysis.pinnacleFairOver25 = devigConsensusOU.fairOdds[0];
    analysis.pinnacleFairUnder25 = devigConsensusOU.fairOdds[1];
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

  // Opening odds: solo si se recibió cuota real de apertura (no fabricar movimiento)
  const openingOdds =
    additionalMeta?.openingOdds && additionalMeta.openingOdds > 1.01
      ? additionalMeta.openingOdds
      : undefined;

  const oddsMovementPct =
    openingOdds !== undefined
      ? Number((((bestOdds - openingOdds) / openingOdds) * 100).toFixed(1))
      : undefined;
  const oddsMovement: 'DROPPING' | 'STABLE' | 'DRIFTING' | undefined =
    oddsMovementPct === undefined
      ? undefined
      : oddsMovementPct <= -1.8
      ? 'DROPPING'
      : oddsMovementPct >= 2.2
      ? 'DRIFTING'
      : 'STABLE';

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
  // Solo se generan señales para mercados con cuotas REALES exactas recibidas de ESPN o The Odds API.
  // Si no hay cuotas reales para un mercado, NO se fabrican ni derivan precios.
  if (!market || !market.oddsAvailable) {
    return {
      allSignals: [],
      bestSignal: undefined,
    };
  }

  // CORRECCIÓN 2 (BLOQUEO DE EMPATES ASIMÉTRICOS EN DIXON-COLES):
  // Regla de seguridad matemática: Si un equipo tiene más del 60% de probabilidad de ganar,
  // se ELIMINA automáticamente el pick de "Empate" ('X').
  const hasClearFavoriteOver60 = pred.homeProb > 0.60 || pred.awayProb > 0.60;

  const signals: ValueEdgeSignal[] = [];

  // 1X2 real (solo si existen cuotas reales válidas para 1, X y 2)
  if (
    market.has1X2Odds &&
    market.bestHome && market.bestHome.odds > 1.01 &&
    market.bestDraw && market.bestDraw.odds > 1.01 &&
    market.bestAway && market.bestAway.odds > 1.01
  ) {
    signals.push(
      evaluateValueSignal(
        '1',
        '1X2',
        homeTeamName,
        pred.homeProb,
        market.bestHome.odds,
        market.bestHome.bookmaker,
        market.pinnacleFairHome,
        bankroll
      )
    );
    if (!hasClearFavoriteOver60) {
      signals.push(
        evaluateValueSignal(
          'X',
          '1X2',
          'Empate',
          pred.drawProb,
          market.bestDraw.odds,
          market.bestDraw.bookmaker,
          market.pinnacleFairDraw,
          bankroll
        )
      );
    }
    signals.push(
      evaluateValueSignal(
        '2',
        '1X2',
        awayTeamName,
        pred.awayProb,
        market.bestAway.odds,
        market.bestAway.bookmaker,
        market.pinnacleFairAway,
        bankroll
      )
    );
  }

  // Over / Under 2.5 real (solo si existen cuotas reales exactas de la línea 2.5)
  if (
    market.hasOverUnder25Odds &&
    market.bestOver25 && market.bestOver25.odds > 1.01 &&
    market.bestUnder25 && market.bestUnder25.odds > 1.01
  ) {
    signals.push(
      evaluateValueSignal(
        'Over2.5',
        'Goles (O/U 2.5)',
        'Over 2.5 Goles',
        pred.over25Prob,
        market.bestOver25.odds,
        market.bestOver25.bookmaker,
        market.pinnacleFairOver25,
        bankroll
      ),
      evaluateValueSignal(
        'Under2.5',
        'Goles (O/U 2.5)',
        'Under 2.5 Goles',
        pred.under25Prob,
        market.bestUnder25.odds,
        market.bestUnder25.bookmaker,
        market.pinnacleFairUnder25,
        bankroll
      )
    );
  }

  if (signals.length === 0) {
    return {
      allSignals: [],
      bestSignal: undefined,
    };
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
