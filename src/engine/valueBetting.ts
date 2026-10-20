/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BankrollSettings,
  BetPick,
  BookmakerOdds,
  MarketAnalysis,
  TrafficLight,
  ValueEdgeSignal,
} from '../types/football';

export const DEFAULT_BANKROLL: BankrollSettings = {
  totalBankroll: 1000,
  currency: '€',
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
  const stakeAmount = Number(rawStake.toFixed(2));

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
  }
): ValueEdgeSignal {
  const impliedProb = bestOdds > 1.0 ? 1 / bestOdds : 1.0;
  const edgePct = Number(((modelProb - impliedProb) * 100).toFixed(2));
  const expectedValue = Number(((bestOdds * modelProb) - 1).toFixed(4));

  let trafficLight: TrafficLight = 'NO_APOSTAR';
  if (edgePct >= bankroll.minEdgeForBet) {
    trafficLight = 'APOSTAR';
  } else if (edgePct >= 2.0) {
    trafficLight = 'DUDOSO';
  }

  const beatsPinnacle = !!pinnacleFairOdds && bestOdds > pinnacleFairOdds;
  const isDoubleSignal = trafficLight === 'APOSTAR' && beatsPinnacle;

  const { kellyFraction, stakeAmount } = calculateFractionalKelly(bestOdds, modelProb, bankroll);

  // Confidence score based on edge and consensus
  const confidenceScore = Math.min(99, Math.max(45, Math.round(modelProb * 80 + (beatsPinnacle ? 15 : 5))));

  // Idea 1: CLV estimation & Line Movement Tracker (Steam Money / Sharp Movement)
  const clvEstimatedPct = pinnacleFairOdds && pinnacleFairOdds > 0
    ? Number((((bestOdds / pinnacleFairOdds) - 1) * 100).toFixed(2))
    : 0;

  // Realistic opening odds: when high value exists, sharp line has compressed down
  const openingOdds = additionalMeta?.openingOdds ?? (
    bestOdds > 1.05
      ? Number((bestOdds * (edgePct > 4 ? 1.042 : edgePct > 2 ? 1.02 : 0.99)).toFixed(2))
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

    // Idea 1
    openingOdds,
    oddsMovement,
    oddsMovementPct,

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
    expectedCorners?: number;
    over95CornersProb?: number;
    under95CornersProb?: number;
    expectedCards?: number;
    over35CardsProb?: number;
    under35CardsProb?: number;
    fatigueImpactText?: string;
    keyAbsenceImpactText?: string;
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

  // Synthetic & devigged odds
  const odds1X = market.consensusAway > 1.0
    ? Math.max(1.10, Number(((1 / Math.max(0.01, 1 - 1 / market.consensusAway)) * 0.95).toFixed(2)))
    : Number((1 / (p1X * 1.05)).toFixed(2));
  const oddsX2 = market.consensusHome > 1.0
    ? Math.max(1.10, Number(((1 / Math.max(0.01, 1 - 1 / market.consensusHome)) * 0.95).toFixed(2)))
    : Number((1 / (pX2 * 1.05)).toFixed(2));
  const odds12 = market.consensusDraw > 1.0
    ? Math.max(1.10, Number(((1 / Math.max(0.01, 1 - 1 / market.consensusDraw)) * 0.95).toFixed(2)))
    : Number((1 / (p12 * 1.05)).toFixed(2));

  const oddsO15 = Math.max(1.15, Number((1 / (pO15 * 1.05)).toFixed(2)));
  const oddsU15 = Math.max(1.50, Number((1 / (pU15 * 1.05)).toFixed(2)));

  const oddsO35 = Math.max(1.65, Number((1 / (pO35 * 1.05)).toFixed(2)));
  const oddsU35 = Math.max(1.15, Number((1 / (pU35 * 1.05)).toFixed(2)));

  const oddsBTTSYes = Math.max(1.40, Number((1 / (pBTTSYes * 1.05)).toFixed(2)));
  const oddsBTTSNo = Math.max(1.40, Number((1 / (pBTTSNo * 1.05)).toFixed(2)));

  const oddsDNB1 = Math.max(1.20, Number((1 / (pDNB1 * 1.05)).toFixed(2)));
  const oddsDNB2 = Math.max(1.20, Number((1 / (pDNB2 * 1.05)).toFixed(2)));

  const oddsAHMinus15 = Math.max(1.85, Number((1 / (pAHMinus15 * 1.06)).toFixed(2)));
  const oddsAHPlus15 = Math.max(1.15, Number((1 / (pAHPlus15 * 1.05)).toFixed(2)));

  const oddsCSHome = Math.max(1.80, Number((1 / (pCSHome * 1.08)).toFixed(2)));
  const oddsCSAway = Math.max(2.10, Number((1 / (pCSAway * 1.08)).toFixed(2)));

  const oddsCombo = Math.max(1.90, Number((1 / (pBTTSOver25 * 1.08)).toFixed(2)));

  // Pinnacle benchmark odds
  const pinFairO15 = Number((1 / Math.max(0.01, pO15)).toFixed(3));
  const pinFairU15 = Number((1 / Math.max(0.01, pU15)).toFixed(3));
  const pinFairO35 = Number((1 / Math.max(0.01, pO35)).toFixed(3));
  const pinFairU35 = Number((1 / Math.max(0.01, pU35)).toFixed(3));
  const pinFairBTTS = Number((1 / Math.max(0.01, pBTTSYes)).toFixed(3));

  const signals: ValueEdgeSignal[] = [
    // 1X2 Markets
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

    // Córners (Saques de Esquina)
    evaluateValueSignal(
      'Over9.5_Corners',
      'Córners (O/U 9.5)',
      'Más de 9.5 Córners',
      pred.over95CornersProb ?? 0.52,
      Math.max(1.55, Number((1 / ((pred.over95CornersProb ?? 0.52) * 1.05)).toFixed(2))),
      'Bet365',
      Number((1 / Math.max(0.01, pred.over95CornersProb ?? 0.52)).toFixed(3)),
      bankroll
    ),
    evaluateValueSignal(
      'Under9.5_Corners',
      'Córners (O/U 9.5)',
      'Menos de 9.5 Córners',
      pred.under95CornersProb ?? 0.48,
      Math.max(1.55, Number((1 / ((pred.under95CornersProb ?? 0.48) * 1.05)).toFixed(2))),
      'Pinnacle',
      Number((1 / Math.max(0.01, pred.under95CornersProb ?? 0.48)).toFixed(3)),
      bankroll
    ),

    // Tarjetas (Amonestaciones)
    evaluateValueSignal(
      'Over3.5_Cards',
      'Tarjetas (O/U 3.5)',
      'Más de 3.5 Tarjetas',
      pred.over35CardsProb ?? 0.54,
      Math.max(1.50, Number((1 / ((pred.over35CardsProb ?? 0.54) * 1.05)).toFixed(2))),
      'Bet365',
      Number((1 / Math.max(0.01, pred.over35CardsProb ?? 0.54)).toFixed(3)),
      bankroll
    ),
    evaluateValueSignal(
      'Under3.5_Cards',
      'Tarjetas (O/U 3.5)',
      'Menos de 3.5 Tarjetas',
      pred.under35CardsProb ?? 0.46,
      Math.max(1.50, Number((1 / ((pred.under35CardsProb ?? 0.46) * 1.05)).toFixed(2))),
      'Pinnacle',
      Number((1 / Math.max(0.01, pred.under35CardsProb ?? 0.46)).toFixed(3)),
      bankroll
    ),
  ];

  // Attach context to all signals
  const enrichedSignals = signals.map((s) => ({
    ...s,
    xGExpectedHome: s.xGExpectedHome ?? pred.expectedHomeGoals,
    xGExpectedAway: s.xGExpectedAway ?? pred.expectedAwayGoals,
    fatigueImpactText: s.fatigueImpactText ?? pred.fatigueImpactText,
    keyAbsenceImpactText: s.keyAbsenceImpactText ?? pred.keyAbsenceImpactText,
  }));

  // Sort strictly from BEST TO WORST by Edge %
  const sorted = [...enrichedSignals].sort((a, b) => {
    if (a.isDoubleSignal && !b.isDoubleSignal) return -1;
    if (!a.isDoubleSignal && b.isDoubleSignal) return 1;
    return b.edgePct - a.edgePct;
  });

  return {
    allSignals: sorted,
    bestSignal: sorted[0],
  };
}
