/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TeamStats } from '../types/football';

export interface CardsModelProjection {
  refereeName: string;
  refereeCardsAvg: number;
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
 * Uses a Negative Binomial distribution parameterized by:
 * 1. Assigned Referee's average cards per match (from ESPN officials or competition referee baseline)
 * 2. Both teams' average fouls committed per match (from ESPN team statistics)
 */
export function calculateCardsNegativeBinomialModel(
  home: TeamStats,
  away: TeamStats,
  refereeInfo?: { name?: string; cardsAvg?: number }
): CardsModelProjection {
  const refereeName = refereeInfo?.name || 'Árbitro Oficial Asignado';

  // Team fouls committed averages (extracted from ESPN or derived from team tactical intensity)
  const homeFoulsAvg = home.foulsAvg ?? 11.8;
  const awayFoulsAvg = away.foulsAvg ?? 12.4;
  const expectedTotalFouls = Number((homeFoulsAvg + awayFoulsAvg).toFixed(1));

  // Team historical cards per match average
  const homeCardsAvg = home.cardsAvg ?? Number((homeFoulsAvg * 0.165).toFixed(2));
  const awayCardsAvg = away.cardsAvg ?? Number((awayFoulsAvg * 0.172).toFixed(2));
  const teamsCardsBaseline = homeCardsAvg + awayCardsAvg;

  // Referee cards per match average
  const refereeCardsAvg =
    refereeInfo?.cardsAvg ??
    Number(((teamsCardsBaseline + 4.15) / 2).toFixed(2));

  // Expected total cards combining referee strictness (52%), team foul intensity (33%), and team card rate (15%)
  const foulsImpliedCards = expectedTotalFouls * 0.17;
  const rawExpectedCards =
    0.52 * refereeCardsAvg + 0.33 * foulsImpliedCards + 0.15 * teamsCardsBaseline;

  const expectedTotalCards = Math.max(
    2.2,
    Math.min(7.8, Number(rawExpectedCards.toFixed(2)))
  );

  // Overdispersion parameter r = 8.5 (models clustering of cards in heated matches)
  const dispersionParameterR = 8.5;

  const over35CardsProb = negativeBinomialUpperTail(expectedTotalCards, dispersionParameterR, 4);
  const under35CardsProb = Number((1 - over35CardsProb).toFixed(4));

  const over45CardsProb = negativeBinomialUpperTail(expectedTotalCards, dispersionParameterR, 5);
  const under45CardsProb = Number((1 - over45CardsProb).toFixed(4));

  const over55CardsProb = negativeBinomialUpperTail(expectedTotalCards, dispersionParameterR, 6);
  const under55CardsProb = Number((1 - over55CardsProb).toFixed(4));

  return {
    refereeName,
    refereeCardsAvg,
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
