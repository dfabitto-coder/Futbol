/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type LeagueId =
  | 'col.1'
  | 'eng.1'
  | 'esp.1'
  | 'uefa.champions'
  | 'ita.1'
  | 'ger.1'
  | 'fra.1'
  | 'uefa.europa'
  | 'eng.2'
  | 'ned.1'
  | 'por.1'
  | 'bra.1'
  | 'arg.1'
  | 'mex.1'
  | 'usa.1'
  | 'uefa.conference'
  | 'copa.libertadores';

export interface RealMatchStats {
  homeGoals: number;
  awayGoals: number;
  totalGoals: number;
  homeCorners?: number;
  awayCorners?: number;
  totalCorners?: number;
  yellowCards?: number;
  redCards?: number;
  totalCards?: number;
  shotsOnTarget?: number;
  foulsCommitted?: number;
}

export interface LeagueInfo {
  id: LeagueId;
  name: string;
  country: string;
  flag: string;
  logo: string;
  oddsKey?: string;
}

export type MatchStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';

export interface TeamStats {
  id: string;
  name: string;
  shortName: string;
  logo: string;
  tablePosition?: number;
  points?: number;
  gamesPlayed?: number;
  wins?: number;
  draws?: number;
  losses?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  xGAvg?: number; // Expected goals generated per match
  xGAgainstAvg?: number; // Expected goals conceded
  homeWinPct?: number;
  awayWinPct?: number;
  form?: string; // e.g. "WWDWL"
  restDays?: number;
  keyPlayerMissing?: boolean;
  cleanSheetsPct?: number;
  lateGoalsConcededPct?: number;
  possessionAvg?: number;
  shotsOnTargetAvg?: number;
  eloRating?: number;
  // Recent 5 games real averages from ESPN summary
  recentGoalsForAvg?: number;
  recentGoalsAgainstAvg?: number;
  // Independent Corners Model (real stats when available)
  cornersForAvg?: number;
  cornersAgainstAvg?: number;
  // Independent Cards Model (real stats when available)
  foulsAvg?: number;
  cardsAvg?: number;
}

export interface BookmakerOdds {
  bookmaker: string;
  home?: number;
  draw?: number;
  away?: number;
  over25?: number;
  under25?: number;
  bttsYes?: number;
  bttsNo?: number;
  openingHome?: number;
  openingDraw?: number;
  openingAway?: number;
  closingHome?: number;
  closingDraw?: number;
  closingAway?: number;
  lastUpdated?: string;
  isEspnOdds?: boolean;
  isLiveOddsApi?: boolean;
}

export interface MarketAnalysis {
  oddsAvailable: boolean;
  has1X2Odds: boolean;
  hasOverUnder25Odds: boolean;
  statusMessage?: string;
  consensusHome?: number;
  consensusDraw?: number;
  consensusAway?: number;
  consensusOver25?: number;
  consensusUnder25?: number;
  bestHome?: { odds: number; bookmaker: string };
  bestDraw?: { odds: number; bookmaker: string };
  bestAway?: { odds: number; bookmaker: string };
  bestOver25?: { odds: number; bookmaker: string };
  bestUnder25?: { odds: number; bookmaker: string };

  // Pinnacle Fair Devigged Odds (solo si existe cuota real de Pinnacle)
  pinnacleRaw?: { home: number; draw: number; away: number; over25?: number; under25?: number };
  pinnacleMarginPct?: number;
  pinnacleFairHome?: number;
  pinnacleFairDraw?: number;
  pinnacleFairAway?: number;
  pinnacleFairOver25?: number;
  pinnacleFairUnder25?: number;
}

export type TrafficLight = 'APOSTAR' | 'DUDOSO' | 'NO_APOSTAR';

export type BetPick =
  | '1'
  | 'X'
  | '2'
  | '1X'
  | 'X2'
  | '12'
  | 'Over1.5'
  | 'Under1.5'
  | 'Over2.5'
  | 'Under2.5'
  | 'Over3.5'
  | 'Under3.5'
  | 'BTTS_Yes'
  | 'BTTS_No'
  | 'DNB_1'
  | 'DNB_2'
  | 'AH_-0.5_Home'
  | 'AH_+0.5_Away'
  | 'AH_-1.5_Home'
  | 'AH_+1.5_Away'
  | 'CleanSheet_Home'
  | 'CleanSheet_Away'
  | 'BTTS_Over2.5'
  | 'Corners_Over8.5'
  | 'Corners_Under8.5'
  | 'Corners_Over9.5'
  | 'Corners_Under9.5'
  | 'Corners_Over10.5'
  | 'Corners_Under10.5'
  | 'Cards_Over3.5'
  | 'Cards_Under3.5'
  | 'Cards_Over4.5'
  | 'Cards_Under4.5'
  | 'Cards_Over5.5'
  | 'Cards_Under5.5';

export type StatisticalEngineType =
  | 'DIXON_COLES_GOALS'
  | 'POISSON_CORNERS_10G'
  | 'NEG_BINOMIAL_CARDS_REF';

export interface ValueEdgeSignal {
  pick: BetPick;
  marketName: string;
  selectionName: string;
  modelProb: number; // e.g. 0.58 (58%)
  impliedProb: number; // e.g. 0.48 (48%)
  edgePct: number; // e.g. +4.2%
  expectedValue: number; // EV = (odds * prob) - 1
  trafficLight: TrafficLight;
  bestOdds: number;
  bookmaker: string;
  kellyFraction: number; // e.g. 0.021 (2.1% of bankroll)
  recommendedStake: number; // in bankroll currency units
  beatsPinnacle: boolean; // ⚡ Bate Pinnacle badge
  isDoubleSignal: boolean; // ⭐ Doble Señal badge
  pinnacleFairOdds?: number;
  confidenceScore: number; // 0 to 100 based on data completeness
  clvEstimatedPct?: number; // Closing line value difference
  isTop5?: boolean; // ⭐ Entra en el Top 5 Global
  top5Rank?: number; // Posición 1..5

  // Independent Statistical Engine Tag & Context
  modelEngine?: StatisticalEngineType;
  secondaryProjectionText?: string;

  // Rule 1: Edge Safety Cap & Anomaly detection
  isAnomalousEdge?: boolean; // True if Edge > 10% (statistically implausible / model error)
  anomalyWarning?: string;

  // Rule 4: Lineup & Injury Warning
  lineupWarning?: string; // "Alerta: El modelo no tiene en cuenta lesiones ni alineaciones"

  // Idea 1: CLV Tracker & Line Movement
  openingOdds?: number;
  oddsMovement?: 'DROPPING' | 'STABLE' | 'DRIFTING';
  oddsMovementPct?: number;

  // Idea 2: xG & Fatigue/Absence calibration impact
  xGExpectedHome?: number;
  xGExpectedAway?: number;
  fatigueImpactText?: string;
  keyAbsenceImpactText?: string;

  // Idea 4: Market Liquidity & Execution Viability
  liquidityTier?: 'ALTA' | 'MEDIA' | 'MODERADA';
  executionViabilityScore?: number; // 0-100 score
  isStaleWarning?: boolean;
  staleWarningText?: string;
}

export interface MonteCarloSimulationResult {
  iterations: number;
  totalBets: number;
  initialBankroll: number;
  medianFinalBankroll: number;
  p10Bankroll: number;
  p90Bankroll: number;
  maxDrawdownAvgPct: number;
  drawdownRisk10Pct: number;
  drawdownRisk20Pct: number;
  drawdownRisk30Pct: number;
  riskOfRuinPct: number;
  winRatePct: number;
  dynamicKellySuggested: number;
  trajectories: number[][];
}

export interface QuantitativeFactors {
  // 12 Transparent Variables
  xGAttackFactor: number; // Factor xG generados
  xGDefenseFactor: number; // Factor xG concedidos
  homeAdvantageFactor: number; // Factor localía ponderado
  homeAwayRecordFactor: number; // Récord victoria local vs visita
  h2hHistoryFactor: number; // Historial cara a cara 3 temporadas
  possessionShotEfficiency: number; // Posesión y tiros a puerta
  restAndFatigueFactor: number; // Días de descanso / fatiga intersemanal
  keyAbsencePenalty: number; // Ausencia/lesión de figuras clave
  defensiveSolidity: number; // Clean sheets y solidez últimos 20 mins
  recentMomentumFactor: number; // Racha de puntos últimos 5 partidos
  marketEloDelta: number; // Diferencia Elo / valor de plantilla
  competitiveContext: number; // Motivación / contexto clasificatorio
  shotConversionFactor: number; // Eficiencia clínica de conversión de remates
  cleanSheetStreakFactor: number; // Inercia de porterías a cero y resistencia
  travelFatigueFactor: number; // Desgaste de desplazamiento y viaje visitante
  volatilityIndexFactor: number; // Índice de dispersión y volatilidad de goles
}

export interface ModelPrediction {
  homeProb: number;
  drawProb: number;
  awayProb: number;
  over25Prob: number;
  under25Prob: number;
  bttsProb?: number;
  doubleChance1X?: number;
  doubleChanceX2?: number;
  expectedHomeGoals: number;
  expectedAwayGoals: number;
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
  projectedScores: Array<{ home: number; away: number; prob: number }>;
  primaryScore: { home: number; away: number; prob: number };
  bestSignal?: ValueEdgeSignal;
  allSignals: ValueEdgeSignal[];
  factors: QuantitativeFactors;
  topDrivers: Array<{ factorName: string; impact: string; weight: number }>;
  confidenceInterval: { minProb: number; maxProb: number };
}

export interface Match {
  id: string;
  leagueId: LeagueId;
  leagueName: string;
  leagueFlag: string;
  roundName: string;
  date: string;
  status: MatchStatus;
  statusDisplay: string;
  clock?: string;
  homeTeam: TeamStats;
  awayTeam: TeamStats;
  homeScore?: number;
  awayScore?: number;
  odds: BookmakerOdds[];
  marketAnalysis: MarketAnalysis;
  prediction: ModelPrediction;
  venue?: string;
  isTop5?: boolean;
  matchStats?: RealMatchStats;
  refereeName?: string;
  refereeCardsAvg?: number;
  dataAvailability?: {
    hasStandings: boolean;
    hasRecentGames: boolean;
    hasRealXG: boolean;
    hasInjuries: boolean;
    hasLineups: boolean;
    hasRealCornersStats: boolean;
    hasRealCardsStats: boolean;
    hasRealRefereeStats: boolean;
  };
}

export type ValidationStatus = 'acertado' | 'fallido' | 'anulado' | 'pendiente';

export interface ValidationRecord {
  id: string;
  matchId: string;
  matchName: string;
  leagueName: string;
  date: string;
  pick: BetPick;
  selectionName: string;
  odds: number;
  bookmaker: string;
  stake: number;
  modelProb: number;
  edgePct: number;
  beatsPinnacle: boolean;
  isDoubleSignal: boolean;
  status: ValidationStatus;
  profitOrLoss?: number;
  resolvedAt?: string;
  scoreDisplay?: string;
  finalScore?: string;
  clvEstimatedPct?: number;
}

export interface MarketEvaluationItem {
  marketKey: string;
  marketLabel: string;
  modelEngine: StatisticalEngineType;
  pick: BetPick;
  selectionName: string;
  modelProb: number;
  odds: number;
  edgePct: number;
  status: 'acertado' | 'fallido' | 'anulado';
  actualResultDetail: string;
  stake: number;
  profitOrLoss: number;
}

export interface EvaluatedMatch {
  id: string;
  matchId: string;
  matchName: string;
  leagueName: string;
  date: string;
  evaluatedAt: string;
  modelVersion: string;
  predictionSource?: 'pre_match_snapshot' | 'reconstructed_post_match';
  isSimulatedOdds?: boolean;
  pick: BetPick;
  selectionName: string;
  odds?: number;
  bookmaker?: string;
  modelProb: number;
  impliedProb?: number;
  edgePct?: number;
  actualScore: string;
  actualOutcome: '1' | 'X' | '2';
  status: 'acertado' | 'fallido' | 'anulado';
  brierScore: number;
  logLoss: number;
  clvPct?: number;
  stake?: number;
  profitOrLoss?: number;
  usedFactors: QuantitativeFactors;
  marketCategory?: '1X2' | 'GOLES' | 'CORNERS' | 'TARJETAS' | 'HANDICAP' | 'OTRO';
  actualResultDetail?: string;
  matchStats?: RealMatchStats;
  allMarketEvaluations?: MarketEvaluationItem[];
}

export interface ModelVersionRecord {
  version: string;
  timestamp: string;
  trigger: 'AUTO_EVALUATION' | 'MANUAL_USER_ADJUSTMENT' | 'INITIAL_BOOTSTRAP';
  evaluatedMatchesCount: number;
  reason: string;
  deltas: Record<string, { from: number; to: number }>;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: 'USUARIO' | 'SISTEMA_APRENDIZAJE';
  action: string;
  parameter?: string;
  oldValue?: string | number;
  newValue?: string | number;
  detail: string;
  impact: string;
}

export interface CornersCalibrationParams {
  scale: number;
  bias: number;
  sampleCount: number;
}

export interface CardsCalibrationParams {
  scale: number;
  bias: number;
  dispersionR: number;
  sampleCount: number;
}

export interface ModelWeights {
  xGAttack: number;
  xGDefense: number;
  homeAdvantage: number;
  homeAwayRecord: number;
  h2hHistory: number;
  possessionEfficiency: number;
  restFatigue: number;
  keyAbsence: number;
  defensiveSolidity: number;
  momentum: number;
  eloDelta: number;
  competitiveContext: number;
  shotConversion: number;
  cleanSheetStreak: number;
  travelFatigue: number;
  volatilityIndex: number;
  cornersCalibration?: CornersCalibrationParams;
  cardsCalibration?: CardsCalibrationParams;
  lastCalibrated?: string;
  calibrationIterations?: number;
  version?: string;
}

export interface BankrollSettings {
  totalBankroll: number;
  currency: string;
  maxKellyCapPct: number; // default 3% = 0.03
  kellyFractionMultiplier: number; // default 0.25 (1/4 Kelly)
  minEdgeForBet: number; // default 4.2%
}

export type SupportedMarketKey =
  | '1X2'
  | 'DoubleChance'
  | 'OverUnder15'
  | 'OverUnder25'
  | 'OverUnder35'
  | 'BTTS'
  | 'Corners'
  | 'Cards'
  | 'DNB'
  | 'AsianHandicap'
  | 'CleanSheet'
  | 'Combo';

export type FilterObjective = 'VALUE' | 'PROBABILITY';

export interface SearchProfile {
  id: string;
  name: string;
  isDefault: boolean;
  filterObjective?: FilterObjective; // 'VALUE' (Puro Valor / Edge) | 'PROBABILITY' (Mayor Probabilidad de Acertar)
  minEdge: number;
  minProbability?: number; // Probabilidad mínima de acierto (ej: 55%, 60%)
  minConfidence: number;
  minOdds: number;
  maxOdds: number;
  selectedLeagues: LeagueId[];
  selectedMarkets: SupportedMarketKey[];
  top5Count: number;
  weights: ModelWeights;
  createdAt: string;
  updatedAt: string;
  adaptiveEdgeThreshold?: number;
  adaptiveSensitivity?: number;
}

export interface WatchlistEntry {
  id: string;
  type: 'TEAM' | 'LEAGUE' | 'MATCH';
  targetId: string;
  targetName: string;
  addedAt: string;
  note?: string;
  notifyOnOddsMove?: boolean;
}

export interface DataSourceHealth {
  id: string;
  name: string;
  endpoint: string;
  provider: string;
  status: 'OPERATIVO' | 'DEGRADADO' | 'NO_DISPONIBLE';
  latencyMs: number;
  lastUpdate: string;
  cacheTTLMinutes: number;
  rateLimitStatus: string;
  coverage: string;
  lastError?: string;
}

export interface BacktestResult {
  sampleSize: number;
  evaluatedMatches: EvaluatedMatch[];
  hitRate: number;
  brierScoreAvg: number;
  logLossAvg: number;
  roiTheoretical: number;
  clvAvg: number;
  netProfit: number;
  maxDrawdown: number;
  byLeague: Record<string, { matches: number; hitRate: number; profit: number }>;
  profitCurve: Array<{ index: number; profit: number; match: string }>;
}

export interface UserSyncProfile {
  syncKey: string;
  lastSyncedAt?: string;
  bankroll: BankrollSettings;
  records: any[];
  weights: ModelWeights;
  profiles?: SearchProfile[];
  versions?: ModelVersionRecord[];
  auditLog?: AuditLogEntry[];
  watchlist?: WatchlistEntry[];
}
