/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CornersCalibrationParams, TeamStats } from '../types/football';

export const DEFAULT_CORNERS_CALIBRATION: CornersCalibrationParams = {
  scale: 1.0,
  bias: 0.0,
  sampleCount: 0,
};

export interface CornersModelProjection {
  homeCornersForAvg10: number;
  homeCornersAgainstAvg10: number;
  awayCornersForAvg10: number;
  awayCornersAgainstAvg10: number;
  hasRealTeamCorners: boolean;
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
 * Usa estadísticas reales de córners cuando existen; si son desconocidas, usa una media base neutra
 * más la calibración dedicada (scale + bias) entrenada únicamente sobre resultados reales de córners.
 */
export function calculateCornersPoissonModel(
  home: TeamStats,
  away: TeamStats,
  calibration?: CornersCalibrationParams
): CornersModelProjection | undefined {
  const hasRealTeamCorners =
    typeof home.cornersForAvg === 'number' && Number.isFinite(home.cornersForAvg) && home.cornersForAvg > 0 &&
    typeof home.cornersAgainstAvg === 'number' && Number.isFinite(home.cornersAgainstAvg) && home.cornersAgainstAvg > 0 &&
    typeof away.cornersForAvg === 'number' && Number.isFinite(away.cornersForAvg) && away.cornersForAvg > 0 &&
    typeof away.cornersAgainstAvg === 'number' && Number.isFinite(away.cornersAgainstAvg) && away.cornersAgainstAvg > 0;

  if (!hasRealTeamCorners) {
    return undefined;
  }

  const homeCornersForAvg10 = home.cornersForAvg!;
  const homeCornersAgainstAvg10 = home.cornersAgainstAvg!;
  const awayCornersForAvg10 = away.cornersForAvg!;
  const awayCornersAgainstAvg10 = away.cornersAgainstAvg!;

  const baseHome = Math.max(
    1.5,
    Math.min(10.0, Number(((homeCornersForAvg10 + awayCornersAgainstAvg10) / 2).toFixed(2)))
  );
  const baseAway = Math.max(
    1.5,
    Math.min(10.0, Number(((awayCornersForAvg10 + homeCornersAgainstAvg10) / 2).toFixed(2)))
  );

  const cal = calibration || DEFAULT_CORNERS_CALIBRATION;
  const rawTotal = (baseHome + baseAway) * (cal.scale ?? 1.0) + (cal.bias ?? 0.0);
  const expectedTotalCorners = Math.max(4.5, Math.min(16.0, Number(rawTotal.toFixed(2))));
  const ratio = baseHome + baseAway > 0 ? expectedTotalCorners / (baseHome + baseAway) : 1;
  const expectedHomeCorners = Number((baseHome * ratio).toFixed(2));
  const expectedAwayCorners = Number((baseAway * ratio).toFixed(2));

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
    hasRealTeamCorners: true,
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

/**
 * Calibración dedicada del motor de Córners usando únicamente córners reales reportados.
 */
export function calibrateCornersModel(
  current: CornersCalibrationParams | undefined,
  predictedExpectedCorners: number,
  actualCorners: number | undefined
): CornersCalibrationParams {
  const base = current || { ...DEFAULT_CORNERS_CALIBRATION };
  if (
    actualCorners === undefined ||
    actualCorners === null ||
    !Number.isFinite(actualCorners) ||
    actualCorners <= 0 ||
    !Number.isFinite(predictedExpectedCorners) ||
    predictedExpectedCorners <= 0
  ) {
    return base;
  }

  const error = Math.max(-4.0, Math.min(4.0, actualCorners - predictedExpectedCorners));
  const n = base.sampleCount || 0;
  const lr = 0.03 * (25 / (25 + Math.min(n, 200)));

  const nextBias = Math.max(-1.5, Math.min(1.5, Number((base.bias + lr * error).toFixed(4))));
  const relErr = error / Math.max(6.0, predictedExpectedCorners);
  const nextScale = Math.max(0.85, Math.min(1.15, Number((base.scale + lr * 0.25 * relErr).toFixed(4))));

  return {
    scale: nextScale,
    bias: nextBias,
    sampleCount: n + 1,
  };
}

