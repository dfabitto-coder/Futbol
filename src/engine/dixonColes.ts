/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Factorial helper
function factorial(n: number): number {
  if (n <= 1) return 1;
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

// Standard Poisson PMF
function poissonPmf(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
}

// Dixon-Coles tau adjustment for low scores (0-0, 1-0, 0-1, 1-1)
function dixonColesTau(x: number, y: number, lambda: number, mu: number, rho: number = -0.11): number {
  if (x === 0 && y === 0) {
    return Math.max(0, 1 - lambda * mu * rho);
  } else if (x === 1 && y === 0) {
    return Math.max(0, 1 + mu * rho);
  } else if (x === 0 && y === 1) {
    return Math.max(0, 1 + lambda * rho);
  } else if (x === 1 && y === 1) {
    return Math.max(0, 1 - rho);
  }
  return 1.0;
}

export interface DixonColesResult {
  homeProb: number;
  drawProb: number;
  awayProb: number;
  dc1XProb: number;
  dcX2Prob: number;
  dc12Prob: number;
  over15Prob: number;
  under15Prob: number;
  over25Prob: number;
  under25Prob: number;
  over35Prob: number;
  under35Prob: number;
  bttsYesProb: number;
  bttsNoProb: number;
  dnbHomeProb: number;
  dnbAwayProb: number;
  ahMinus15HomeProb: number;
  ahPlus15AwayProb: number;
  cleanSheetHomeProb: number;
  cleanSheetAwayProb: number;
  bttsAndOver25Prob: number;
  matrix: number[][]; // grid of probabilities [home][away]
  primaryScore: { home: number; away: number; prob: number };
  topScores: Array<{ home: number; away: number; prob: number }>;
}

/**
 * Calculates match outcome probabilities and projected scores using Dixon-Coles Bivariate Poisson
 * @param lambda Expected goals for home team (>= 0.1)
 * @param mu Expected goals for away team (>= 0.1)
 * @param rho Low score correlation parameter (typically -0.10 to -0.12)
 * @param maxGoals Max score considered in matrix (default 8)
 */
export function calculateDixonColes(
  lambda: number,
  mu: number,
  rho: number = -0.11,
  maxGoals: number = 8
): DixonColesResult {
  // Clamp lambdas to realistic football boundaries
  const safeLambda = Math.max(0.15, Math.min(5.5, lambda));
  const safeMu = Math.max(0.15, Math.min(5.5, mu));

  const matrix: number[][] = [];
  let sumTotal = 0;
  const scoreList: Array<{ home: number; away: number; prob: number }> = [];

  for (let x = 0; x <= maxGoals; x++) {
    matrix[x] = [];
    const pHome = poissonPmf(x, safeLambda);
    for (let y = 0; y <= maxGoals; y++) {
      const pAway = poissonPmf(y, safeMu);
      const tau = dixonColesTau(x, y, safeLambda, safeMu, rho);
      const rawProb = pHome * pAway * tau;
      matrix[x][y] = rawProb;
      sumTotal += rawProb;
      scoreList.push({ home: x, away: y, prob: rawProb });
    }
  }

  // Normalize matrix so probabilities sum to 100%
  let homeProb = 0;
  let drawProb = 0;
  let awayProb = 0;
  let over15Prob = 0;
  let under15Prob = 0;
  let over25Prob = 0;
  let under25Prob = 0;
  let over35Prob = 0;
  let under35Prob = 0;
  let bttsYesProb = 0;
  let ahMinus15HomeProb = 0;
  let ahPlus15AwayProb = 0;
  let cleanSheetHomeProb = 0;
  let cleanSheetAwayProb = 0;
  let bttsAndOver25Prob = 0;

  for (let x = 0; x <= maxGoals; x++) {
    for (let y = 0; y <= maxGoals; y++) {
      matrix[x][y] /= sumTotal;
      const prob = matrix[x][y];

      if (x > y) homeProb += prob;
      else if (x === y) drawProb += prob;
      else awayProb += prob;

      // Over / Under
      if (x + y >= 2) over15Prob += prob;
      else under15Prob += prob;

      if (x + y >= 3) over25Prob += prob;
      else under25Prob += prob;

      if (x + y >= 4) over35Prob += prob;
      else under35Prob += prob;

      // BTTS
      if (x >= 1 && y >= 1) {
        bttsYesProb += prob;
        if (x + y >= 3) {
          bttsAndOver25Prob += prob;
        }
      }

      // Asian Handicap -1.5 / +1.5
      if (x - y >= 2) ahMinus15HomeProb += prob;
      if (y - x >= -1) ahPlus15AwayProb += prob;

      // Clean sheet
      if (y === 0) cleanSheetHomeProb += prob;
      if (x === 0) cleanSheetAwayProb += prob;
    }
  }

  // Double chance & DNB
  const dc1XProb = homeProb + drawProb;
  const dcX2Prob = drawProb + awayProb;
  const dc12Prob = homeProb + awayProb;
  const bttsNoProb = 1 - bttsYesProb;

  const nonDraw = Math.max(0.001, homeProb + awayProb);
  const dnbHomeProb = homeProb / nonDraw;
  const dnbAwayProb = awayProb / nonDraw;

  // Update normalized probs in score list and sort descending
  for (const s of scoreList) {
    s.prob = matrix[s.home][s.away];
  }
  scoreList.sort((a, b) => b.prob - a.prob);

  return {
    homeProb: Number(homeProb.toFixed(4)),
    drawProb: Number(drawProb.toFixed(4)),
    awayProb: Number(awayProb.toFixed(4)),
    dc1XProb: Number(dc1XProb.toFixed(4)),
    dcX2Prob: Number(dcX2Prob.toFixed(4)),
    dc12Prob: Number(dc12Prob.toFixed(4)),
    over15Prob: Number(over15Prob.toFixed(4)),
    under15Prob: Number(under15Prob.toFixed(4)),
    over25Prob: Number(over25Prob.toFixed(4)),
    under25Prob: Number(under25Prob.toFixed(4)),
    over35Prob: Number(over35Prob.toFixed(4)),
    under35Prob: Number(under35Prob.toFixed(4)),
    bttsYesProb: Number(bttsYesProb.toFixed(4)),
    bttsNoProb: Number(bttsNoProb.toFixed(4)),
    dnbHomeProb: Number(dnbHomeProb.toFixed(4)),
    dnbAwayProb: Number(dnbAwayProb.toFixed(4)),
    ahMinus15HomeProb: Number(ahMinus15HomeProb.toFixed(4)),
    ahPlus15AwayProb: Number(ahPlus15AwayProb.toFixed(4)),
    cleanSheetHomeProb: Number(cleanSheetHomeProb.toFixed(4)),
    cleanSheetAwayProb: Number(cleanSheetAwayProb.toFixed(4)),
    bttsAndOver25Prob: Number(bttsAndOver25Prob.toFixed(4)),
    matrix,
    primaryScore: scoreList[0] || { home: 1, away: 0, prob: 0.15 },
    topScores: scoreList.slice(0, 5),
  };
}
