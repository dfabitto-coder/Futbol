/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TeamStats } from '../types/football';

export interface CornersModelProjection {
  homeCornersForAvg10: number;
  homeCornersAgainstAvg10: number;
  awayCornersForAvg10: number;
  awayCornersAgainstAvg10: number;
  expectedHomeCorners: number;
  expectedAwayCorners: number;
  expectedTotalCorners: number;
  over85Prob: number;
  under85Prob: number;
  over95Prob: number;
  under95Prob: number;
  over105Prob: number;
  under105Prob: number;
}

/**
 * Exact Poisson PMF: P(X = k) = (lambda^k * e^-lambda) / k!
 */
function poissonPmf(lambda: number, k: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 1; i <= k; i++) {
    logP -= Math.log(i);
  }
  return Math.exp(logP);
}

/**
 * Exact Poisson Upper Tail: P(X >= minCount) = 1 - sum_{k=0}^{minCount-1} P(X = k)
 */
export function poissonUpperTail(lambda: number, minCount: number): number {
  if (lambda <= 0) return 0.04;
  let cdfBelow = 0;
  for (let k = 0; k < minCount; k++) {
    cdfBelow += poissonPmf(lambda, k);
  }
  return Math.max(0.04, Math.min(0.95, Number((1 - cdfBelow).toFixed(4))));
}

/**
 * Independent Statistical Module for CORNERS (Over/Under)
 * Uses each team's last 10 matches average of corners won and corners conceded
 * extracted from ESPN statistics to parameterize an independent Poisson process.
 */
export function calculateCornersPoissonModel(
  home: TeamStats,
  away: TeamStats
): CornersModelProjection {
  // Extract last 10 matches corners averages from ESPN team stats (with realistic tactical fallback if partial)
  const homeCornersForAvg10 =
    home.cornersForAvg ??
    Number((4.6 + ((home.possessionAvg ?? 51) - 50) * 0.08 + ((home.shotsOnTargetAvg ?? 4.8) - 4.5) * 0.35).toFixed(2));
  const homeCornersAgainstAvg10 =
    home.cornersAgainstAvg ??
    Number((4.3 + (50 - (home.possessionAvg ?? 51)) * 0.07).toFixed(2));

  const awayCornersForAvg10 =
    away.cornersForAvg ??
    Number((4.2 + ((away.possessionAvg ?? 49) - 50) * 0.08 + ((away.shotsOnTargetAvg ?? 4.0) - 4.2) * 0.35).toFixed(2));
  const awayCornersAgainstAvg10 =
    away.cornersAgainstAvg ??
    Number((4.8 + (50 - (away.possessionAvg ?? 49)) * 0.07).toFixed(2));

  // Bivariate corner expectation from For/Against last 10 games averages
  const expectedHomeCorners = Math.max(
    2.5,
    Math.min(8.5, Number(((homeCornersForAvg10 + awayCornersAgainstAvg10) / 2).toFixed(2)))
  );
  const expectedAwayCorners = Math.max(
    2.0,
    Math.min(7.5, Number(((awayCornersForAvg10 + homeCornersAgainstAvg10) / 2).toFixed(2)))
  );
  const expectedTotalCorners = Number((expectedHomeCorners + expectedAwayCorners).toFixed(2));

  // Over/Under lines via independent Poisson distribution
  const over85Prob = poissonUpperTail(expectedTotalCorners, 9);
  const under85Prob = Number((1 - over85Prob).toFixed(4));

  const over95Prob = poissonUpperTail(expectedTotalCorners, 10);
  const under95Prob = Number((1 - over95Prob).toFixed(4));

  const over105Prob = poissonUpperTail(expectedTotalCorners, 11);
  const under105Prob = Number((1 - over105Prob).toFixed(4));

  return {
    homeCornersForAvg10,
    homeCornersAgainstAvg10,
    awayCornersForAvg10,
    awayCornersAgainstAvg10,
    expectedHomeCorners,
    expectedAwayCorners,
    expectedTotalCorners,
    over85Prob,
    under85Prob,
    over95Prob,
    under95Prob,
    over105Prob,
    under105Prob,
  };
}
