/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { LeagueId, RealMatchStats } from '../types/football';

export const LEAGUES_CONFIG = [
  {
    id: 'col.1' as LeagueId,
    name: 'Liga BetPlay Dimayor',
    country: 'Colombia',
    flag: '🇨🇴',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/1543.png',
    oddsKey: 'soccer_colombia_primera_a',
  },
  {
    id: 'eng.1' as LeagueId,
    name: 'Premier League',
    country: 'Inglaterra',
    flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png',
    oddsKey: 'soccer_epl',
  },
  {
    id: 'esp.1' as LeagueId,
    name: 'LaLiga',
    country: 'España',
    flag: '🇪🇸',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/15.png',
    oddsKey: 'soccer_spain_la_liga',
  },
  {
    id: 'uefa.champions' as LeagueId,
    name: 'UEFA Champions League',
    country: 'Europa',
    flag: '🇪🇺',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2.png',
    oddsKey: 'soccer_uefa_champs_league',
  },
  {
    id: 'ita.1' as LeagueId,
    name: 'Serie A',
    country: 'Italia',
    flag: '🇮🇹',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/12.png',
    oddsKey: 'soccer_italy_serie_a',
  },
  {
    id: 'ger.1' as LeagueId,
    name: 'Bundesliga',
    country: 'Alemania',
    flag: '🇩🇪',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/10.png',
    oddsKey: 'soccer_germany_bundesliga',
  },
  {
    id: 'fra.1' as LeagueId,
    name: 'Ligue 1',
    country: 'Francia',
    flag: '🇫🇷',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/9.png',
    oddsKey: 'soccer_france_ligue_one',
  },
  {
    id: 'uefa.europa' as LeagueId,
    name: 'UEFA Europa League',
    country: 'Europa',
    flag: '🇪🇺',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2310.png',
    oddsKey: 'soccer_uefa_europa_league',
  },
  {
    id: 'eng.2' as LeagueId,
    name: 'Championship',
    country: 'Inglaterra (2ª)',
    flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/24.png',
    oddsKey: 'soccer_efl_champ',
  },
  {
    id: 'ned.1' as LeagueId,
    name: 'Eredivisie',
    country: 'Países Bajos',
    flag: '🇳🇱',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/11.png',
    oddsKey: 'soccer_netherlands_eredivisie',
  },
  {
    id: 'por.1' as LeagueId,
    name: 'Liga Portugal',
    country: 'Portugal',
    flag: '🇵🇹',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/14.png',
    oddsKey: 'soccer_portugal_primeira_liga',
  },
  {
    id: 'bra.1' as LeagueId,
    name: 'Brasileirão Série A',
    country: 'Brasil',
    flag: '🇧🇷',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/85.png',
    oddsKey: 'soccer_brazil_campeonato',
  },
  {
    id: 'arg.1' as LeagueId,
    name: 'Liga Profesional',
    country: 'Argentina',
    flag: '🇦🇷',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/1.png',
    oddsKey: 'soccer_argentina_primera_division',
  },
  {
    id: 'mex.1' as LeagueId,
    name: 'Liga MX',
    country: 'México',
    flag: '🇲🇽',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/22.png',
    oddsKey: 'soccer_mexico_ligamx',
  },
  {
    id: 'usa.1' as LeagueId,
    name: 'Major League Soccer',
    country: 'Estados Unidos',
    flag: '🇺🇸',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/19.png',
    oddsKey: 'soccer_usa_mls',
  },
  {
    id: 'uefa.conference' as LeagueId,
    name: 'UEFA Conference League',
    country: 'Europa',
    flag: '🇪🇺',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20349.png',
    oddsKey: 'soccer_uefa_europa_conference_league',
  },
  {
    id: 'copa.libertadores' as LeagueId,
    name: 'Copa Libertadores',
    country: 'Sudamérica',
    flag: '🏆',
    logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2035.png',
    oddsKey: 'soccer_conmebol_copa_libertadores',
  },
];

// Standings memory cache
const clientStandingsCache: Record<string, Record<string, any>> = {};

export async function fetchDirectStandings(leagueId: string): Promise<Record<string, any>> {
  if (clientStandingsCache[leagueId]) return clientStandingsCache[leagueId];

  try {
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${leagueId}/standings`);
    if (!res.ok) return {};
    const data = await res.json();
    const table: Record<string, any> = {};

    const entries = data.children?.[0]?.standings?.entries || [];
    entries.forEach((entry: any, index: number) => {
      const teamName = entry.team?.displayName || entry.team?.name;
      const statsMap: Record<string, number> = {};
      entry.stats?.forEach((s: any) => {
        statsMap[s.name] = Number(s.value);
      });

      if (teamName) {
        table[teamName.toLowerCase()] = {
          position: index + 1,
          gamesPlayed: statsMap['gamesPlayed'] || 0,
          wins: statsMap['wins'] || 0,
          draws: statsMap['ties'] || 0,
          losses: statsMap['losses'] || 0,
          goalsFor: statsMap['pointsFor'] || 0,
          goalsAgainst: statsMap['pointsAgainst'] || 0,
          points: statsMap['points'] || 0,
        };
      }
    });

    clientStandingsCache[leagueId] = table;
    return table;
  } catch (err) {
    console.warn(`Direct standings fetch error for ${leagueId}:`, err);
    return {};
  }
}

export function isEspnEventLive(event: any): boolean {
  if (!event) return false;
  const statusObj = event.status || event.competitions?.[0]?.status;
  const typeObj = statusObj?.type || {};

  if (typeObj.completed === true) return false;

  const state = String(typeObj.state || '').toLowerCase().trim();
  const statusName = String(typeObj.name || '').toUpperCase().trim();
  const detail = String(typeObj.detail || '').toUpperCase().trim();
  const shortDetail = String(typeObj.shortDetail || '').toUpperCase().trim();
  const description = String(typeObj.description || '').toUpperCase().trim();

  if (
    state === 'pre' ||
    state === 'post' ||
    statusName === 'STATUS_SCHEDULED' ||
    statusName === 'STATUS_POSTPONED' ||
    statusName === 'STATUS_CANCELED' ||
    shortDetail === 'SCHEDULED'
  ) {
    return false;
  }

  if (state === 'in' || state === 'live') return true;

  const liveNames = new Set([
    'STATUS_IN_PROGRESS',
    'STATUS_HALFTIME',
    'STATUS_FIRST_HALF',
    'STATUS_SECOND_HALF',
    'STATUS_OVERTIME',
    'STATUS_EXTRA_TIME',
    'STATUS_PENALTIES',
    'STATUS_SHOOTOUT',
    'STATUS_END_PERIOD',
    'STATUS_ADDED_TIME',
    'STATUS_LIVE',
    'IN_PROGRESS',
    'LIVE',
  ]);
  if (liveNames.has(statusName)) return true;

  const liveTokens = ['1H', '2H', 'HT', 'ET', 'PEN', 'LIVE', 'IN PROGRESS', 'FIRST HALF', 'SECOND HALF', 'HALFTIME', 'ENTRETIEMPO', 'EN VIVO', 'EN JUEGO'];
  if (
    liveTokens.includes(shortDetail) ||
    liveTokens.includes(detail) ||
    liveTokens.includes(description)
  ) {
    return true;
  }

  if (
    shortDetail !== "0'" &&
    (/^[1-9]\d*(\+\d+)?'$/.test(shortDetail) || /^[1-9]\d*'(\+\d+')?$/.test(shortDetail))
  ) {
    return true;
  }

  return false;
}

export function isEspnEventFinished(event: any): boolean {
  if (!event) return false;
  const statusObj = event.status || event.competitions?.[0]?.status;
  const typeObj = statusObj?.type || {};
  const state = String(typeObj.state || '').toLowerCase().trim();
  const statusName = String(typeObj.name || '').toUpperCase().trim();

  return (
    typeObj.completed === true ||
    state === 'post' ||
    statusName === 'STATUS_FULL_TIME' ||
    statusName === 'STATUS_FINAL' ||
    statusName === 'STATUS_FINAL_AET' ||
    statusName === 'STATUS_FINAL_PEN'
  );
}

export function extractEspnMatchStats(event: any, homeComp: any, awayComp: any): RealMatchStats {
  const comp = event?.competitions?.[0];
  const homeGoals = homeComp?.score !== undefined ? Number(homeComp.score) : 0;
  const awayGoals = awayComp?.score !== undefined ? Number(awayComp.score) : 0;
  const totalGoals = (Number.isFinite(homeGoals) ? homeGoals : 0) + (Number.isFinite(awayGoals) ? awayGoals : 0);

  const getStatNum = (competitor: any, names: string[], abbrs: string[] = []): number | undefined => {
    const stats: any[] = competitor?.statistics || [];
    const found = stats.find(
      (s: any) =>
        names.includes(String(s.name || '')) ||
        abbrs.includes(String(s.abbreviation || ''))
    );
    if (!found) return undefined;
    const val = Number(found.displayValue ?? found.value);
    return Number.isFinite(val) ? val : undefined;
  };

  const homeCorners = getStatNum(homeComp, ['wonCorners', 'corners'], ['CW', 'COR']);
  const awayCorners = getStatNum(awayComp, ['wonCorners', 'corners'], ['CW', 'COR']);
  const totalCorners =
    homeCorners !== undefined || awayCorners !== undefined
      ? (homeCorners ?? 0) + (awayCorners ?? 0)
      : undefined;

  const homeYC = getStatNum(homeComp, ['yellowCards'], ['YC']);
  const awayYC = getStatNum(awayComp, ['yellowCards'], ['YC']);
  const homeRC = getStatNum(homeComp, ['redCards'], ['RC']);
  const awayRC = getStatNum(awayComp, ['redCards'], ['RC']);

  const details: any[] = comp?.details || [];
  const detailYellows = details.filter((d: any) => d.yellowCard === true).length;
  const detailReds = details.filter((d: any) => d.redCard === true).length;

  let yellowCards: number | undefined;
  let redCards: number | undefined;
  let totalCards: number | undefined;

  if (homeYC !== undefined || awayYC !== undefined || homeRC !== undefined || awayRC !== undefined) {
    yellowCards = (homeYC ?? 0) + (awayYC ?? 0);
    redCards = (homeRC ?? 0) + (awayRC ?? 0);
    totalCards = yellowCards + redCards;
  } else if (details.length > 0 || isEspnEventFinished(event) || isEspnEventLive(event)) {
    yellowCards = detailYellows;
    redCards = detailReds;
    totalCards = detailYellows + detailReds;
  }

  const homeSOG = getStatNum(homeComp, ['shotsOnTarget'], ['SOG']);
  const awaySOG = getStatNum(awayComp, ['shotsOnTarget'], ['SOG']);
  const shotsOnTarget =
    homeSOG !== undefined || awaySOG !== undefined ? (homeSOG ?? 0) + (awaySOG ?? 0) : undefined;

  const homeFouls = getStatNum(homeComp, ['foulsCommitted'], ['FC']);
  const awayFouls = getStatNum(awayComp, ['foulsCommitted'], ['FC']);
  const foulsCommitted =
    homeFouls !== undefined || awayFouls !== undefined ? (homeFouls ?? 0) + (awayFouls ?? 0) : undefined;

  return {
    homeGoals: Number.isFinite(homeGoals) ? homeGoals : 0,
    awayGoals: Number.isFinite(awayGoals) ? awayGoals : 0,
    totalGoals,
    homeCorners,
    awayCorners,
    totalCorners,
    yellowCards,
    redCards,
    totalCards,
    shotsOnTarget,
    foulsCommitted,
  };
}

function americanToDecimalOdds(raw: unknown): number | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = String(raw).trim().toUpperCase();
  if (!str) return undefined;
  if (str === 'EVEN' || str === 'EV' || str === 'PK') return 2.0;
  const num = Number(str.replace(/^\+/, ''));
  if (!Number.isFinite(num) || num === 0) return undefined;
  let dec: number;
  if (num >= 100) {
    dec = 1 + num / 100;
  } else if (num <= -100) {
    dec = 1 + 100 / Math.abs(num);
  } else {
    return undefined;
  }
  return Number.isFinite(dec) && dec > 1.01 ? Number(dec.toFixed(2)) : undefined;
}

function extractEspnCompetitionOdds(comp: any): any[] {
  const rawOddsList: any[] = Array.isArray(comp?.odds) ? comp.odds : [];
  const parsed: any[] = [];
  const nowIso = new Date().toISOString();

  for (const odd of rawOddsList) {
    if (!odd || typeof odd !== 'object') continue;

    const home =
      americanToDecimalOdds(odd.moneyline?.home?.close?.odds) ??
      americanToDecimalOdds(odd.moneyline?.home?.open?.odds) ??
      americanToDecimalOdds(odd.homeTeamOdds?.moneyLine);
    const draw =
      americanToDecimalOdds(odd.moneyline?.draw?.close?.odds) ??
      americanToDecimalOdds(odd.moneyline?.draw?.open?.odds) ??
      americanToDecimalOdds(odd.drawOdds?.moneyLine);
    const away =
      americanToDecimalOdds(odd.moneyline?.away?.close?.odds) ??
      americanToDecimalOdds(odd.moneyline?.away?.open?.odds) ??
      americanToDecimalOdds(odd.awayTeamOdds?.moneyLine);

    if (!home || !draw || !away) continue;

    const totalLine = String(odd.total?.over?.close?.line || odd.total?.over?.open?.line || '');
    const is25Line = Number(odd.overUnder) === 2.5 || totalLine.includes('2.5');
    const over25 = is25Line
      ? americanToDecimalOdds(odd.total?.over?.close?.odds) ??
        americanToDecimalOdds(odd.total?.over?.open?.odds)
      : undefined;
    const under25 = is25Line
      ? americanToDecimalOdds(odd.total?.under?.close?.odds) ??
        americanToDecimalOdds(odd.total?.under?.open?.odds)
      : undefined;

    const openingHome = americanToDecimalOdds(odd.moneyline?.home?.open?.odds);
    const openingDraw = americanToDecimalOdds(odd.moneyline?.draw?.open?.odds);
    const openingAway = americanToDecimalOdds(odd.moneyline?.away?.open?.odds);

    parsed.push({
      bookmaker: odd.provider?.displayName || odd.provider?.name || 'ESPN',
      home,
      draw,
      away,
      ...(over25 ? { over25 } : {}),
      ...(under25 ? { under25 } : {}),
      ...(openingHome ? { openingHome } : {}),
      ...(openingDraw ? { openingDraw } : {}),
      ...(openingAway ? { openingAway } : {}),
      lastUpdated: nowIso,
      isEspnOdds: true,
    });
  }

  return parsed;
}

export function transformDirectEspnEvent(
  event: any,
  league: (typeof LEAGUES_CONFIG)[0],
  standings: Record<string, any>
): any {
  const comp = event.competitions?.[0];
  const competitors = comp?.competitors || [];
  const homeComp = competitors.find((c: any) => c.homeAway === 'home') || competitors[0];
  const awayComp = competitors.find((c: any) => c.homeAway === 'away') || competitors[1];

  const homeName = homeComp?.team?.displayName || homeComp?.team?.name || 'Local';
  const awayName = awayComp?.team?.displayName || awayComp?.team?.name || 'Visitante';
  const homeStanding = standings[homeName.toLowerCase()] || {};
  const awayStanding = standings[awayName.toLowerCase()] || {};

  const statusObj = event.status || comp?.status;
  const statusDetail =
    statusObj?.type?.shortDetail ||
    statusObj?.type?.detail ||
    statusObj?.type?.description ||
    '';
  const isCompleted = isEspnEventFinished(event);
  const isLive = isEspnEventLive(event);

  let status: 'scheduled' | 'live' | 'finished' = 'scheduled';
  if (isCompleted) status = 'finished';
  else if (isLive) status = 'live';

  const matchStats = extractEspnMatchStats(event, homeComp, awayComp);

  const hasHomeStanding = Boolean(homeStanding.gamesPlayed && homeStanding.gamesPlayed > 0);
  const hasAwayStanding = Boolean(awayStanding.gamesPlayed && awayStanding.gamesPlayed > 0);

  const homeWinPct = hasHomeStanding
    ? Number((homeStanding.wins / homeStanding.gamesPlayed).toFixed(3))
    : undefined;
  const awayWinPct = hasAwayStanding
    ? Number((awayStanding.wins / awayStanding.gamesPlayed).toFixed(3))
    : undefined;

  const homeElo = homeStanding.position ? 1600 + (10 - homeStanding.position) * 12 : undefined;
  const awayElo = awayStanding.position ? 1600 + (10 - awayStanding.position) * 12 : undefined;

  const officialObj = comp?.officials?.[0];
  const refereeName = officialObj?.displayName || officialObj?.fullName || undefined;

  // Sin inventar promedios ni filtrar estadísticas post-partido como pre-partido:
  // si ESPN no provee el dato antes del inicio, queda explícitamente como undefined (desconocido).
  const homeStats = {
    id: homeComp?.id || 'home',
    name: homeName,
    shortName: homeComp?.team?.abbreviation || homeName.slice(0, 3).toUpperCase(),
    logo: homeComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/soccer/500/${homeComp?.id}.png`,
    tablePosition: homeStanding.position || undefined,
    points: hasHomeStanding ? homeStanding.points : undefined,
    gamesPlayed: hasHomeStanding ? homeStanding.gamesPlayed : undefined,
    wins: hasHomeStanding ? homeStanding.wins : undefined,
    draws: hasHomeStanding ? homeStanding.draws : undefined,
    losses: hasHomeStanding ? homeStanding.losses : undefined,
    goalsFor: hasHomeStanding ? homeStanding.goalsFor : undefined,
    goalsAgainst: hasHomeStanding ? homeStanding.goalsAgainst : undefined,
    form: homeComp?.form || undefined,
    xGAvg: undefined,
    xGAgainstAvg: undefined,
    homeWinPct,
    awayWinPct: undefined,
    possessionAvg: undefined,
    shotsOnTargetAvg: undefined,
    restDays: undefined,
    cleanSheetsPct: undefined,
    lateGoalsConcededPct: undefined,
    keyPlayerMissing: undefined,
    eloRating: homeElo,
    cornersForAvg: undefined,
    cornersAgainstAvg: undefined,
    foulsAvg: undefined,
    cardsAvg: undefined,
  };

  const awayStats = {
    id: awayComp?.id || 'away',
    name: awayName,
    shortName: awayComp?.team?.abbreviation || awayName.slice(0, 3).toUpperCase(),
    logo: awayComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/soccer/500/${awayComp?.id}.png`,
    tablePosition: awayStanding.position || undefined,
    points: hasAwayStanding ? awayStanding.points : undefined,
    gamesPlayed: hasAwayStanding ? awayStanding.gamesPlayed : undefined,
    wins: hasAwayStanding ? awayStanding.wins : undefined,
    draws: hasAwayStanding ? awayStanding.draws : undefined,
    losses: hasAwayStanding ? awayStanding.losses : undefined,
    goalsFor: hasAwayStanding ? awayStanding.goalsFor : undefined,
    goalsAgainst: hasAwayStanding ? awayStanding.goalsAgainst : undefined,
    form: awayComp?.form || undefined,
    xGAvg: undefined,
    xGAgainstAvg: undefined,
    homeWinPct: undefined,
    awayWinPct,
    possessionAvg: undefined,
    shotsOnTargetAvg: undefined,
    restDays: undefined,
    cleanSheetsPct: undefined,
    lateGoalsConcededPct: undefined,
    keyPlayerMissing: undefined,
    eloRating: awayElo,
    cornersForAvg: undefined,
    cornersAgainstAvg: undefined,
    foulsAvg: undefined,
    cardsAvg: undefined,
  };

  const espnRealOdds = extractEspnCompetitionOdds(comp);
  const oddsList = espnRealOdds.length > 0 ? espnRealOdds : [];

  return {
    id: event.id,
    leagueId: league.id,
    leagueName: league.name,
    leagueFlag: league.flag,
    roundName: event.competitions?.[0]?.notes?.[0]?.headline || 'Jornada Regular',
    date: event.date,
    status,
    statusDisplay: statusDetail || (status === 'live' ? 'EN JUEGO' : 'PROGRAMADO'),
    clock: isLive
      ? statusObj?.displayClock && statusObj.displayClock !== "0'"
        ? statusObj.displayClock
        : statusDetail || 'EN VIVO'
      : undefined,
    homeTeam: homeStats,
    awayTeam: awayStats,
    homeScore: homeComp?.score !== undefined ? Number(homeComp.score) : undefined,
    awayScore: awayComp?.score !== undefined ? Number(awayComp.score) : undefined,
    odds: oddsList,
    venue: comp?.venue?.fullName,
    matchStats,
    refereeName,
    refereeCardsAvg: undefined,
    dataAvailability: {
      hasStandings: hasHomeStanding && hasAwayStanding,
      hasRecentGames: false,
      hasRealXG: false,
      hasInjuries: false,
      hasLineups: false,
      hasRealCornersStats: false,
      hasRealCardsStats: false,
      hasRealRefereeStats: false,
    },
  };
}

export function isMatchToday(dateStr: string): boolean {
  if (!dateStr) return false;
  const matchDate = new Date(dateStr);
  if (isNaN(matchDate.getTime())) return false;
  const now = new Date();

  const isSameLocal =
    matchDate.getFullYear() === now.getFullYear() &&
    matchDate.getMonth() === now.getMonth() &&
    matchDate.getDate() === now.getDate();

  try {
    const bogotaFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    if (bogotaFmt.format(matchDate) === bogotaFmt.format(now)) {
      return true;
    }
  } catch {
    // ignore if timezone unsupported
  }

  const isSameUTC =
    matchDate.getUTCFullYear() === now.getUTCFullYear() &&
    matchDate.getUTCMonth() === now.getUTCMonth() &&
    matchDate.getUTCDate() === now.getUTCDate();

  if (isSameLocal || isSameUTC) return true;

  const diffHours = (matchDate.getTime() - now.getTime()) / (1000 * 60 * 60);
  return diffHours >= -36 && diffHours <= 144;
}

export function isValidMatchForCompetition(
  homeName: string,
  awayName: string,
  leagueId: LeagueId
): boolean {
  const h = (homeName || '').toLowerCase();
  const a = (awayName || '').toLowerCase();

  if (
    (h.includes('sunderland') && a.includes('lech poznan')) ||
    (h.includes('lech poznan') && a.includes('sunderland')) ||
    (h.includes('celje') && a.includes('salzburg')) ||
    (h.includes('salzburg') && a.includes('celje'))
  ) {
    return false;
  }

  if (
    (h.includes('sunderland') || a.includes('sunderland')) &&
    (leagueId === 'uefa.europa' || leagueId === 'uefa.champions')
  ) {
    return false;
  }

  if ((h.includes('celje') || a.includes('celje')) && leagueId === 'uefa.europa') {
    return false;
  }

  if (leagueId === 'eng.1') {
    const nonPLClubs = ['lech poznan', 'celje', 'levante', 'stuttgart', 'monza', 'torino', 'brest'];
    if (nonPLClubs.some((c) => h.includes(c) || a.includes(c))) return false;
  }

  if (leagueId === 'esp.1') {
    const nonLaLiga = ['sunderland', 'lech poznan', 'celje', 'monza', 'torino', 'brest', 'stuttgart'];
    if (nonLaLiga.some((c) => h.includes(c) || a.includes(c))) return false;
  }

  return true;
}

export function normalizeTeamForOddsMatch(name: string): { full: string; tokens: string[] } {
  let clean = (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’.&-]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const aliasMap: Record<string, string> = {
    'internazionale': 'inter milan',
    'fc internazionale': 'inter milan',
    'inter': 'inter milan',
    'athletic club': 'athletic bilbao',
    'wolverhampton wanderers': 'wolves',
    'wolverhampton': 'wolves',
    'brighton and hove albion': 'brighton',
    'brighton hove albion': 'brighton',
    'tottenham hotspur': 'tottenham',
    'nottingham forest': 'nottm forest',
    'paris saint germain': 'psg',
    'borussia monchengladbach': 'monchengladbach',
    'bayer 04 leverkusen': 'leverkusen',
    'bayer leverkusen': 'leverkusen',
    'celta vigo': 'celta',
    'rc celta': 'celta',
    'celta de vigo': 'celta',
    'deportivo alaves': 'alaves',
    'nec nijmegen': 'nec',
    'n e c': 'nec',
    'fc groningen': 'groningen',
    'sporting cp': 'sporting lisbon',
    'independiente medellin': 'medellin',
    'dim': 'medellin',
    'atletico nacional': 'nacional',
    'america de cali': 'america cali',
    'deportivo cali': 'cali',
    'independiente santa fe': 'santa fe',
    'atletico junior': 'junior',
    'junior barranquilla': 'junior',
  };

  if (aliasMap[clean]) {
    clean = aliasMap[clean];
  }

  const stopWords = new Set([
    'fc', 'cf', 'sc', 'ac', 'cd', 'ud', 'rc', 'rcd', 'sv', 'bv', 'fk', 'sk', 'nk',
    'club', 'deportivo', 'atletico', 'real', 'sporting', 'de', 'del', 'la', 'el',
    'los', 'las', '04', '05', '1899', '1909', 'calcio', 'balompie', 'wanderers',
    'hotspur', 'albion', 'hove'
  ]);

  const rawTokens = clean.split(' ').filter(Boolean);
  const filteredTokens = rawTokens.filter((t) => !stopWords.has(t) && t.length >= 2);
  const tokens = filteredTokens.length > 0 ? filteredTokens : rawTokens;

  return {
    full: tokens.join(' '),
    tokens,
  };
}

export function doTeamNamesMatch(espnName: string, oddsName: string): boolean {
  if (!espnName || !oddsName) return false;
  const a = normalizeTeamForOddsMatch(espnName);
  const b = normalizeTeamForOddsMatch(oddsName);
  if (!a.full || !b.full) return false;

  if (a.full === b.full || a.full.includes(b.full) || b.full.includes(a.full)) {
    return true;
  }

  for (const ta of a.tokens) {
    for (const tb of b.tokens) {
      if (ta === tb && ta.length >= 3) return true;
      if (ta.length >= 4 && tb.length >= 4 && (ta.includes(tb) || tb.includes(ta))) {
        return true;
      }
    }
  }
  return false;
}

export function findMatchingOddsEvent(
  homeName: string,
  awayName: string,
  eventDate: string | undefined,
  oddsApiList: any[]
): any | undefined {
  if (!Array.isArray(oddsApiList) || oddsApiList.length === 0) return undefined;

  const exactBoth = oddsApiList.find(
    (om: any) =>
      doTeamNamesMatch(homeName, om.home_team || '') &&
      doTeamNamesMatch(awayName, om.away_team || '')
  );
  if (exactBoth) return exactBoth;

  const evTime = eventDate ? new Date(eventDate).getTime() : NaN;
  if (!isNaN(evTime)) {
    const byTimeAndOneTeam = oddsApiList.find((om: any) => {
      const omTime = om.commence_time ? new Date(om.commence_time).getTime() : NaN;
      if (isNaN(omTime)) return false;
      const diffHours = Math.abs(evTime - omTime) / (1000 * 60 * 60);
      if (diffHours > 18) return false;
      const homeMatches = doTeamNamesMatch(homeName, om.home_team || '');
      const awayMatches = doTeamNamesMatch(awayName, om.away_team || '');
      return homeMatches || awayMatches;
    });
    if (byTimeAndOneTeam) return byTimeAndOneTeam;
  }

  return undefined;
}

export function extractBookmakerOddsFromEvent(matched: any): any[] {
  const oddsList: any[] = [];
  if (!matched?.bookmakers?.length) return oddsList;

  matched.bookmakers.forEach((bm: any) => {
    const h2h = bm.markets?.find((m: any) => m.key === 'h2h');
    const totals = bm.markets?.find((m: any) => m.key === 'totals');

    const outcomes = h2h?.outcomes || [];
    const hOutcome =
      outcomes.find((o: any) => o.name === matched.home_team) ||
      outcomes.find((o: any) => doTeamNamesMatch(matched.home_team || '', o.name || ''));
    const aOutcome =
      outcomes.find((o: any) => o.name === matched.away_team) ||
      outcomes.find((o: any) => doTeamNamesMatch(matched.away_team || '', o.name || ''));
    const dOutcome = outcomes.find(
      (o: any) =>
        String(o.name || '').toLowerCase() === 'draw' ||
        String(o.name || '').toLowerCase() === 'empate'
    );

    const totalOutcomes = totals?.outcomes || [];
    const oOutcome = totalOutcomes.find(
      (o: any) => String(o.name || '').toLowerCase() === 'over' && Number(o.point) === 2.5
    );
    const uOutcome = totalOutcomes.find(
      (o: any) => String(o.name || '').toLowerCase() === 'under' && Number(o.point) === 2.5
    );

    const has1X2 =
      Boolean(hOutcome && Number(hOutcome.price) > 1.0) &&
      Boolean(dOutcome && Number(dOutcome.price) > 1.0) &&
      Boolean(aOutcome && Number(aOutcome.price) > 1.0);
    const hasOU25 =
      Boolean(oOutcome && Number(oOutcome.price) > 1.0) &&
      Boolean(uOutcome && Number(uOutcome.price) > 1.0);

    if ((has1X2 || hasOU25) && (bm.title || bm.key)) {
      oddsList.push({
        bookmaker: bm.title || bm.key,
        ...(has1X2
          ? {
              home: Number(hOutcome.price),
              draw: Number(dOutcome.price),
              away: Number(aOutcome.price),
            }
          : {}),
        ...(hasOU25
          ? {
              over25: Number(oOutcome.price),
              under25: Number(uOutcome.price),
            }
          : {}),
        lastUpdated: bm.last_update || new Date().toISOString(),
        isLiveOddsApi: true,
      });
    }
  });

  return oddsList;
}

const ODDS_CACHE_TTL_MS = 4 * 60 * 60 * 1000; // 4 horas
const ODDS_CACHE_PREFIX = 'kvantbet_odds_cache_v1_';
const clientOddsApiCache: Record<string, { timestamp: number; data: any[] }> = {};

function getUpstashCredentials(): { url?: string; token?: string } {
  try {
    const env = (import.meta as any)?.env;
    const nodeEnv = typeof process !== 'undefined' ? process.env : undefined;
    return {
      url: env?.VITE_UPSTASH_REDIS_REST_URL || nodeEnv?.UPSTASH_REDIS_REST_URL || nodeEnv?.VITE_UPSTASH_REDIS_REST_URL,
      token: env?.VITE_UPSTASH_REDIS_REST_TOKEN || nodeEnv?.UPSTASH_REDIS_REST_TOKEN || nodeEnv?.VITE_UPSTASH_REDIS_REST_TOKEN,
    };
  } catch {
    return {};
  }
}

function readLocalOddsCache(cacheKey: string): { timestamp: number; data: any[] } | null {
  const mem = clientOddsApiCache[cacheKey];
  if (mem && Date.now() - mem.timestamp < ODDS_CACHE_TTL_MS) {
    return mem;
  }
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${ODDS_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.timestamp === 'number' && Array.isArray(parsed.data)) {
      if (Date.now() - parsed.timestamp < ODDS_CACHE_TTL_MS) {
        clientOddsApiCache[cacheKey] = parsed;
        return parsed;
      }
    }
  } catch {}
  return null;
}

function writeLocalOddsCache(cacheKey: string, entry: { timestamp: number; data: any[] }): void {
  clientOddsApiCache[cacheKey] = entry;
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${ODDS_CACHE_PREFIX}${cacheKey}`, JSON.stringify(entry));
  } catch {}
}

async function readUpstashOddsCache(cacheKey: string): Promise<{ timestamp: number; data: any[] } | null> {
  const { url, token } = getUpstashCredentials();
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/get/odds_cache:${cacheKey}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json.result) return null;
    const parsed = typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
    if (parsed && typeof parsed.timestamp === 'number' && Array.isArray(parsed.data)) {
      if (Date.now() - parsed.timestamp < ODDS_CACHE_TTL_MS) {
        return parsed;
      }
    }
  } catch {}
  return null;
}

async function writeUpstashOddsCache(cacheKey: string, entry: { timestamp: number; data: any[] }): Promise<void> {
  const { url, token } = getUpstashCredentials();
  if (!url || !token) return;
  try {
    await fetch(`${url}/set/odds_cache:${cacheKey}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(entry),
    });
  } catch {}
}

export async function fetchOddsApiDirectClient(
  sportKey: string,
  apiKey: string,
  forceRefresh: boolean = false
): Promise<any[]> {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey || !sportKey) return [];

  const cacheKey = `${sportKey}_${cleanKey.slice(0, 8)}`;
  if (!forceRefresh) {
    const localCached = readLocalOddsCache(cacheKey);
    if (localCached) return localCached.data;

    const upstashCached = await readUpstashOddsCache(cacheKey);
    if (upstashCached) {
      writeLocalOddsCache(cacheKey, upstashCached);
      return upstashCached.data;
    }
  }

  try {
    const url = `https://api.the-odds-api.com/v4/sports/${sportKey}/odds/?apiKey=${encodeURIComponent(
      cleanKey
    )}&regions=eu&markets=h2h,totals&oddsFormat=decimal`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data)) {
      const entry = { timestamp: Date.now(), data };
      writeLocalOddsCache(cacheKey, entry);
      writeUpstashOddsCache(cacheKey, entry);
      return data;
    }
    return [];
  } catch {
    return [];
  }
}

export async function hydrateMatchesWithLiveOddsApi(
  matches: any[],
  oddsApiKey: string,
  forceRefresh: boolean = false,
  allowedLeagues?: LeagueId[]
): Promise<any[]> {
  const cleanKey = (oddsApiKey || '').trim();
  if (!cleanKey || !Array.isArray(matches) || matches.length === 0) return matches;

  const nowMs = Date.now();
  const hasLeagueFilter = Array.isArray(allowedLeagues) && allowedLeagues.length > 0;

  const activeLeagueIds = Array.from(
    new Set(
      matches
        .filter((m) => {
          if (m.status === 'finished') return false;
          if (!forceRefresh && m.odds?.some((o: any) => o.isLiveOddsApi)) return false;
          if (hasLeagueFilter && !allowedLeagues!.includes(m.leagueId)) return false;
          if (m.date) {
            const diffHours = (new Date(m.date).getTime() - nowMs) / (1000 * 60 * 60);
            if (Number.isFinite(diffHours) && (diffHours < -4 || diffHours > 48)) return false;
          }
          return true;
        })
        .map((m) => m.leagueId as LeagueId)
    )
  );

  if (activeLeagueIds.length === 0) return matches;

  const oddsByLeague = new Map<string, any[]>();

  const batchSize = 3;
  for (let i = 0; i < activeLeagueIds.length; i += batchSize) {
    const batch = activeLeagueIds.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (lid) => {
        const cfg = LEAGUES_CONFIG.find((l) => l.id === lid);
        if (!cfg?.oddsKey) return;
        const oddsEvents = await fetchOddsApiDirectClient(cfg.oddsKey, cleanKey, forceRefresh);
        if (oddsEvents.length > 0) {
          oddsByLeague.set(lid, oddsEvents);
        }
      })
    );
  }

  if (oddsByLeague.size === 0) return matches;

  return matches.map((m) => {
    const leagueOdds = oddsByLeague.get(m.leagueId);
    if (!leagueOdds || leagueOdds.length === 0) return m;

    const matched = findMatchingOddsEvent(
      m.homeTeam?.name || '',
      m.awayTeam?.name || '',
      m.date,
      leagueOdds
    );
    if (!matched) return m;

    const extracted = extractBookmakerOddsFromEvent(matched);
    if (extracted.length > 0) {
      return {
        ...m,
        odds: extracted,
      };
    }
    return m;
  });
}

export async function fetchMatchesDirectlyFromEspn(
  leagueFilter: LeagueId | 'all' = 'all',
  oddsApiKey: string = '',
  forceRefresh: boolean = false
): Promise<any[]> {
  const leaguesToFetch =
    leagueFilter === 'all'
      ? LEAGUES_CONFIG
      : LEAGUES_CONFIG.filter((l) => l.id === leagueFilter);

  const allMatches: any[] = [];
  const seenEventIds = new Set<string>();

  // Calculamos la fecha de HOY y de AYER
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const todayYMD =
    today.getUTCFullYear().toString() +
    String(today.getUTCMonth() + 1).padStart(2, '0') +
    String(today.getUTCDate()).padStart(2, '0');

  const yesterdayYMD =
    yesterday.getUTCFullYear().toString() +
    String(yesterday.getUTCMonth() + 1).padStart(2, '0') +
    String(yesterday.getUTCDate()).padStart(2, '0');

  await Promise.all(
    leaguesToFetch.map(async (league) => {
      try {
        const espnSlug = league.id === 'copa.libertadores' ? 'conmebol.libertadores' : league.id;
        const standings = await fetchDirectStandings(espnSlug);
        
        // 1. Descargar partidos del Scoreboard actual (Hoy y próximos)
        const sbRes = await fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard`
        );
        
        const rawEvents: any[] = [];
        let calendar: string[] = [];
        if (sbRes.ok) {
          const sbData = await sbRes.json();
          rawEvents.push(...(sbData.events || []));
          if (Array.isArray(sbData.leagues?.[0]?.calendar)) {
            calendar = sbData.leagues[0].calendar;
          }
        }

        // 2. 🚨 NUEVO: Descargar partidos de AYER explícitamente
        try {
          const yRes = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard?dates=${yesterdayYMD}`
          );
          if (yRes.ok) {
            const yData = await yRes.json();
            rawEvents.push(...(yData.events || []));
          }
        } catch (err) {
          console.warn(`No se pudieron cargar los partidos de ayer para ${espnSlug}`);
        }

        const countUpcoming = (evs: any[]) =>
          evs.filter((ev: any) => !isEspnEventFinished(ev) && !isEspnEventLive(ev)).length;

        const toYmd = (dt: Date) =>
          dt.getUTCFullYear().toString() +
          String(dt.getUTCMonth() + 1).padStart(2, '0') +
          String(dt.getUTCDate()).padStart(2, '0');

        const todayYmd = toYmd(today);
        const upcomingCalendarDates = calendar
          .map((d: string) => new Date(d))
          .filter((dt: Date) => !isNaN(dt.getTime()) && toYmd(dt) >= todayYmd)
          .sort((a: Date, b: Date) => a.getTime() - b.getTime())
          .slice(0, 2);

        // 3. Buscar próximas fechas reales del calendario ESPN si faltan partidos futuros
        if (countUpcoming(rawEvents) < 4 && upcomingCalendarDates.length > 0) {
          const fetchedYmds = new Set<string>();
          for (const nextDt of upcomingCalendarDates) {
            if (countUpcoming(rawEvents) >= 6) break;
            const ymd = toYmd(nextDt);
            if (fetchedYmds.has(ymd)) continue;
            fetchedYmds.add(ymd);
            try {
              const nextRes = await fetch(
                `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard?dates=${ymd}`
              );
              if (nextRes.ok) {
                const nextData = await nextRes.json();
                rawEvents.push(...(nextData.events || []));
              }
            } catch (err) {}
          }
        } else {
          const refDateStr = rawEvents[0]?.date;
          if (refDateStr && countUpcoming(rawEvents) < 4) {
            const baseDate = new Date(refDateStr);
            if (!isNaN(baseDate.getTime())) {
              for (const dayOffset of [1, 2]) {
                if (countUpcoming(rawEvents) >= 6) break;
                const nextDt = new Date(baseDate.getTime() + dayOffset * 86400 * 1000);
                const ymd = toYmd(nextDt);
                try {
                  const nextRes = await fetch(
                    `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard?dates=${ymd}`
                  );
                  if (nextRes.ok) {
                    const nextData = await nextRes.json();
                    rawEvents.push(...(nextData.events || []));
                  }
                } catch (err) {}
              }
            }
          }
        }

        // Procesar y evitar duplicados
        for (const ev of rawEvents) {
          if (!ev.id || seenEventIds.has(ev.id)) continue;
          seenEventIds.add(ev.id);
          
          // Usamos la función correcta de tu archivo
          const parsedMatch = transformDirectEspnEvent(ev, league, standings);
          if (parsedMatch) {
            allMatches.push(parsedMatch);
          }
        }
      } catch (err: any) {
        console.warn(`Error fetching ESPN for ${league.id}:`, err?.message);
      }
    })
  );

  return allMatches;
}

const espnSummaryCache: Record<string, { timestamp: number; data: any }> = {};
const ESPN_SUMMARY_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora

function parseTeamLastFiveSummary(
  teamEntry: any,
  teamId: string,
  kickoffMs: number
): {
  restDays?: number;
  cleanSheetsPct?: number;
  recentGoalsForAvg?: number;
  recentGoalsAgainstAvg?: number;
  form?: string;
} {
  const events: any[] = Array.isArray(teamEntry?.events) ? teamEntry.events : [];
  if (events.length === 0) return {};

  let mostRecentPastMs: number | undefined;
  let validGames = 0;
  let cleanSheets = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  const formChars: string[] = [];

  for (const ev of events) {
    const evMs = ev?.gameDate ? new Date(ev.gameDate).getTime() : NaN;
    if (!Number.isFinite(evMs) || (Number.isFinite(kickoffMs) && evMs >= kickoffMs)) {
      continue;
    }
    if (mostRecentPastMs === undefined || evMs > mostRecentPastMs) {
      mostRecentPastMs = evMs;
    }

    const hScore = Number(ev?.homeTeamScore);
    const aScore = Number(ev?.awayTeamScore);
    if (!Number.isFinite(hScore) || !Number.isFinite(aScore)) continue;

    const isHome =
      String(ev?.homeTeamId || '') === String(teamId) ||
      String(ev?.atVs || '').toLowerCase() === 'vs';
    const gf = isHome ? hScore : aScore;
    const ga = isHome ? aScore : hScore;

    validGames += 1;
    goalsFor += gf;
    goalsAgainst += ga;
    if (ga === 0) cleanSheets += 1;

    const resChar = String(ev?.gameResult || '').toUpperCase();
    if (resChar === 'W' || resChar === 'D' || resChar === 'L') {
      formChars.push(resChar);
    } else {
      formChars.push(gf > ga ? 'W' : gf === ga ? 'D' : 'L');
    }
  }

  let restDays: number | undefined;
  if (mostRecentPastMs !== undefined && Number.isFinite(kickoffMs)) {
    const diffDays = Math.round((kickoffMs - mostRecentPastMs) / (1000 * 60 * 60 * 24));
    if (diffDays >= 1 && diffDays <= 30) {
      restDays = diffDays;
    }
  }

  return {
    restDays,
    ...(validGames > 0
      ? {
          cleanSheetsPct: Number((cleanSheets / validGames).toFixed(3)),
          recentGoalsForAvg: Number((goalsFor / validGames).toFixed(2)),
          recentGoalsAgainstAvg: Number((goalsAgainst / validGames).toFixed(2)),
        }
      : {}),
    ...(formChars.length > 0 ? { form: formChars.slice(0, 5).join('') } : {}),
  };
}

const espnPastEventStatsCache: Record<
  string,
  {
    timestamp: number;
    teams: Array<{
      id: string;
      cornersFor?: number;
      fouls?: number;
      cards?: number;
    }>;
  }
> = {};
const ESPN_PAST_STATS_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

function readBoxscoreStat(statistics: any[], names: string[]): number | undefined {
  const found = statistics.find((s: any) => names.includes(String(s?.name || '')));
  if (!found) return undefined;
  const val = Number(found.displayValue ?? found.value);
  return Number.isFinite(val) && val >= 0 ? val : undefined;
}

async function fetchRealTeamBoxscoreAverages(
  teamEntry: any,
  teamId: string,
  leagueId: string,
  kickoffMs: number
): Promise<{
  cornersForAvg?: number;
  cornersAgainstAvg?: number;
  foulsAvg?: number;
  cardsAvg?: number;
}> {
  const events: any[] = Array.isArray(teamEntry?.events) ? teamEntry.events : [];
  if (events.length === 0 || !teamId) return {};

  const pastIds: Array<{ id: string; leagueSlug: string }> = [];
  const defaultSlug = leagueId === 'copa.libertadores' ? 'conmebol.libertadores' : leagueId;

  for (const ev of events) {
    const evMs = ev?.gameDate ? new Date(ev.gameDate).getTime() : NaN;
    if (!Number.isFinite(evMs) || (Number.isFinite(kickoffMs) && evMs >= kickoffMs)) continue;
    const evId = String(ev?.id || '').trim();
    if (!evId) continue;
    const slug = String(ev?.leagueSlug || ev?.league?.slug || defaultSlug).trim() || defaultSlug;
    pastIds.push({ id: evId, leagueSlug: slug });
    if (pastIds.length >= 5) break;
  }

  if (pastIds.length < 3) return {};

  let cForSum = 0, cAgainstSum = 0, cCount = 0;
  let fSum = 0, fCount = 0;
  let cardsSum = 0, cardsCount = 0;
  const now = Date.now();

  await Promise.all(
    pastIds.map(async ({ id, leagueSlug }) => {
      const cacheKey = `${leagueSlug}_${id}`;
      let parsed = espnPastEventStatsCache[cacheKey];
      if (!parsed || now - parsed.timestamp >= ESPN_PAST_STATS_TTL_MS) {
        try {
          const res = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/summary?event=${encodeURIComponent(id)}`
          );
          if (!res.ok) return;
          const json = await res.json();
          const boxTeams: any[] = Array.isArray(json?.boxscore?.teams) ? json.boxscore.teams : [];
          if (boxTeams.length < 2) return;
          const teams = boxTeams.map((bt: any) => {
            const stats: any[] = Array.isArray(bt?.statistics) ? bt.statistics : [];
            const yc = readBoxscoreStat(stats, ['yellowCards']);
            const rc = readBoxscoreStat(stats, ['redCards']);
            return {
              id: String(bt?.team?.id || ''),
              cornersFor: readBoxscoreStat(stats, ['wonCorners', 'corners']),
              fouls: readBoxscoreStat(stats, ['foulsCommitted', 'fouls']),
              cards: yc !== undefined || rc !== undefined ? (yc ?? 0) + (rc ?? 0) : undefined,
            };
          });
          parsed = { timestamp: now, teams };
          espnPastEventStatsCache[cacheKey] = parsed;
        } catch {
          return;
        }
      }

      const mine = parsed.teams.find((t) => t.id === String(teamId));
      const opp = parsed.teams.find((t) => t.id !== String(teamId));
      if (!mine || !opp) return;

      if (mine.cornersFor !== undefined && opp.cornersFor !== undefined) {
        cForSum += mine.cornersFor;
        cAgainstSum += opp.cornersFor;
        cCount += 1;
      }
      if (mine.fouls !== undefined) {
        fSum += mine.fouls;
        fCount += 1;
      }
      if (mine.cards !== undefined) {
        cardsSum += mine.cards;
        cardsCount += 1;
      }
    })
  );

  return {
    ...(cCount >= 3
      ? {
          cornersForAvg: Number((cForSum / cCount).toFixed(2)),
          cornersAgainstAvg: Number((cAgainstSum / cCount).toFixed(2)),
        }
      : {}),
    ...(fCount >= 3 ? { foulsAvg: Number((fSum / fCount).toFixed(2)) } : {}),
    ...(cardsCount >= 3 ? { cardsAvg: Number((cardsSum / cardsCount).toFixed(2)) } : {}),
  };
}

/**
 * Hidrata partidos PROGRAMADOS próximos (<= 48h) con datos reales pre-partido del endpoint público
 * /summary de ESPN: descanso real (restDays), racha real y porterías a cero de los últimos 5 juegos,
 * promedios reales de córners/faltas/tarjetas de ambos equipos (mín. 3 partidos previos con boxscore),
 * árbitro oficial asignado y disponibilidad de alineaciones confirmadas.
 * Nunca rellena con valores falsos los campos que ESPN no provee.
 */
export async function hydrateUpcomingMatchesWithEspnSummary(
  matches: any[],
  allowedLeagues?: LeagueId[]
): Promise<any[]> {
  if (!Array.isArray(matches) || matches.length === 0) return matches;

  const nowMs = Date.now();
  const hasLeagueFilter = Array.isArray(allowedLeagues) && allowedLeagues.length > 0;

  const targets = matches.filter((m) => {
    if (m.status !== 'scheduled' || !m.id || !m.leagueId) return false;
    if (hasLeagueFilter && !allowedLeagues!.includes(m.leagueId)) return false;
    const kickoffMs = new Date(m.date).getTime();
    if (!Number.isFinite(kickoffMs)) return false;
    const diffHours = (kickoffMs - nowMs) / (1000 * 60 * 60);
    return diffHours >= -2 && diffHours <= 48;
  });

  if (targets.length === 0) return matches;

  const summaryById = new Map<string, any>();
  const batchSize = 5;

  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (m) => {
        const cacheKey = `${m.leagueId}_${m.id}`;
        const cached = espnSummaryCache[cacheKey];
        if (cached && nowMs - cached.timestamp < ESPN_SUMMARY_CACHE_TTL_MS) {
          summaryById.set(m.id, cached.data);
          return;
        }
        try {
          const espnSlug = m.leagueId === 'copa.libertadores' ? 'conmebol.libertadores' : m.leagueId;
          const res = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/summary?event=${encodeURIComponent(m.id)}`
          );
          if (!res.ok) return;
          const data = await res.json();
          espnSummaryCache[cacheKey] = { timestamp: Date.now(), data };
          summaryById.set(m.id, data);
        } catch {
          // Si ESPN summary falla, el partido queda honestamente con sus datos desconocidos
        }
      })
    );
  }

  if (summaryById.size === 0) return matches;

  const results: any[] = [];
  for (const m of matches) {
    const summary = summaryById.get(m.id);
    if (!summary) {
      results.push(m);
      continue;
    }

    const kickoffMs = new Date(m.date).getTime();
    const lastFive: any[] = Array.isArray(summary.lastFiveGames) ? summary.lastFiveGames : [];

    const findTeamLast5 = (teamId: string, fallbackIndex: number) =>
      lastFive.find((entry: any) => String(entry?.team?.id || '') === String(teamId)) ||
      lastFive[fallbackIndex];

    const homeEntry = findTeamLast5(m.homeTeam?.id, 0);
    const awayEntry = findTeamLast5(m.awayTeam?.id, 1);

    const homeL5 = parseTeamLastFiveSummary(homeEntry, m.homeTeam?.id, kickoffMs);
    const awayL5 = parseTeamLastFiveSummary(awayEntry, m.awayTeam?.id, kickoffMs);

    const [homeBoxAvg, awayBoxAvg] = await Promise.all([
      fetchRealTeamBoxscoreAverages(homeEntry, m.homeTeam?.id, m.leagueId, kickoffMs),
      fetchRealTeamBoxscoreAverages(awayEntry, m.awayTeam?.id, m.leagueId, kickoffMs),
    ]);

    const officialObj = summary?.gameInfo?.officials?.[0];
    const summaryRefName = officialObj?.displayName || officialObj?.fullName;

    const rosters: any[] = Array.isArray(summary?.rosters) ? summary.rosters : [];
    const hasConfirmedLineups =
      rosters.length >= 2 &&
      rosters.every((r: any) => Array.isArray(r?.roster) && r.roster.length >= 11);

    const hasRecentGames = Boolean(
      (homeL5.recentGoalsForAvg !== undefined && awayL5.recentGoalsForAvg !== undefined) ||
      (homeL5.restDays !== undefined && awayL5.restDays !== undefined)
    );

    const hasRealCornersStats = Boolean(
      homeBoxAvg.cornersForAvg !== undefined &&
      homeBoxAvg.cornersAgainstAvg !== undefined &&
      awayBoxAvg.cornersForAvg !== undefined &&
      awayBoxAvg.cornersAgainstAvg !== undefined
    );

    const hasRealCardsStats = Boolean(
      homeBoxAvg.foulsAvg !== undefined &&
      homeBoxAvg.cardsAvg !== undefined &&
      awayBoxAvg.foulsAvg !== undefined &&
      awayBoxAvg.cardsAvg !== undefined
    );

    results.push({
      ...m,
      refereeName: m.refereeName || summaryRefName || undefined,
      homeTeam: {
        ...m.homeTeam,
        ...(homeL5.restDays !== undefined ? { restDays: homeL5.restDays } : {}),
        ...(homeL5.cleanSheetsPct !== undefined ? { cleanSheetsPct: homeL5.cleanSheetsPct } : {}),
        ...(homeL5.recentGoalsForAvg !== undefined ? { recentGoalsForAvg: homeL5.recentGoalsForAvg } : {}),
        ...(homeL5.recentGoalsAgainstAvg !== undefined ? { recentGoalsAgainstAvg: homeL5.recentGoalsAgainstAvg } : {}),
        ...(homeBoxAvg.cornersForAvg !== undefined ? { cornersForAvg: homeBoxAvg.cornersForAvg } : {}),
        ...(homeBoxAvg.cornersAgainstAvg !== undefined ? { cornersAgainstAvg: homeBoxAvg.cornersAgainstAvg } : {}),
        ...(homeBoxAvg.foulsAvg !== undefined ? { foulsAvg: homeBoxAvg.foulsAvg } : {}),
        ...(homeBoxAvg.cardsAvg !== undefined ? { cardsAvg: homeBoxAvg.cardsAvg } : {}),
        ...(!m.homeTeam?.form && homeL5.form ? { form: homeL5.form } : {}),
      },
      awayTeam: {
        ...m.awayTeam,
        ...(awayL5.restDays !== undefined ? { restDays: awayL5.restDays } : {}),
        ...(awayL5.cleanSheetsPct !== undefined ? { cleanSheetsPct: awayL5.cleanSheetsPct } : {}),
        ...(awayL5.recentGoalsForAvg !== undefined ? { recentGoalsForAvg: awayL5.recentGoalsForAvg } : {}),
        ...(awayL5.recentGoalsAgainstAvg !== undefined ? { recentGoalsAgainstAvg: awayL5.recentGoalsAgainstAvg } : {}),
        ...(awayBoxAvg.cornersForAvg !== undefined ? { cornersForAvg: awayBoxAvg.cornersForAvg } : {}),
        ...(awayBoxAvg.cornersAgainstAvg !== undefined ? { cornersAgainstAvg: awayBoxAvg.cornersAgainstAvg } : {}),
        ...(awayBoxAvg.foulsAvg !== undefined ? { foulsAvg: awayBoxAvg.foulsAvg } : {}),
        ...(awayBoxAvg.cardsAvg !== undefined ? { cardsAvg: awayBoxAvg.cardsAvg } : {}),
        ...(!m.awayTeam?.form && awayL5.form ? { form: awayL5.form } : {}),
      },
      dataAvailability: {
        ...(m.dataAvailability || {
          hasStandings: false,
          hasRecentGames: false,
          hasRealXG: false,
          hasInjuries: false,
          hasLineups: false,
          hasRealCornersStats: false,
          hasRealCardsStats: false,
          hasRealRefereeStats: false,
        }),
        hasRecentGames,
        hasLineups: hasConfirmedLineups,
        hasRealCornersStats,
        hasRealCardsStats,
      },
    });
  }

  return results;
}

