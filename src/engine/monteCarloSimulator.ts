/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankrollSettings, MonteCarloSimulationResult, ValueEdgeSignal } from '../types/football';

/**
 * Runs high-efficiency Monte Carlo simulations for sports betting bankroll management
 * Evaluates Drawdown risk, Risk of Ruin, and generates adaptive Dynamic Kelly guidance.
 */
export function runMonteCarloSimulation(
  signals: ValueEdgeSignal[],
  bankroll: BankrollSettings,
  totalBets: number = 100,
  iterations: number = 5000
): MonteCarloSimulationResult {
  // If no signals provided, fallback to realistic sample distribution of positive EV bets
  const pool = signals.length > 0 && signals.some((s) => s.edgePct > 0)
    ? signals.filter((s) => s.edgePct > 0)
    : [
        { bestOdds: 1.85, modelProb: 0.58, kellyFraction: 0.022 },
        { bestOdds: 2.10, modelProb: 0.51, kellyFraction: 0.018 },
        { bestOdds: 1.70, modelProb: 0.63, kellyFraction: 0.025 },
        { bestOdds: 2.40, modelProb: 0.45, kellyFraction: 0.015 },
        { bestOdds: 1.95, modelProb: 0.55, kellyFraction: 0.020 },
      ];

  const initialBankroll = bankroll.totalBankroll || 1000;
  const kellyMultiplier = bankroll.kellyFractionMultiplier || 0.25;
  const maxCap = bankroll.maxKellyCapPct || 0.03;

  const finalBankrolls: number[] = new Array(iterations);
  const maxDrawdownsPct: number[] = new Array(iterations);
  let countRuin = 0; // Bankroll falls below 25% of initial
  let countDd10 = 0; // Max Drawdown >= 10%
  let countDd20 = 0; // Max Drawdown >= 20%
  let countDd30 = 0; // Max Drawdown >= 30%

  const trajectories: number[][] = [];
  const sampleTrajectoryCount = 6;

  for (let it = 0; it < iterations; it++) {
    let currentB = initialBankroll;
    let peakB = initialBankroll;
    let maxDd = 0;
    const trajectory: number[] = it < sampleTrajectoryCount ? [initialBankroll] : [];

    for (let b = 0; b < totalBets; b++) {
      // Pick random signal from current value pool
      const pick = pool[Math.floor(Math.random() * pool.length)];
      const odds = pick.bestOdds;
      const prob = pick.modelProb;

      // Fractional Kelly with bankroll cap
      const fullKelly = ((odds - 1) * prob - (1 - prob)) / (odds - 1);
      const fraction = Math.max(0, Math.min(maxCap, fullKelly * kellyMultiplier));
      const stake = currentB * fraction;

      // Simulate outcome
      const isWin = Math.random() < prob;
      if (isWin) {
        currentB += stake * (odds - 1);
      } else {
        currentB -= stake;
      }

      if (currentB > peakB) {
        peakB = currentB;
      }

      const dd = peakB > 0 ? (peakB - currentB) / peakB : 1;
      if (dd > maxDd) {
        maxDd = dd;
      }

      // Record trajectory sample
      if (it < sampleTrajectoryCount) {
        // Sample every 5 bets or at the end to keep payload light
        if (b % Math.max(1, Math.floor(totalBets / 25)) === 0 || b === totalBets - 1) {
          trajectory.push(Number(currentB.toFixed(1)));
        }
      }

      // Early ruin check
      if (currentB <= initialBankroll * 0.20) {
        break;
      }
    }

    if (it < sampleTrajectoryCount) {
      trajectories.push(trajectory);
    }

    finalBankrolls[it] = currentB;
    maxDrawdownsPct[it] = maxDd * 100;

    if (currentB <= initialBankroll * 0.25) countRuin++;
    if (maxDd >= 0.10) countDd10++;
    if (maxDd >= 0.20) countDd20++;
    if (maxDd >= 0.30) countDd30++;
  }

  // Sort final bankrolls to find percentiles
  finalBankrolls.sort((a, b) => a - b);
  maxDrawdownsPct.sort((a, b) => a - b);

  const p10 = finalBankrolls[Math.floor(iterations * 0.10)];
  const p50 = finalBankrolls[Math.floor(iterations * 0.50)];
  const p90 = finalBankrolls[Math.floor(iterations * 0.90)];
  const medianMaxDd = maxDrawdownsPct[Math.floor(iterations * 0.50)];

  // Dynamic Kelly adjustment:
  // If probability of 20% Drawdown > 25%, reduce Kelly fraction dynamically
  let dynamicKelly = kellyMultiplier;
  const dd20Pct = (countDd20 / iterations) * 100;
  if (dd20Pct > 35) {
    dynamicKelly = Number(Math.max(0.10, kellyMultiplier * 0.65).toFixed(3));
  } else if (dd20Pct > 20) {
    dynamicKelly = Number(Math.max(0.125, kellyMultiplier * 0.80).toFixed(3));
  } else if (dd20Pct < 8) {
    // Low risk, can slightly expand
    dynamicKelly = Number(Math.min(0.33, kellyMultiplier * 1.15).toFixed(3));
  }

  return {
    iterations,
    totalBets,
    initialBankroll,
    medianFinalBankroll: Number(p50.toFixed(1)),
    p10Bankroll: Number(p10.toFixed(1)),
    p90Bankroll: Number(p90.toFixed(1)),
    maxDrawdownAvgPct: Number(medianMaxDd.toFixed(1)),
    drawdownRisk10Pct: Number(((countDd10 / iterations) * 100).toFixed(1)),
    drawdownRisk20Pct: Number(((countDd20 / iterations) * 100).toFixed(1)),
    drawdownRisk30Pct: Number(((countDd30 / iterations) * 100).toFixed(1)),
    riskOfRuinPct: Number(((countRuin / iterations) * 100).toFixed(2)),
    winRatePct: Number(
      (
        (pool.reduce((acc, curr) => acc + curr.modelProb, 0) / pool.length) *
        100
      ).toFixed(1)
    ),
    dynamicKellySuggested: dynamicKelly,
    trajectories,
  };
}
