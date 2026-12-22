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
import {
  calculateCornersPoissonModel,
  calibrateCornersModel,
  CornersModelProjection,
  DEFAULT_CORNERS_CALIBRATION,
} from './cornersModel';
import {
  calculateCardsNegativeBinomialModel,
  calibrateCardsModel,
  CardsModelProjection,
  DEFAULT_CARDS_CALIBRATION,
} from './cardsModel';

export const CURRENT_MODEL_VERSION = 'v2.7.0-prospectivo';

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
  cornersCalibration: { ...DEFAULT_CORNERS_CALIBRATION },
  cardsCalibration: { ...DEFAULT_CARDS_CALIBRATION },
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
  // Promedios reales de goles (mezcla temporada + últimos 5 juegos reales cuando existen; undefined si no hay datos)
  const homeSeasonGF =
    home.xGAvg ??
    (home.goalsFor !== undefined && home.gamesPlayed && home.gamesPlayed > 0
      ? home.goalsFor / home.gamesPlayed
      : undefined);
  const awaySeasonGF =
    away.xGAvg ??
    (away.goalsFor !== undefined && away.gamesPlayed && away.gamesPlayed > 0
      ? away.goalsFor / away.gamesPlayed
      : undefined);

  const homeAttackRate =
    homeSeasonGF !== undefined && home.recentGoalsForAvg !== undefined
      ? homeSeasonGF * 0.6 + home.recentGoalsForAvg * 0.4
      : homeSeasonGF ?? home.recentGoalsForAvg;
  const awayAttackRate =
    awaySeasonGF !== undefined && away.recentGoalsForAvg !== undefined
      ? awaySeasonGF * 0.6 + away.recentGoalsForAvg * 0.4
      : awaySeasonGF ?? away.recentGoalsForAvg;

  const xGAttackFactor =
    homeAttackRate !== undefined && awayAttackRate !== undefined
      ? (homeAttackRate - awayAttackRate) / 1.5
      : 0;

  const homeSeasonGA =
    home.xGAgainstAvg ??
    (home.goalsAgainst !== undefined && home.gamesPlayed && home.gamesPlayed > 0
      ? home.goalsAgainst / home.gamesPlayed
      : undefined);
  const awaySeasonGA =
    away.xGAgainstAvg ??
    (away.goalsAgainst !== undefined && away.gamesPlayed && away.gamesPlayed > 0
      ? away.goalsAgainst / away.gamesPlayed
      : undefined);

  const homeDefenseRate =
    homeSeasonGA !== undefined && home.recentGoalsAgainstAvg !== undefined
      ? homeSeasonGA * 0.6 + home.recentGoalsAgainstAvg * 0.4
      : homeSeasonGA ?? home.recentGoalsAgainstAvg;
  const awayDefenseRate =
    awaySeasonGA !== undefined && away.recentGoalsAgainstAvg !== undefined
      ? awaySeasonGA * 0.6 + away.recentGoalsAgainstAvg * 0.4
      : awaySeasonGA ?? away.recentGoalsAgainstAvg;

  const xGDefenseFactor =
    homeDefenseRate !== undefined && awayDefenseRate !== undefined
      ? (awayDefenseRate - homeDefenseRate) / 1.5
      : 0;

  // Tasa de victoria real; si falta en cualquiera de los dos equipos, neutro (0)
  const homeWinRate =
    home.homeWinPct ??
    (home.wins !== undefined && home.gamesPlayed && home.gamesPlayed > 0
      ? home.wins / home.gamesPlayed
      : undefined);
  const awayWinRate =
    away.awayWinPct ??
    (away.wins !== undefined && away.gamesPlayed && away.gamesPlayed > 0
      ? away.wins / away.gamesPlayed
      : undefined);

  const homeAdvantageFactor =
    homeWinRate !== undefined ? (homeWinRate - 0.42) * 1.4 : 0;
  const homeAwayRecordFactor =
    homeWinRate !== undefined && awayWinRate !== undefined
      ? homeWinRate - awayWinRate
      : 0;

  // Posesión y tiros a puerta: solo si ambos tienen datos reales pre-partido; si no, neutro (0)
  const possDelta =
    home.possessionAvg !== undefined && away.possessionAvg !== undefined
      ? (home.possessionAvg - away.possessionAvg) / 100
      : 0;
  const sotDelta =
    home.shotsOnTargetAvg !== undefined && away.shotsOnTargetAvg !== undefined
      ? (home.shotsOnTargetAvg - away.shotsOnTargetAvg) / 6.0
      : 0;
  const possessionShotEfficiency = possDelta + sotDelta;

  // Descanso real (días desde último partido en ESPN summary): solo si ambos son conocidos; si no, 0
  const restAndFatigueFactor =
    home.restDays !== undefined && away.restDays !== undefined
      ? Math.max(-0.5, Math.min(0.5, (home.restDays - away.restDays) * 0.08))
      : 0;

  // Bajas clave: solo penaliza si está confirmado explícitamente (true); desconocido = 0
  let keyAbsencePenalty = 0;
  if (home.keyPlayerMissing === true) keyAbsencePenalty -= 0.12;
  if (away.keyPlayerMissing === true) keyAbsencePenalty += 0.12;

  // Porterías a cero reales (últimos 5 juegos) y goles tardíos solo si son conocidos; si no, 0
  const csDelta =
    home.cleanSheetsPct !== undefined && away.cleanSheetsPct !== undefined
      ? home.cleanSheetsPct - away.cleanSheetsPct
      : 0;
  const lateDelta =
    home.lateGoalsConcededPct !== undefined && away.lateGoalsConcededPct !== undefined
      ? away.lateGoalsConcededPct - home.lateGoalsConcededPct
      : 0;
  const defensiveSolidity = csDelta + lateDelta;

  // Forma reciente real: solo si ambos equipos tienen cadena real de forma
  const recentMomentumFactor =
    home.form && away.form
      ? (parseFormPoints(home.form) - parseFormPoints(away.form)) / 3.0
      : 0;

  // Rating Elo simétrico basado en posición real; si falta en alguno, 0
  const marketEloDelta =
    home.eloRating !== undefined && away.eloRating !== undefined
      ? (home.eloRating - away.eloRating) / 400
      : 0;

  const h2hHistoryFactor = marketEloDelta * 0.3 + recentMomentumFactor * 0.2;

  // Contexto de tabla: solo si ambas posiciones reales existen; si no, 0
  const competitiveContext =
    home.tablePosition !== undefined && away.tablePosition !== undefined
      ? (away.tablePosition - home.tablePosition) / 20.0
      : 0;

  // Conversión de tiro: solo si ambos tienen tiros a puerta reales
  const shotConversionFactor =
    home.goalsFor !== undefined &&
    home.gamesPlayed &&
    home.shotsOnTargetAvg &&
    away.goalsFor !== undefined &&
    away.gamesPlayed &&
    away.shotsOnTargetAvg
      ? (home.goalsFor / Math.max(1, home.shotsOnTargetAvg * home.gamesPlayed) -
          away.goalsFor / Math.max(1, away.shotsOnTargetAvg * away.gamesPlayed)) *
        2.0
      : 0;

  const cleanSheetStreakFactor = csDelta * 1.5;

  // Sin constante fija sesgada hacia el local (el factor localía base ya está en LEAGUE_BASE_HOME vs AWAY)
  const travelFatigueFactor = 0;

  // Dispersión simétrica (0 si faltan goles esperados reales)
  const volatilityIndexFactor = 0;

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
  cornersModel?: CornersModelProjection;
  cardsModel?: CardsModelProjection;
  factors: QuantitativeFactors;
  lambda: number;
  mu: number;
  expectedCorners?: number;
  over85CornersProb?: number;
  under85CornersProb?: number;
  over95CornersProb?: number;
  under95CornersProb?: number;
  over105CornersProb?: number;
  under105CornersProb?: number;
  expectedCards?: number;
  over35CardsProb?: number;
  under35CardsProb?: number;
  over45CardsProb?: number;
  under45CardsProb?: number;
  over55CardsProb?: number;
  under55CardsProb?: number;
  topDrivers: Array<{ factorName: string; impact: string; weight: number }>;
  confidenceInterval: { minProb: number; maxProb: number };
} {
  // 1. GOLES (1X2, O/U, BTTS): Dixon-Coles Bivariate Poisson Matrix
  const factors = computeQuantitativeFactors(home, away);
  const { lambda, mu } = calculateExpectedGoals(factors, weights);
  const dixonColes = calculateDixonColes(lambda, mu, -0.11);
  const topDrivers = computeTopDrivers(factors, weights);

  // 2. CÓRNERS: Independent Poisson distribution (solo con datos reales ESPN de ambos equipos)
  const cornersModel = calculateCornersPoissonModel(home, away, weights.cornersCalibration);

  // 3. TARJETAS: Independent Negative Binomial distribution (solo con datos reales ESPN de ambos equipos)
  const cardsModel = calculateCardsNegativeBinomialModel(home, away, refereeInfo, weights.cardsCalibration);

  // Confidence interval (+/- 3.5% uncertainty range)
  const maxP = Math.max(dixonColes.homeProb, dixonColes.awayProb, dixonColes.drawProb);
  const confidenceInterval = {
    minProb: Math.max(0.05, Number((maxP - 0.035).toFixed(3))),
    maxProb: Math.min(0.95, Number((maxP + 0.035).toFixed(3))),
  };

  return {
    dixonColes,
    ...(cornersModel ? { cornersModel } : {}),
    ...(cardsModel ? { cardsModel } : {}),
    factors,
    lambda,
    mu,
    ...(cornersModel
      ? {
          expectedCorners: cornersModel.expectedTotalCorners,
          over85CornersProb: cornersModel.over85Prob,
          under85CornersProb: cornersModel.under85Prob,
          over95CornersProb: cornersModel.over95Prob,
          under95CornersProb: cornersModel.under95Prob,
          over105CornersProb: cornersModel.over105Prob,
          under105CornersProb: cornersModel.under105Prob,
        }
      : {}),
    ...(cardsModel
      ? {
          expectedCards: cardsModel.expectedTotalCards,
          over35CardsProb: cardsModel.over35CardsProb,
          under35CardsProb: cardsModel.under35CardsProb,
          over45CardsProb: cardsModel.over45CardsProb,
          under45CardsProb: cardsModel.under45CardsProb,
          over55CardsProb: cardsModel.over55CardsProb,
          under55CardsProb: cardsModel.under55CardsProb,
        }
      : {}),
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

  // 1. Outcome error (1X2) y 2. Goals error (Dixon-Coles) — separados de córners y tarjetas
  const targetHome = actualOutcome === '1' ? 1 : 0;
  const targetAway = actualOutcome === '2' ? 1 : 0;
  const outcomeError = (targetHome - pHome) - (targetAway - pAway);

  const homeGoals = ctx.homeGoals ?? (actualOutcome === '1' ? 2 : actualOutcome === 'X' ? 1 : 0);
  const awayGoals = ctx.awayGoals ?? (actualOutcome === '2' ? 2 : actualOutcome === 'X' ? 1 : 0);
  const totalGoals = homeGoals + awayGoals;
  const expGoals = (ctx.expectedHomeGoals ?? 1.4) + (ctx.expectedAwayGoals ?? 1.1);
  const goalsError = Math.max(-1.0, Math.min(1.0, (totalGoals - expGoals) / 2.0));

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

    // Cada motor aprende estrictamente de su propio mercado:
    // Aquí solo se calibran pesos del modelo de goles / 1X2 (sin contaminar con córners/tarjetas).
    switch (k) {
      case 'homeAdvantage':
      case 'homeAwayRecord':
      case 'h2hHistory':
      case 'momentum':
      case 'eloDelta':
        factorDelta =
          adaptiveLR *
          clippedOutcomeError *
          (factors[
            k === 'homeAdvantage'
              ? 'homeAdvantageFactor'
              : k === 'homeAwayRecord'
              ? 'homeAwayRecordFactor'
              : k === 'h2hHistory'
              ? 'h2hHistoryFactor'
              : k === 'momentum'
              ? 'recentMomentumFactor'
              : 'marketEloDelta'
          ] || 0);
        break;

      case 'xGAttack':
      case 'shotConversion':
        factorDelta = adaptiveLR * goalsError * 0.6 * (factors.xGAttackFactor || 0.25);
        break;
      case 'xGDefense':
      case 'defensiveSolidity':
      case 'cleanSheetStreak':
        factorDelta = -adaptiveLR * goalsError * 0.6 * (factors.xGDefenseFactor || 0.25);
        break;

      case 'restFatigue':
        factorDelta = adaptiveLR * clippedOutcomeError * (factors.restAndFatigueFactor || 0);
        break;
      case 'competitiveContext':
        factorDelta = adaptiveLR * clippedOutcomeError * (factors.competitiveContext || 0);
        break;
      case 'possessionEfficiency':
        factorDelta = adaptiveLR * clippedOutcomeError * (factors.possessionShotEfficiency || 0);
        break;
      case 'keyAbsence':
        factorDelta = adaptiveLR * clippedOutcomeError * (factors.keyAbsencePenalty || 0);
        break;

      default:
        factorDelta = 0;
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

  // Calibración independiente y dedicada para Córners (solo si hay córners reales > 0)
  finalWeights.cornersCalibration = calibrateCornersModel(
    currentWeights.cornersCalibration,
    ctx.expectedCorners ?? 9.4,
    ctx.actualCorners
  );

  // Calibración independiente y dedicada para Tarjetas (solo si hay tarjetas reales > 0)
  finalWeights.cardsCalibration = calibrateCardsModel(
    currentWeights.cardsCalibration,
    ctx.expectedCards ?? 4.1,
    ctx.actualCards
  );

  const nextIterations = (currentWeights.calibrationIterations || 48) + 1;
  finalWeights.calibrationIterations = nextIterations;
  finalWeights.lastCalibrated = new Date().toISOString();
  finalWeights.version = `v2.7.${nextIterations}`;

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
