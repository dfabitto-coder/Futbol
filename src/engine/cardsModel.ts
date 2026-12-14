/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CardsCalibrationParams, TeamStats } from '../types/football';

export const DEFAULT_CARDS_CALIBRATION: CardsCalibrationParams = {
  scale: 1.0,
  bias: 0.0,
  dispersionR: 8.5,
  sampleCount: 0,
};

export interface CardsModelProjection {
  refereeName: string;
  refereeCardsAvg: number;
  hasRealCardsInputs: boolean;
  homeFoulsAvg: number;
  awayFoulsAvg: number;
  expectedTotalFouls: number;
  expectedTotalCards: number;
  dispersionParameterR: number;
  over35CardsProb: number;
  under35CardsProb: number;
  over45CardsProb: number;
  under45CardsProb: number;
  over55CardsProb: number;
  under55CardsProb: number;
}

/**
 * Log-Gamma approximation (Lanczos) for exact Negative Binomial PMF with real r > 0
 */
function logGamma(z: number): number {
  const c = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.001208650973866179,
    -0.000005395239384953,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/**
 * Negative Binomial PMF with mean `mu` and overdispersion parameter `r`:
 * Var(Y) = mu + (mu^2 / r)
 * P(Y = k) = Gamma(k + r) / (k! * Gamma(r)) * (r / (r + mu))^r * (mu / (r + mu))^k
 */
function negativeBinomialPmf(mu: number, r: number, k: number): number {
  if (mu <= 0) return k === 0 ? 1 : 0;
  const p = r / (r + mu);
  const q = mu / (r + mu);
  const logComb = logGamma(k + r) - logGamma(k + 1) - logGamma(r);
  const logProb = logComb + r * Math.log(p) + k * Math.log(q);
  return Math.exp(logProb);
}

/**
 * Negative Binomial Upper Tail: P(Y >= minCards) = 1 - sum_{k=0}^{minCards-1} P(Y = k)
 */
export function negativeBinomialUpperTail(mu: number, r: number, minCards: number): number {
  if (mu <= 0) return 0.04;
  let cdfBelow = 0;
  for (let k = 0; k < minCards; k++) {
    cdfBelow += negativeBinomialPmf(mu, r, k);
  }
  return Math.max(0.04, Math.min(0.95, Number((1 - cdfBelow).toFixed(4))));
}

/**
 * Independent Statistical Module for CARDS (Tarjetas)
 * Usa faltas/tarjetas/árbitro reales cuando existen; cuando son desconocidos aplica una media base neutra
 * más la calibración dedicada (scale + bias + dispersionR) entrenada únicamente con tarjetas reales.
 */
export function calculateCardsNegativeBinomialModel(
  home: TeamStats,
  away: TeamStats,
  refereeInfo?: { name?: string; cardsAvg?: number },
  calibration?: CardsCalibrationParams
): CardsModelProjection {
  const refereeName = refereeInfo?.name || 'Árbitro no asignado';
  const hasRealCardsInputs =
    (home.foulsAvg !== undefined && away.foulsAvg !== undefined) ||
    (home.cardsAvg !== undefined && away.cardsAvg !== undefined) ||
    refereeInfo?.cardsAvg !== undefined;

  const homeFoulsAvg = home.foulsAvg ?? 12.0;
  const awayFoulsAvg = away.foulsAvg ?? 12.0;
  const expectedTotalFouls = Number((homeFoulsAvg + awayFoulsAvg).toFixed(1));

  const homeCardsAvg = home.cardsAvg ?? Number((homeFoulsAvg * 0.17).toFixed(2));
  const awayCardsAvg = away.cardsAvg ?? Number((awayFoulsAvg * 0.17).toFixed(2));
  const teamsCardsBaseline = homeCardsAvg + awayCardsAvg;

  const refereeCardsAvg = refereeInfo?.cardsAvg ?? 4.1;

  const foulsImpliedCards = expectedTotalFouls * 0.17;
  const baseExpectedCards = hasRealCardsInputs
    ? 0.52 * refereeCardsAvg + 0.33 * foulsImpliedCards + 0.15 * teamsCardsBaseline
    : 4.1;

  const cal = calibration || DEFAULT_CARDS_CALIBRATION;
  const rawExpectedCards = baseExpectedCards * (cal.scale ?? 1.0) + (cal.bias ?? 0.0);

  const expectedTotalCards = Math.max(
    2.2,
    Math.min(7.8, Number(rawExpectedCards.toFixed(2)))
  );

  const dispersionParameterR = Math.max(4.0, Math.min(20.0, cal.dispersionR ?? 8.5));

  const over35CardsProb = negativeBinomialUpperTail(expectedTotalCards, dispersionParameterR, 4);
  const under35CardsProb = Number((1 - over35CardsProb).toFixed(4));

  const over45CardsProb = negativeBinomialUpperTail(expectedTotalCards, dispersionParameterR, 5);
  const under45CardsProb = Number((1 - over45CardsProb).toFixed(4));

  const over55CardsProb = negativeBinomialUpperTail(expectedTotalCards, dispersionParameterR, 6);
  const under55CardsProb = Number((1 - over55CardsProb).toFixed(4));

  return {
    refereeName,
    refereeCardsAvg,
    hasRealCardsInputs,
    homeFoulsAvg,
    awayFoulsAvg,
    expectedTotalFouls,
    expectedTotalCards,
    dispersionParameterR,
    over35CardsProb,
    under35CardsProb,
    over45CardsProb,
    under45CardsProb,
    over55CardsProb,
    under55CardsProb,
  };
}

/**
 * Calibración dedicada del motor de Tarjetas usando únicamente tarjetas reales reportadas.
 */
export function calibrateCardsModel(
  current: CardsCalibrationParams | undefined,
  predictedExpectedCards: number,
  actualCards: number | undefined
): CardsCalibrationParams {
  const base = current || { ...DEFAULT_CARDS_CALIBRATION };
  if (
    actualCards === undefined ||
    actualCards === null ||
    !Number.isFinite(actualCards) ||
    actualCards <= 0 ||
    !Number.isFinite(predictedExpectedCards) ||
    predictedExpectedCards <= 0
  ) {
    return base;
  }

  const error = Math.max(-3.0, Math.min(3.0, actualCards - predictedExpectedCards));
  const n = base.sampleCount || 0;
  const lr = 0.03 * (25 / (25 + Math.min(n, 200)));

  const nextBias = Math.max(-1.0, Math.min(1.0, Number((base.bias + lr * error).toFixed(4))));
  const relErr = error / Math.max(3.0, predictedExpectedCards);
  const nextScale = Math.max(0.85, Math.min(1.15, Number((base.scale + lr * 0.25 * relErr).toFixed(4))));

  return {
    scale: nextScale,
    bias: nextBias,
    dispersionR: base.dispersionR ?? 8.5,
    sampleCount: n + 1,
  };
}

