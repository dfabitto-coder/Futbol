/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AuditLogEntry,
  EvaluatedMatch,
  Match,
  ModelVersionRecord,
  ModelWeights,
  QuantitativeFactors,
  TeamStats,
} from '../types/football';
import { calculateDixonColes, DixonColesResult } from './dixonColes';
import { calculateCornersPoissonModel, CornersModelProjection } from './cornersModel';
import { calculateCardsNegativeBinomialModel, CardsModelProjection } from './cardsModel';

export const CURRENT_MODEL_VERSION = 'v2.6.4-supervisado';

export const DEFAULT_MODEL_WEIGHTS: ModelWeights = {
  xGAttack: 0.19,
  xGDefense: 0.15,
  homeAdvantage: 0.13,
  homeAwayRecord: 0.07,
  h2hHistory: 0.06,
  possessionEfficiency: 0.05,
  restFatigue: 0.04,
  keyAbsence: 0.04,
  defensiveSolidity: 0.04,
  momentum: 0.04,
  eloDelta: 0.03,
  competitiveContext: 0.03,
  shotConversion: 0.05,
  cleanSheetStreak: 0.04,
  travelFatigue: 0.03,
  volatilityIndex: 0.03,
  lastCalibrated: '2026-10-19T18:00:00Z',
  calibrationIterations: 54,
  version: CURRENT_MODEL_VERSION,
};

const LEAGUE_BASE_HOME = 1.46;
const LEAGUE_BASE_AWAY = 1.16;

export function parseFormPoints(form?: string): number {
  if (!form) return 1.4;
  let pts = 0;
  const chars = form.toUpperCase().split('');
  for (const c of chars) {
    if (c === 'W') pts += 3;
    else if (c === 'D') pts += 1;
  }
  return pts / Math.max(1, chars.length);
}

export function computeQuantitativeFactors(
  home: TeamStats,
  away: TeamStats
): QuantitativeFactors {
  const homeXG = home.xGAvg ?? (home.goalsFor && home.gamesPlayed ? home.goalsFor / home.gamesPlayed : 1.45);
  const awayXG = away.xGAvg ?? (away.goalsFor && away.gamesPlayed ? away.goalsFor / away.gamesPlayed : 1.25);
  const xGAttackFactor = (homeXG - awayXG) / 1.5;

  const homeXGAgainst = home.xGAgainstAvg ?? (home.goalsAgainst && home.gamesPlayed ? home.goalsAgainst / home.gamesPlayed : 1.25);
  const awayXGAgainst = away.xGAgainstAvg ?? (away.goalsAgainst && away.gamesPlayed ? away.goalsAgainst / away.gamesPlayed : 1.45);
  const xGDefenseFactor = (awayXGAgainst - homeXGAgainst) / 1.5;

  const homeWinRate = home.homeWinPct ?? (home.wins && home.gamesPlayed ? (home.wins / home.gamesPlayed) * 1.15 : 0.46);
  const homeAdvantageFactor = (homeWinRate - 0.40) * 1.8;

  const awayWinRate = away.awayWinPct ?? (away.wins && away.gamesPlayed ? (away.wins / away.gamesPlayed) * 0.85 : 0.28);
  const homeAwayRecordFactor = homeWinRate - awayWinRate;

  const homePoss = home.possessionAvg ?? 50.0;
  const awayPoss = away.possessionAvg ?? 50.0;
  const homeSOT = home.shotsOnTargetAvg ?? 4.8;
  const awaySOT = away.shotsOnTargetAvg ?? 3.9;
  const possessionShotEfficiency = (homePoss - awayPoss) / 100 + (homeSOT - awaySOT) / 6.0;

  const homeRest = home.restDays ?? 6;
  const awayRest = away.restDays ?? 6;
  const restAndFatigueFactor = Math.max(-0.5, Math.min(0.5, (homeRest - awayRest) * 0.08));

  let keyAbsencePenalty = 0;
  if (home.keyPlayerMissing) keyAbsencePenalty -= 0.12;
  if (away.keyPlayerMissing) keyAbsencePenalty += 0.12;

  const homeCS = home.cleanSheetsPct ?? 0.32;
  const awayCS = away.cleanSheetsPct ?? 0.25;
  const homeLateConceded = home.lateGoalsConcededPct ?? 0.22;
  const awayLateConceded = away.lateGoalsConcededPct ?? 0.28;
  const defensiveSolidity = homeCS - awayCS + (awayLateConceded - homeLateConceded);

  const homeFormPts = parseFormPoints(home.form);
  const awayFormPts = parseFormPoints(away.form);
  const recentMomentumFactor = (homeFormPts - awayFormPts) / 3.0;

  const homeElo = home.eloRating ?? 1650;
  const awayElo = away.eloRating ?? 1600;
  const marketEloDelta = (homeElo - awayElo) / 400;

  const h2hHistoryFactor = marketEloDelta * 0.3 + recentMomentumFactor * 0.2;

  const homePos = home.tablePosition ?? 8;
  const awayPos = away.tablePosition ?? 11;
  const competitiveContext = (awayPos - homePos) / 20.0;

  // 13. Shot Conversion Efficiency (goals per shot on target)
  const homeConv = (home.goalsFor && home.shotsOnTargetAvg) ? (home.goalsFor / Math.max(1, home.shotsOnTargetAvg * (home.gamesPlayed || 10))) : 0.28;
  const awayConv = (away.goalsFor && away.shotsOnTargetAvg) ? (away.goalsFor / Math.max(1, away.shotsOnTargetAvg * (away.gamesPlayed || 10))) : 0.25;
  const shotConversionFactor = (homeConv - awayConv) * 2.0;

  // 14. Clean Sheet Streak & Defensive Resilience
  const cleanSheetStreakFactor = ((home.cleanSheetsPct ?? 0.3) - (away.cleanSheetsPct ?? 0.25)) * 1.5;

  // 15. Travel & Away Displacement Friction
  const travelFatigueFactor = 0.08;

  // 16. Match Volatility & Goal Dispersion Index
  const volatilityIndexFactor = Math.abs((homeXG + awayXG) - 2.65) / 2.0;

  return {
    xGAttackFactor: Number(xGAttackFactor.toFixed(3)),
    xGDefenseFactor: Number(xGDefenseFactor.toFixed(3)),
    homeAdvantageFactor: Number(homeAdvantageFactor.toFixed(3)),
    homeAwayRecordFactor: Number(homeAwayRecordFactor.toFixed(3)),
    h2hHistoryFactor: Number(h2hHistoryFactor.toFixed(3)),
    possessionShotEfficiency: Number(possessionShotEfficiency.toFixed(3)),
    restAndFatigueFactor: Number(restAndFatigueFactor.toFixed(3)),
    keyAbsencePenalty: Number(keyAbsencePenalty.toFixed(3)),
    defensiveSolidity: Number(defensiveSolidity.toFixed(3)),
    recentMomentumFactor: Number(recentMomentumFactor.toFixed(3)),
    marketEloDelta: Number(marketEloDelta.toFixed(3)),
    competitiveContext: Number(competitiveContext.toFixed(3)),
    shotConversionFactor: Number(shotConversionFactor.toFixed(3)),
    cleanSheetStreakFactor: Number(cleanSheetStreakFactor.toFixed(3)),
    travelFatigueFactor: Number(travelFatigueFactor.toFixed(3)),
    volatilityIndexFactor: Number(volatilityIndexFactor.toFixed(3)),
  };
}

export function calculateExpectedGoals(
  factors: QuantitativeFactors,
  weights: ModelWeights
): { lambda: number; mu: number } {
  const netHomeAdvantage =
    factors.xGAttackFactor * (weights.xGAttack ?? 0.19) +
    factors.xGDefenseFactor * (weights.xGDefense ?? 0.15) +
    factors.homeAdvantageFactor * (weights.homeAdvantage ?? 0.13) +
    factors.homeAwayRecordFactor * (weights.homeAwayRecord ?? 0.07) +
    factors.h2hHistoryFactor * (weights.h2hHistory ?? 0.06) +
    factors.possessionShotEfficiency * (weights.possessionEfficiency ?? 0.05) +
    factors.restAndFatigueFactor * (weights.restFatigue ?? 0.04) +
    factors.keyAbsencePenalty * (weights.keyAbsence ?? 0.04) +
    factors.defensiveSolidity * (weights.defensiveSolidity ?? 0.04) +
    factors.recentMomentumFactor * (weights.momentum ?? 0.04) +
    factors.marketEloDelta * (weights.eloDelta ?? 0.03) +
    factors.competitiveContext * (weights.competitiveContext ?? 0.03) +
    factors.shotConversionFactor * (weights.shotConversion ?? 0.05) +
    factors.cleanSheetStreakFactor * (weights.cleanSheetStreak ?? 0.04) +
    factors.travelFatigueFactor * (weights.travelFatigue ?? 0.03) +
    factors.volatilityIndexFactor * (weights.volatilityIndex ?? 0.03);

  const lambda = Math.max(0.3, LEAGUE_BASE_HOME + netHomeAdvantage * 1.15);
  const mu = Math.max(0.2, LEAGUE_BASE_AWAY - netHomeAdvantage * 0.95);

  return {
    lambda: Number(lambda.toFixed(3)),
    mu: Number(mu.toFixed(3)),
  };
}

export function computeTopDrivers(
  factors: QuantitativeFactors,
  weights: ModelWeights
): Array<{ factorName: string; impact: string; weight: number }> {
  const contributions = [
    { factorName: 'xG Diferencial Ataque', value: factors.xGAttackFactor * weights.xGAttack, weight: weights.xGAttack },
    { factorName: 'xG Defensa / Concedidos', value: factors.xGDefenseFactor * weights.xGDefense, weight: weights.xGDefense },
    { factorName: 'Factor Localía', value: factors.homeAdvantageFactor * weights.homeAdvantage, weight: weights.homeAdvantage },
    { factorName: 'Récord Casa vs Visita', value: factors.homeAwayRecordFactor * weights.homeAwayRecord, weight: weights.homeAwayRecord },
    { factorName: 'Posesión y Tiros a Puerta', value: factors.possessionShotEfficiency * weights.possessionEfficiency, weight: weights.possessionEfficiency },
    { factorName: 'Momentum / Racha Reciente', value: factors.recentMomentumFactor * weights.momentum, weight: weights.momentum },
    { factorName: 'Diferencial Elo / Plantilla', value: factors.marketEloDelta * weights.eloDelta, weight: weights.eloDelta },
    { factorName: 'Solidez Defensiva (Min 70-90)', value: factors.defensiveSolidity * weights.defensiveSolidity, weight: weights.defensiveSolidity },
  ];

  contributions.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

  return contributions.slice(0, 4).map((c) => ({
    factorName: c.factorName,
    impact: c.value > 0.02 ? 'Favorable Local' : c.value < -0.02 ? 'Favorable Visitante' : 'Neutro / Equilibrado',
    weight: Number((c.weight * 100).toFixed(1)),
  }));
}

export function calculatePoissonTail(mean: number, threshold: number): number {
  if (mean <= 0) return 0.05;
  let sumBelow = 0;
  for (let k = 0; k < threshold; k++) {
    let logP = -mean + k * Math.log(mean);
    for (let i = 1; i <= k; i++) logP -= Math.log(i);
    sumBelow += Math.exp(logP);
  }
  return Math.max(0.04, Math.min(0.96, Number((1 - sumBelow).toFixed(3))));
}

export function runModelInference(
  home: TeamStats,
  away: TeamStats,
  weights: ModelWeights = DEFAULT_MODEL_WEIGHTS,
  refereeInfo?: { name?: string; cardsAvg?: number }
): {
  dixonColes: DixonColesResult;
  cornersModel: CornersModelProjection;
  cardsModel: CardsModelProjection;
  factors: QuantitativeFactors;
  lambda: number;
  mu: number;
  expectedCorners: number;
  over85CornersProb: number;
  under85CornersProb: number;
  over95CornersProb: number;
  under95CornersProb: number;
  over105CornersProb: number;
  under105CornersProb: number;
  expectedCards: number;
  over35CardsProb: number;
  under35CardsProb: number;
  over45CardsProb: number;
  under45CardsProb: number;
  topDrivers: Array<{ factorName: string; impact: string; weight: number }>;
  confidenceInterval: { minProb: number; maxProb: number };
} {
  // 1. GOLES (1X2, O/U, BTTS): Dixon-Coles Bivariate Poisson Matrix
  const factors = computeQuantitativeFactors(home, away);
  const { lambda, mu } = calculateExpectedGoals(factors, weights);
  const dixonColes = calculateDixonColes(lambda, mu, -0.11);
  const topDrivers = computeTopDrivers(factors, weights);

  // 2. CÓRNERS: Independent Poisson distribution from last 10 matches For/Against averages (ESPN)
  const cornersModel = calculateCornersPoissonModel(home, away);

  // 3. TARJETAS: Independent Negative Binomial distribution from Referee Cards Avg + Teams Fouls
  const cardsModel = calculateCardsNegativeBinomialModel(home, away, refereeInfo);

  // Confidence interval (+/- 3.5% uncertainty range)
  const maxP = Math.max(dixonColes.homeProb, dixonColes.awayProb, dixonColes.drawProb);
  const confidenceInterval = {
    minProb: Math.max(0.05, Number((maxP - 0.035).toFixed(3))),
    maxProb: Math.min(0.95, Number((maxP + 0.035).toFixed(3))),
  };

  return {
    dixonColes,
    cornersModel,
    cardsModel,
    factors,
    lambda,
    mu,
    expectedCorners: cornersModel.expectedTotalCorners,
    over85CornersProb: cornersModel.over85Prob,
    under85CornersProb: cornersModel.under85Prob,
    over95CornersProb: cornersModel.over95Prob,
    under95CornersProb: cornersModel.under95Prob,
    over105CornersProb: cornersModel.over105Prob,
    under105CornersProb: cornersModel.under105Prob,
    expectedCards: cardsModel.expectedTotalCards,
    over35CardsProb: cardsModel.over35CardsProb,
    under35CardsProb: cardsModel.under35CardsProb,
    over45CardsProb: cardsModel.over45CardsProb,
    under45CardsProb: cardsModel.under45CardsProb,
    topDrivers,
    confidenceInterval,
  };
}

export interface MatchCalibrationContext {
  actualOutcome: '1' | 'X' | '2';
  homeGoals?: number;
  awayGoals?: number;
  actualCorners?: number;
  actualCards?: number;
  predictedHomeProb?: number;
  predictedDrawProb?: number;
  predictedAwayProb?: number;
  expectedHomeGoals?: number;
  expectedAwayGoals?: number;
  predictedOver25Prob?: number;
  predictedBttsProb?: number;
  expectedCorners?: number;
  expectedCards?: number;
}

/**
 * Supervised multi-market calibration update via bounded gradient descent
 * Adjusts weights across: 1X2, Total Goals (Over/Under/BTTS), Corners & Cards.
 */
export function calibrateWeights(
  currentWeights: ModelWeights,
  factors: QuantitativeFactors,
  contextOrOutcome: '1' | 'X' | '2' | MatchCalibrationContext,
  legacyHomeProb: number = 0.45,
  legacyDrawProb: number = 0.28,
  legacyAwayProb: number = 0.27,
  learningRate: number = 0.015
): { updatedWeights: ModelWeights; deltas: Record<string, { from: number; to: number }> } {
  // Normalize context
  const ctx: MatchCalibrationContext =
    typeof contextOrOutcome === 'object'
      ? contextOrOutcome
      : {
          actualOutcome: contextOrOutcome,
          predictedHomeProb: legacyHomeProb,
          predictedDrawProb: legacyDrawProb,
          predictedAwayProb: legacyAwayProb,
        };

  const actualOutcome = ctx.actualOutcome;
  const pHome = ctx.predictedHomeProb ?? legacyHomeProb;
  const pAway = ctx.predictedAwayProb ?? legacyAwayProb;

  // 1. Outcome error (1X2)
  const targetHome = actualOutcome === '1' ? 1 : 0;
  const targetAway = actualOutcome === '2' ? 1 : 0;
  const outcomeError = (targetHome - pHome) - (targetAway - pAway);

  // 2. Goals error (Over/Under & BTTS)
  const homeGoals = ctx.homeGoals ?? (actualOutcome === '1' ? 2 : actualOutcome === 'X' ? 1 : 0);
  const awayGoals = ctx.awayGoals ?? (actualOutcome === '2' ? 2 : actualOutcome === 'X' ? 1 : 0);
  const totalGoals = homeGoals + awayGoals;
  const expGoals = (ctx.expectedHomeGoals ?? 1.4) + (ctx.expectedAwayGoals ?? 1.1);
  const goalsError = Math.max(-1.0, Math.min(1.0, (totalGoals - expGoals) / 2.0));

  // 3. Corners error (solo si existen córners reales reportados; nunca inventar datos)
  const hasRealCorners = ctx.actualCorners !== undefined && ctx.actualCorners !== null && ctx.actualCorners > 0;
  const expCorners = ctx.expectedCorners ?? 9.5;
  const cornersError = hasRealCorners
    ? Math.max(-1.0, Math.min(1.0, (ctx.actualCorners! - expCorners) / 4.0))
    : 0;

  // 4. Cards error (solo si existen tarjetas reales reportadas; nunca inventar datos)
  const hasRealCards = ctx.actualCards !== undefined && ctx.actualCards !== null && ctx.actualCards > 0;
  const expCards = ctx.expectedCards ?? 4.0;
  const cardsError = hasRealCards
    ? Math.max(-1.0, Math.min(1.0, (ctx.actualCards! - expCards) / 2.5))
    : 0;

  // Soft gradient clipping (Huber-style) prevents erratic reactions to freak upsets
  const maxGradientStep = 0.60;
  const clippedOutcomeError = Math.max(-maxGradientStep, Math.min(maxGradientStep, outcomeError));

  // Adaptive decay factor based on iterations to ensure convergence without variance explosion
  const iterations = currentWeights.calibrationIterations || 50;
  const adaptiveLR = learningRate * (50 / (50 + Math.min(iterations, 300) * 0.04));

  const keys: Array<keyof ModelWeights> = [
    'xGAttack',
    'xGDefense',
    'homeAdvantage',
    'homeAwayRecord',
    'h2hHistory',
    'possessionEfficiency',
    'restFatigue',
    'keyAbsence',
    'defensiveSolidity',
    'momentum',
    'eloDelta',
    'competitiveContext',
    'shotConversion',
    'cleanSheetStreak',
    'travelFatigue',
    'volatilityIndex',
  ];

  const rawUpdated: Record<string, number> = {};
  const deltas: Record<string, { from: number; to: number }> = {};

  keys.forEach((k) => {
    const prev = typeof currentWeights[k] === 'number' ? (currentWeights[k] as number) : 0.05;
    let factorDelta = 0;

    // Multi-Market gradient assignment:
    switch (k) {
      // Markets 1X2 & Matchup
      case 'homeAdvantage':
      case 'homeAwayRecord':
      case 'h2hHistory':
      case 'momentum':
      case 'eloDelta':
        factorDelta = adaptiveLR * clippedOutcomeError * (factors[k === 'homeAdvantage' ? 'homeAdvantageFactor' : k === 'homeAwayRecord' ? 'homeAwayRecordFactor' : k === 'h2hHistory' ? 'h2hHistoryFactor' : k === 'momentum' ? 'recentMomentumFactor' : 'marketEloDelta'] || 0.1);
        break;

      // Markets Goles (Over/Under & BTTS)
      case 'xGAttack':
      case 'shotConversion':
        factorDelta = adaptiveLR * goalsError * 0.6;
        break;
      case 'xGDefense':
      case 'defensiveSolidity':
      case 'cleanSheetStreak':
        factorDelta = -adaptiveLR * goalsError * 0.6;
        break;

      // Markets Córners & Ritmo de posesión
      case 'possessionEfficiency':
        factorDelta = adaptiveLR * cornersError * 0.5 + adaptiveLR * clippedOutcomeError * 0.2;
        break;
      case 'volatilityIndex':
        factorDelta = adaptiveLR * (goalsError * 0.4 + cornersError * 0.3);
        break;

      // Markets Tarjetas & Disciplina/Tensión
      case 'competitiveContext':
        factorDelta = adaptiveLR * cardsError * 0.6;
        break;
      case 'keyAbsence':
        factorDelta = adaptiveLR * (cardsError * 0.3 - goalsError * 0.2);
        break;

      default:
        factorDelta = adaptiveLR * clippedOutcomeError * 0.1;
        break;
    }

    // Strict clamp: maximum adjustment per match is bounded to ±0.005 (±0.5%)
    const clampedDelta = Math.max(-0.005, Math.min(0.005, factorDelta));

    // Safety bounds: factors stay within [1%, 40%]
    const next = Math.max(0.01, Math.min(0.40, prev + clampedDelta));
    rawUpdated[k] = next;
  });

  const sum = Object.values(rawUpdated).reduce((acc, curr) => acc + curr, 0) || 1;

  const finalWeights: any = { ...currentWeights };
  keys.forEach((k) => {
    const prev = typeof currentWeights[k] === 'number' ? (currentWeights[k] as number) : 0.05;
    const normalized = Number((rawUpdated[k] / sum).toFixed(4));
    finalWeights[k] = normalized;
    if (Math.abs(normalized - prev) > 0.0003) {
      deltas[k] = { from: prev, to: normalized };
    }
  });

  const nextIterations = (currentWeights.calibrationIterations || 48) + 1;
  finalWeights.calibrationIterations = nextIterations;
  finalWeights.lastCalibrated = new Date().toISOString();
  finalWeights.version = `v2.6.${nextIterations}`;

  return {
    updatedWeights: finalWeights as ModelWeights,
    deltas,
  };
}

/**
 * Calculates Brier score: (1/3) * sum((p_i - y_i)^2)
 */
export function calculateBrierScore(
  probs: { p1: number; pX: number; p2: number },
  actual: '1' | 'X' | '2'
): number {
  const y1 = actual === '1' ? 1 : 0;
  const yX = actual === 'X' ? 1 : 0;
  const y2 = actual === '2' ? 1 : 0;

  const score = (Math.pow(probs.p1 - y1, 2) + Math.pow(probs.pX - yX, 2) + Math.pow(probs.p2 - y2, 2)) / 3.0;
  return Number(score.toFixed(4));
}

/**
 * Calculates Log-Loss: -ln(prob of actual outcome)
 */
export function calculateLogLoss(
  probs: { p1: number; pX: number; p2: number },
  actual: '1' | 'X' | '2'
): number {
  const p = actual === '1' ? probs.p1 : actual === 'X' ? probs.pX : probs.p2;
  const safeP = Math.max(0.005, Math.min(0.995, p));
  return Number((-Math.log(safeP)).toFixed(4));
}
