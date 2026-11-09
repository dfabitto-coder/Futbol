/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AuditLogEntry,
  BankrollSettings,
  EvaluatedMatch,
  LeagueId,
  Match,
  ModelVersionRecord,
  ModelWeights,
  SearchProfile,
  ValueEdgeSignal,
  WatchlistEntry,
} from './types/football';
import {
  deduplicateEvaluatedMatches,
  enrichMatchesWithEngine,
  evaluateFinishedMatchesAutomatically,
  fetchMatches,
  reconcileEvaluatedMatch,
} from './services/api';
import {
  CURRENT_MODEL_VERSION,
  DEFAULT_MODEL_WEIGHTS,
} from './engine/quantitativeModel';
import { DEFAULT_BANKROLL } from './engine/valueBetting';
import { MinimalistHeader } from './components/MinimalistHeader';
import { MainTabId, MinimalistTabBar } from './components/MinimalistTabBar';
import { Top5Tab } from './components/tabs/Top5Tab';
import { isMatchCurrentlyLive, MatchesTab, isMatchToday } from './components/tabs/MatchesTab';
import { ModelLearningTab } from './components/tabs/ModelLearningTab';
import { MarketsPerformanceTab } from './components/tabs/MarketsPerformanceTab';
import { VariablesAndFiltersTab } from './components/tabs/VariablesAndFiltersTab';
import { SettingsTab } from './components/tabs/SettingsTab';
import { FirebaseSyncModal } from './components/FirebaseSyncModal';
import { MonteCarloModal } from './components/MonteCarloModal';
import { NotificationsModal } from './components/NotificationsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  evaluateSmartQuotaSchedule,
  getDefaultNotificationConfig,
  NotificationScheduleConfig,
  sendTop2UpcomingToTelegram,
} from './services/telegramNotifications';
import { CurrencyProvider, normalizeCurrencyCode } from './context/CurrencyContext';
import {
  doesEvaluatedRecordPassGlobalFilters,
  doesSignalPassGlobalFilters,
  FilterProvider,
} from './context/FilterContext';

// ============================================================================
// 🚀 REEMPLAZO DE FIREBASE POR UPSTASH (Inyección de lógica)
// ============================================================================
const getConnectedEmail = () => {
  try { return localStorage.getItem('user_email'); } catch { return null; }
};

const upstashFetch = async (key: string, email: string | null) => {
  if (!email) return null;
  const url = import.meta.env.VITE_UPSTASH_REDIS_REST_URL;
  const token = import.meta.env.VITE_UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/get/${email}:${key}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    return data.result ? JSON.parse(data.result) : null;
  } catch (err) {
    console.error('Error leyendo Upstash:', err);
    return null;
  }
};

const upstashSet = async (key: string, value: any, email: string | null) => {
  if (!email) return;
  const url = import.meta.env.VITE_UPSTASH_REDIS_REST_URL;
  const token = import.meta.env.VITE_UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return;
  try {
    await fetch(`${url}/set/${email}:${key}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(value),
    });
  } catch (err) {
    console.error('Error guardando en Upstash:', err);
  }
};

const loadUserDataFromFirestore = async (email: string) => {
  return await upstashFetch('user_data', email);
};

const saveUserDataToFirestore = async (email: string, data: any) => {
  await upstashSet('user_data', data, email);
};

const loadNotificationConfigFromFirestore = async (email: string | null) => {
  return await upstashFetch('telegram_schedule', email);
};

const saveNotificationConfigToFirestore = async (config: any, email: string | null) => {
  await upstashSet('telegram_schedule', config, email);
};
// ============================================================================

const DEFAULT_PROFILES: SearchProfile[] = [
  {
    id: 'profile_default',
    name: 'Estándar Multimercado (Dixon-Coles)',
    isDefault: true,
    minEdge: 3.5,
    minConfidence: 60,
    minOdds: 1.25,
    maxOdds: 5.5,
    selectedLeagues: [
      'col.1', 'eng.1', 'esp.1', 'uefa.champions', 'ita.1', 'ger.1', 'fra.1',
      'uefa.europa', 'eng.2', 'ned.1', 'por.1', 'bra.1', 'arg.1', 'mex.1',
      'usa.1', 'uefa.conference', 'copa.libertadores',
    ],
    selectedMarkets: [
      '1X2', 'OverUnder15', 'OverUnder25', 'OverUnder35', 'BTTS', 'AsianHandicap',
    ],
    top5Count: 5,
    filterObjective: 'VALUE',
    minProbability: 50,
    weights: DEFAULT_MODEL_WEIGHTS,
    createdAt: '2026-10-19T00:00:00Z',
    updatedAt: '2026-10-19T00:00:00Z',
  },
  {
    id: 'profile_high_prob',
    name: '🎯 Mayor Probabilidad de Acierto (Winrate > 60%)',
    isDefault: false,
    filterObjective: 'PROBABILITY',
    minEdge: 1.0,
    minProbability: 60,
    minConfidence: 65,
    minOdds: 1.20,
    maxOdds: 2.80,
    selectedLeagues: [
      'eng.1', 'esp.1', 'uefa.champions', 'ita.1', 'ger.1', 'fra.1',
      'uefa.europa', 'eng.2', 'ned.1', 'por.1', 'bra.1', 'arg.1', 'mex.1',
      'usa.1', 'uefa.conference', 'copa.libertadores',
    ],
    selectedMarkets: [
      '1X2', 'DoubleChance', 'OverUnder15', 'OverUnder25', 'BTTS', 'DNB',
    ],
    top5Count: 5,
    weights: DEFAULT_MODEL_WEIGHTS,
    createdAt: '2026-10-19T00:00:00Z',
    updatedAt: '2026-10-19T00:00:00Z',
  },
  {
    id: 'profile_high_value',
    name: 'Alto Valor Sharp (Edge >= 6%)',
    isDefault: false,
    filterObjective: 'VALUE',
    minProbability: 40,
    minEdge: 6.0,
    minConfidence: 65,
    minOdds: 1.5,
    maxOdds: 4.5,
    selectedLeagues: ['eng.1', 'esp.1', 'uefa.champions'],
    selectedMarkets: ['1X2', 'DoubleChance', 'OverUnder25', 'BTTS'],
    top5Count: 5,
    weights: DEFAULT_MODEL_WEIGHTS,
    createdAt: '2026-10-19T00:00:00Z',
    updatedAt: '2026-10-19T00:00:00Z',
  },
  {
    id: 'profile_goals',
    name: 'Especialista en Goles & BTTS',
    isDefault: false,
    filterObjective: 'VALUE',
    minProbability: 50,
    minEdge: 3.0,
    minConfidence: 60,
    minOdds: 1.35,
    maxOdds: 3.8,
    selectedLeagues: ['eng.1', 'esp.1', 'ger.1', 'uefa.champions'],
    selectedMarkets: ['OverUnder15', 'OverUnder25', 'OverUnder35', 'BTTS', 'CleanSheet', 'Combo'],
    top5Count: 5,
    weights: DEFAULT_MODEL_WEIGHTS,
    createdAt: '2026-10-19T00:00:00Z',
    updatedAt: '2026-10-19T00:00:00Z',
  },
];

export function App() {
  // Navigation: 5 streamlined tabs
  const [activeTab, setActiveTab] = useState<MainTabId>('top5');
  const [selectedLeague, setSelectedLeague] = useState<LeagueId | 'all'>('all');

  // Theme & State
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_theme');
      return saved !== null ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kvantbet_theme', next ? 'dark' : 'light');
      } catch (e) {}
      if (next) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return next;
    });
  };

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isAutoSaving, setIsAutoSaving] = useState<boolean>(false);
  const [errorNotice, setErrorNotice] = useState<string>('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [telegramHistory, setTelegramHistory] = useState<any[]>([]);

  // Connected email for cloud sync
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(() => {
    return getConnectedEmail();
  });
  const [isFirebaseSyncOpen, setIsFirebaseSyncOpen] = useState<boolean>(false);
  const [isMonteCarloOpen, setIsMonteCarloOpen] = useState<boolean>(false);
  const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState<boolean>(false);
  const [notificationConfig, setNotificationConfig] = useState<NotificationScheduleConfig>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_notification_config');
      if (saved) {
        return { ...getDefaultNotificationConfig(), ...JSON.parse(saved) };
      }
    } catch {}
    return getDefaultNotificationConfig();
  });

  // Bankroll (default COP)
  const [bankroll, setBankroll] = useState<BankrollSettings>(() => {
    try {
      const savedCurrency = localStorage.getItem('kvantbet_currency');
      const saved = localStorage.getItem('kvantbet_bankroll');
      if (saved) {
        const parsed = JSON.parse(saved);
        const normCurr = savedCurrency
          ? normalizeCurrencyCode(savedCurrency)
          : parsed.currency === '€'
          ? 'COP'
          : normalizeCurrencyCode(parsed.currency);
        const normTotal =
          normCurr === 'COP' && parsed.totalBankroll <= 10000
            ? 1500000
            : parsed.totalBankroll || DEFAULT_BANKROLL.totalBankroll;
        return {
          ...DEFAULT_BANKROLL,
          ...parsed,
          currency: normCurr,
          totalBankroll: normTotal,
        };
      }
      return DEFAULT_BANKROLL;
    } catch {
      return DEFAULT_BANKROLL;
    }
  });

  const handleApplyDynamicKelly = (newMultiplier: number) => {
    setBankroll((prev) => {
      const updated = { ...prev, kellyFractionMultiplier: newMultiplier };
      try {
        localStorage.setItem('kvantbet_bankroll', JSON.stringify(updated));
      } catch (e) {}
      if (currentUserEmail) {
        saveUserDataToFirestore(currentUserEmail, updated).catch(console.error);
      }
      return updated;
    });
  };

  // Model Weights: auto-adjusted by finished matches
  const [weights, setWeights] = useState<ModelWeights>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_weights');
      return saved ? JSON.parse(saved) : DEFAULT_MODEL_WEIGHTS;
    } catch {
      return DEFAULT_MODEL_WEIGHTS;
    }
  });

  // Search Profiles
  const [profiles, setProfiles] = useState<SearchProfile[]>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_profiles');
      return saved ? JSON.parse(saved) : DEFAULT_PROFILES;
    } catch {
      return DEFAULT_PROFILES;
    }
  });

  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    try {
      return localStorage.getItem('kvantbet_active_profile_id') || 'profile_default';
    } catch {
      return 'profile_default';
    }
  });

  const activeProfile = useMemo(() => {
    return profiles.find((p) => p.id === activeProfileId) || profiles[0] || DEFAULT_PROFILES[0];
  }, [profiles, activeProfileId]);

  // Track dismissed match IDs and last reset timestamp so "Restablecer Historial" persists across reloads
  const [dismissedMatchIds, setDismissedMatchIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_dismissed_match_ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [historyResetAt, setHistoryResetAt] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_history_reset_at');
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });

  const isRecordDismissedByReset = (
    matchId: string | undefined,
    matchName: string | undefined,
    dateStr: string | undefined,
    dismissedList: string[],
    resetTimestamp: number
  ): boolean => {
    if (matchId && dismissedList.includes(matchId)) return true;
    if (matchName && dismissedList.includes(matchName)) return true;
    if (resetTimestamp > 0 && dateStr) {
      const t = new Date(dateStr).getTime();
      if (!isNaN(t) && t <= resetTimestamp) return true;
    }
    return false;
  };

  // Evaluated matches memory (reconciled & filtered on load to guarantee status, currency scale & global filter compliance)
  const [evaluatedMatches, setEvaluatedMatches] = useState<EvaluatedMatch[]>(() => {
    try {
      const savedCurr = normalizeCurrencyCode(localStorage.getItem('kvantbet_currency') || 'COP');
      const savedProfilesRaw = localStorage.getItem('kvantbet_profiles');
      const savedProfiles: SearchProfile[] = savedProfilesRaw ? JSON.parse(savedProfilesRaw) : DEFAULT_PROFILES;
      const savedActiveId = localStorage.getItem('kvantbet_active_profile_id') || 'profile_default';
      const initialProfile =
        savedProfiles.find((p) => p.id === savedActiveId) || savedProfiles[0] || DEFAULT_PROFILES[0];

      const savedDismissedRaw = localStorage.getItem('kvantbet_dismissed_match_ids');
      const initialDismissed: string[] = savedDismissedRaw ? JSON.parse(savedDismissedRaw) : [];
      const initialResetAt = Number(localStorage.getItem('kvantbet_history_reset_at') || 0);

      const saved = localStorage.getItem('kvantbet_evaluated_matches');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return deduplicateEvaluatedMatches(
        parsed
          .filter(
            (rec: EvaluatedMatch) =>
              !isRecordDismissedByReset(rec.matchId, rec.matchName, rec.date, initialDismissed, initialResetAt)
          )
          .map((rec: EvaluatedMatch) => reconcileEvaluatedMatch(rec, undefined, savedCurr, initialProfile))
          // .filter((rec: EvaluatedMatch) => doesEvaluatedRecordPassGlobalFilters(rec, undefined, initialProfile))
      );
    } catch {
      return [];
    }
  });

  // Version records
  const [versions, setVersions] = useState<ModelVersionRecord[]>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_model_versions');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Audit log
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_audit_logs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Watchlist
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => {
    try {
      const saved = localStorage.getItem('kvantbet_watchlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Odds API Key
  const [oddsApiKey, setOddsApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('kvantbet_odds_api_key') || '';
    } catch {
      return '';
    }
  });

  // Raw matches from API
  const [rawMatches, setRawMatches] = useState<Match[]>([]);

  // Load initial data from Upstash if an email was already connected
  useEffect(() => {
    const email = getConnectedEmail();
    if (email) {
      setCurrentUserEmail(email);
      loadUserDataFromFirestore(email)
        .then((cloudData) => {
          if (cloudData) {
            if (cloudData.bankroll) setBankroll(cloudData.bankroll);
            if (cloudData.weights) setWeights(cloudData.weights);
            if (cloudData.profiles && cloudData.profiles.length > 0) {
              setProfiles(cloudData.profiles);
            }
            if (cloudData.records && cloudData.records.length > 0) {
              const savedDismissedRaw = localStorage.getItem('kvantbet_dismissed_match_ids');
              const currentDismissed: string[] = savedDismissedRaw ? JSON.parse(savedDismissedRaw) : [];
              const currentResetAt = Number(localStorage.getItem('kvantbet_history_reset_at') || 0);
              const cloudProfile =
                (cloudData.profiles || profiles).find((p) => p.id === activeProfileId) ||
                (cloudData.profiles || profiles)[0] ||
                activeProfile;
              setEvaluatedMatches(
                deduplicateEvaluatedMatches(
                  cloudData.records
                    .filter(
                      (rec) =>
                        !isRecordDismissedByReset(
                          rec.matchId,
                          rec.matchName,
                          rec.date,
                          currentDismissed,
                          currentResetAt
                        )
                    )
                    .map((rec) =>
                      reconcileEvaluatedMatch(rec, undefined, cloudData.bankroll?.currency || 'COP', cloudProfile)
                    )
                    // .filter((rec) => doesEvaluatedRecordPassGlobalFilters(rec, undefined, cloudProfile))
                )
              );
            }
            if (cloudData.versions && cloudData.versions.length > 0) {
              setVersions(cloudData.versions);
            }
            if (cloudData.auditLog && cloudData.auditLog.length > 0) {
              setAuditLogs(cloudData.auditLog);
            }
            if (cloudData.watchlist && cloudData.watchlist.length > 0) {
              setWatchlist(cloudData.watchlist);
            }
            setLastSyncedAt(new Date().toISOString());
          }

          // Descargar el historial exclusivo de Telegram
          upstashFetch('telegram_history', email)
            .then((tgData) => {
              if (tgData && Array.isArray(tgData)) {
                setTelegramHistory(tgData);
              }
            })
            .catch(() => {});

        })
        .catch((err) => {
          console.error('Error loading Upstash data by email:', err);
        });
    }
    // Load Telegram notification schedule from Upstash
    loadNotificationConfigFromFirestore(email)
      .then((cloudNotif) => {
        if (cloudNotif) {
          setNotificationConfig(cloudNotif);
        }
      })
      .catch(() => {});
  }, []);

  // Save to local storage
  useEffect(() => {
    try {
      localStorage.setItem('kvantbet_bankroll', JSON.stringify(bankroll));
      localStorage.setItem('kvantbet_weights', JSON.stringify(weights));
      localStorage.setItem('kvantbet_profiles', JSON.stringify(profiles));
      localStorage.setItem('kvantbet_active_profile_id', activeProfileId);
      localStorage.setItem('kvantbet_evaluated_matches', JSON.stringify(evaluatedMatches));
      localStorage.setItem('kvantbet_model_versions', JSON.stringify(versions));
      localStorage.setItem('kvantbet_audit_logs', JSON.stringify(auditLogs));
      localStorage.setItem('kvantbet_watchlist', JSON.stringify(watchlist));
      localStorage.setItem('kvantbet_odds_api_key', oddsApiKey);
    } catch (e) {
      console.error('Storage error:', e);
    }
  }, [
    bankroll, weights, profiles, activeProfileId, evaluatedMatches, versions, auditLogs, watchlist, oddsApiKey,
  ]);

  // 🚨 NUEVO: Cruzar historial de Telegram con los resultados evaluados
  // 🚨 NUEVO: Cruzar historial de Telegram con los resultados evaluados
  useEffect(() => {
    if (telegramHistory.length === 0 || evaluatedMatches.length === 0) return;
    
    let changed = false;
    const updatedTgHistory = telegramHistory.map(tgRecord => {
      if (tgRecord.status !== 'pendiente') return tgRecord; 
      
      // Buscar por matchId (infalible) o por nombre exacto
      const evalRecord = evaluatedMatches.find(e => 
        (tgRecord.matchId && e.matchId === tgRecord.matchId) || 
        (e.matchName === tgRecord.matchName)
      );
      
      if (evalRecord && evalRecord.status !== 'pendiente') {
        if (tgRecord.matchName.includes('Atlas') || tgRecord.matchName.includes('Seattle')) {
          console.log('🕵️‍♂️ DEBUG TG:', tgRecord);
          console.log('🕵️‍♂️ DEBUG EVAL:', evalRecord);
          console.log('🕵️‍♂️ DEBUG MERCADOS:', evalRecord.allMarketEvaluations);        
        // 🛡️ FIX: Búsqueda flexible para evitar fallos con X2, 1X, etc.
        const marketEval = evalRecord.allMarketEvaluations?.find((m: any) => {
          if (!m) return false;
          
          // 1. Coincidencia exacta
          if (m.pick === tgRecord.pick || m.selectionName === tgRecord.selectionName) return true;
          
          // 2. Coincidencia flexible (Mayúsculas/Minúsculas y coincidencias parciales)
          const mPickStr = String(m.pick || '').toUpperCase();
          const tgPickStr = String(tgRecord.pick || '').toUpperCase();
          
          if (mPickStr === tgPickStr) return true;
          if (mPickStr.length > 1 && tgPickStr.length > 1) {
            if (mPickStr.includes(tgPickStr) || tgPickStr.includes(mPickStr)) return true;
          }
          
          // 3. Coincidencia por nombre de selección
          const mSelStr = String(m.selectionName || '').toUpperCase();
          const tgSelStr = String(tgRecord.selectionName || '').toUpperCase();
          if (mSelStr === tgSelStr || (mSelStr.length > 3 && tgSelStr.length > 3 && mSelStr.includes(tgSelStr))) {
            return true;
          }
          
          return false;
        });
        
        // Si encontramos el mercado y su estado NO es pendiente, actualizamos
        if (marketEval && marketEval.status !== 'pendiente') {
          changed = true;
          return {
            ...tgRecord,
            status: marketEval.status === 'acertado' ? 'ganado' : 'perdido',
            actualResult: marketEval.actualResultDetail,
            profitOrLoss: marketEval.profitOrLoss,
          };
        }
      }
      return tgRecord;
    });

    if (changed) {
      setTelegramHistory(updatedTgHistory);
      // Guardar la actualización en Upstash
      if (currentUserEmail) {
        upstashSet('telegram_history', updatedTgHistory, currentUserEmail);
      }
    }
  }, [evaluatedMatches, telegramHistory, currentUserEmail]);
  // Auto-sync with Upstash by connected email
  useEffect(() => {
    if (!currentUserEmail) return;
    const timeout = setTimeout(async () => {
      try {
        setIsAutoSaving(true);
        await saveUserDataToFirestore(currentUserEmail, {
          bankroll,
          records: evaluatedMatches,
          weights,
          profiles,
          versions,
          auditLog: auditLogs,
          watchlist,
        });
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        console.error('Auto-save error:', err);
      } finally {
        setIsAutoSaving(false);
      }
    }, 2000);
    return () => clearTimeout(timeout);
  }, [currentUserEmail, bankroll, weights, evaluatedMatches, profiles, versions, auditLogs, watchlist]);

  // Fetch matches from real API
  const loadMatches = async (forceRefresh: boolean = false, overrideOddsKey?: string) => {
    if (forceRefresh) setIsRefreshing(true);
    else setIsLoading(true);
    setErrorNotice('');

    const effectiveOddsKey = overrideOddsKey !== undefined ? overrideOddsKey.trim() : oddsApiKey.trim();

    try {
      const data = await fetchMatches({
        league: selectedLeague,
        forceRefresh,
        weights,
        bankroll,
        oddsApiKey: effectiveOddsKey,
        top5Count: activeProfile.top5Count,
        activeProfile,
      });

      setRawMatches(data);

      const savedDismissedRaw = localStorage.getItem('kvantbet_dismissed_match_ids');
      const currentDismissed: string[] = savedDismissedRaw ? JSON.parse(savedDismissedRaw) : dismissedMatchIds;
      const currentResetAt = Number(localStorage.getItem('kvantbet_history_reset_at') || historyResetAt || 0);

      const matchById = new Map(data.map((m) => [m.id, m]));
      const validExisting = deduplicateEvaluatedMatches(
        evaluatedMatches
          .filter(
            (rec) =>
              !isRecordDismissedByReset(rec.matchId, rec.matchName, rec.date, currentDismissed, currentResetAt)
          )
          .map((rec) => reconcileEvaluatedMatch(rec, matchById.get(rec.matchId), bankroll.currency, activeProfile))
          // .filter((rec) => doesEvaluatedRecordPassGlobalFilters(rec, matchById.get(rec.matchId), activeProfile))
      );

      const eligibleForAutoEval = data.filter(
        (m) =>
          !isRecordDismissedByReset(
            m.id,
            `${m.homeTeam.name} vs ${m.awayTeam.name}`,
            m.date,
            currentDismissed,
            currentResetAt
          )
      );

      const autoEval = evaluateFinishedMatchesAutomatically(
        eligibleForAutoEval,
        validExisting,
        weights,
        bankroll,
        activeProfile
      );

      setEvaluatedMatches(
        deduplicateEvaluatedMatches(
          autoEval.newEvaluations.length > 0
            ? [...autoEval.newEvaluations, ...validExisting]
            : validExisting
        )
      );

      if (autoEval.newEvaluations.length > 0) {
        setWeights(autoEval.updatedWeights);
        if (autoEval.newVersionRecord) {
          setVersions((prev) => [autoEval.newVersionRecord!, ...prev]);
        }
        if (autoEval.newAuditLogs.length > 0) {
          setAuditLogs((prev) => [...autoEval.newAuditLogs, ...prev]);
        }
      }
    } catch (err: any) {
      console.error(err);
      setErrorNotice(err.message || 'Error al conectar con el servidor oficial');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleSaveOddsApiKey = (newKey: string) => {
    const trimmed = (newKey || '').trim();
    setOddsApiKey(trimmed);
    loadMatches(true, trimmed);
  };

  useEffect(() => {
    loadMatches(false);
  }, [selectedLeague]);

  const matches = useMemo(() => {
    // 1. Procesar los partidos que vienen de ESPN (en vivo y próximos)
    const espnEnriched = enrichMatchesWithEngine(
      rawMatches,
      weights,
      bankroll,
      activeProfile.top5Count || 5,
      activeProfile
    );

    // 2. Convertir los partidos del historial (evaluatedMatches) al formato Match
    const historyAsMatches: Match[] = evaluatedMatches.map((rec) => {
      // Si el partido ya está en la lista de ESPN, usamos ese para no duplicar
      const existingEspnMatch = espnEnriched.find((m) => m.id === rec.matchId);
      if (existingEspnMatch) return existingEspnMatch;

      // Si no está en ESPN (porque es de hace días), lo reconstruimos desde el historial
      return {
        id: rec.matchId || rec.id,
        date: rec.date || new Date().toISOString(),
        status: 'finished',
        leagueId: 'all',
        leagueName: rec.leagueName || 'Historial',
        homeTeam: { name: rec.matchName?.split(' vs ')[0] || 'Local', logo: '' },
        awayTeam: { name: rec.matchName?.split(' vs ')[1] || 'Visitante', logo: '' },
        homeScore: rec.matchStats?.homeGoals ?? 0,
        awayScore: rec.matchStats?.awayGoals ?? 0,
        prediction: {
          allSignals: rec.allMarketEvaluations?.map(ev => ({
             pick: ev.pick,
             marketName: ev.marketLabel,
             selectionName: ev.selectionName,
             modelProb: ev.modelProb,
             bestOdds: ev.odds,
             edgePct: ev.edgePct,
          })) || []
        }
      } as unknown as Match;
    });

    // 3. Fusionar ambas listas y eliminar duplicados por ID
    const allMatchesMap = new Map<string, Match>();
    
    // Primero metemos el historial (los viejos)
    historyAsMatches.forEach(m => allMatchesMap.set(m.id, m));
    // Luego metemos los de ESPN (los de hoy y en vivo, que sobrescribirán si hay duplicados)
    espnEnriched.forEach(m => allMatchesMap.set(m.id, m));

    return Array.from(allMatchesMap.values());
  }, [rawMatches, weights, bankroll, activeProfile, evaluatedMatches]);

  // Partidos exclusivos para la pestaña Top Valor (Solo HOY)
  const todayMatches = useMemo(() => {
    return matches.filter(m => isMatchToday(m.date));
  }, [matches]);

  useEffect(() => {
    if (matches.length === 0) return;
    const matchById = new Map(matches.map((m) => [m.id, m]));
    setEvaluatedMatches((prev) => {
      const validPrev = deduplicateEvaluatedMatches(
        prev
          .filter(
            (rec) =>
              !isRecordDismissedByReset(rec.matchId, rec.matchName, rec.date, dismissedMatchIds, historyResetAt)
          )
          .map((rec) => reconcileEvaluatedMatch(rec, matchById.get(rec.matchId), bankroll.currency, activeProfile))
          // .filter((rec) => doesEvaluatedRecordPassGlobalFilters(rec, matchById.get(rec.matchId), activeProfile))
      );

      const eligibleMatches = matches.filter(
        (m) =>
          !isRecordDismissedByReset(
            m.id,
            `${m.homeTeam.name} vs ${m.awayTeam.name}`,
            m.date,
            dismissedMatchIds,
            historyResetAt
          )
      );

      const autoEval = evaluateFinishedMatchesAutomatically(
        eligibleMatches,
        validPrev,
        weights,
        bankroll,
        activeProfile
      );

      return deduplicateEvaluatedMatches(
        autoEval.newEvaluations.length > 0
          ? [...autoEval.newEvaluations, ...validPrev]
          : validPrev
      );
    });
  }, [activeProfile, matches, dismissedMatchIds, historyResetAt]);

  const allValueSignals = useMemo(() => {
    const list: ValueEdgeSignal[] = [];
    matches.forEach((m) => {
      (m.prediction.allSignals || []).forEach((sig) => {
        if (doesSignalPassGlobalFilters(sig, m, activeProfile)) list.push(sig);
      });
    });
    return list;
  }, [matches, activeProfile]);

  const handleSelectProfile = (p: SearchProfile) => {
    setActiveProfileId(p.id);
  };

  const handleSaveProfile = (updatedProfile: SearchProfile) => {
    setProfiles((prev) => {
      const exists = prev.some((p) => p.id === updatedProfile.id);
      if (exists) {
        return prev.map((p) => (p.id === updatedProfile.id ? updatedProfile : p));
      }
      return [...prev, updatedProfile];
    });
    setActiveProfileId(updatedProfile.id);
  };

  const handleDeleteProfile = (profileId: string) => {
    if (profiles.length <= 1) return;
    setProfiles((prev) => prev.filter((p) => p.id !== profileId));
    if (activeProfileId === profileId) {
      setActiveProfileId(profiles.find((p) => p.id !== profileId)?.id || 'profile_default');
    }
  };

  const handleUpdateWeights = (newWeights: ModelWeights) => {
    setWeights(newWeights);
  };

  const handleLogAudit = (entry: AuditLogEntry) => {
    setAuditLogs((prev) => [entry, ...prev.slice(0, 99)]);
  };

  const handleResetHistory = () => {
    const nowTs = Date.now();
    const idsToDismiss = new Set<string>(dismissedMatchIds);
    evaluatedMatches.forEach((rec) => {
      if (rec.matchId) idsToDismiss.add(rec.matchId);
      if (rec.matchName) idsToDismiss.add(rec.matchName);
    });
    matches.forEach((m) => {
      if (m.status === 'finished') {
        idsToDismiss.add(m.id);
        idsToDismiss.add(`${m.homeTeam.name} vs ${m.awayTeam.name}`);
      }
    });
    rawMatches.forEach((m) => {
      if (m.status === 'finished') {
        idsToDismiss.add(m.id);
        idsToDismiss.add(`${m.homeTeam.name} vs ${m.awayTeam.name}`);
      }
    });

    const updatedDismissed = Array.from(idsToDismiss);
    setDismissedMatchIds(updatedDismissed);
    setHistoryResetAt(nowTs);
    setEvaluatedMatches([]);

    try {
      localStorage.setItem('kvantbet_evaluated_matches', '[]');
      localStorage.setItem('kvantbet_dismissed_match_ids', JSON.stringify(updatedDismissed));
      localStorage.setItem('kvantbet_history_reset_at', String(nowTs));
    } catch (e) {}

    if (currentUserEmail) {
      saveUserDataToFirestore(currentUserEmail, {
        bankroll, records: [], weights, profiles, versions, auditLog: auditLogs, watchlist,
      });
    }
  };

  const liveCount = useMemo(
    () => matches.filter((m) => isMatchCurrentlyLive(m)).length,
    [matches]
  );

  const allActiveSignals = useMemo(() => {
    const list: ValueEdgeSignal[] = [];
    matches.forEach((m) => {
      (m.prediction?.allSignals || []).forEach((s) => {
        if (doesSignalPassGlobalFilters(s, m, activeProfile)) {
          list.push(s);
        }
      });
    });
    return list;
  }, [matches, activeProfile]);

  useEffect(() => {
    if (!notificationConfig.enabled || todayMatches.length === 0) return;

    const checkScheduleAndSend = async () => {
      const check = evaluateSmartQuotaSchedule(notificationConfig, 10, new Date());
      if (!check.shouldTrigger || !check.slotDedupeKey) return;

      const nextSentMap = {
        ...(notificationConfig.lastSentMap || {}),
        [check.slotDedupeKey]: new Date().toISOString(),
      };
      const updatedCfg: NotificationScheduleConfig = {
        ...notificationConfig,
        lastSentMap: nextSentMap,
        activeProfile,
        bankroll,
        weights,
        oddsApiKey,
        updatedAt: new Date().toISOString(),
      };
      setNotificationConfig(updatedCfg);

      try {
        await saveNotificationConfigToFirestore(updatedCfg, currentUserEmail);
        await sendTop2UpcomingToTelegram({
          matches: todayMatches,
          activeProfile,
          bankroll,
          config: updatedCfg,
          slotLabel: check.matchedSlot || check.localTimeInfo.timeHHMM,
        });
      } catch (err) {
        console.error('Error in scheduled Telegram notification:', err);
      }
    };

    checkScheduleAndSend();
    const timer = setInterval(checkScheduleAndSend, 30000);
    return () => clearInterval(timer);
  }, [notificationConfig, todayMatches, activeProfile, bankroll, weights, oddsApiKey, currentUserEmail]);

  return (
    <CurrencyProvider
      initialCurrency={bankroll.currency}
      onCurrencyChange={(newCurr) => {
        setBankroll((prev) => ({ ...prev, currency: newCurr }));
        setEvaluatedMatches((prev) =>
          prev.map((rec) => reconcileEvaluatedMatch(rec, undefined, newCurr))
        );
      }}
    >
      <FilterProvider
        activeProfile={activeProfile}
        profiles={profiles}
        onSelectProfile={handleSelectProfile}
        onSaveProfile={handleSaveProfile}
        onDeleteProfile={handleDeleteProfile}
      >
      <div className={`min-h-screen ${isDark ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'} flex flex-col font-sans antialiased selection:bg-emerald-500 selection:text-slate-950`}>
      {/* Offline Status Warning */}
      <OfflineIndicator />

      {/* Minimalist Top Header */}
      <MinimalistHeader
        bankroll={bankroll}
        currentUserEmail={currentUserEmail}
        onOpenFirebaseSync={() => setIsFirebaseSyncOpen(true)}
        onOpenNotifications={() => setIsNotificationsModalOpen(true)}
        notificationsEnabled={notificationConfig.enabled}
        notificationsTimesPerDay={notificationConfig.timesPerDay}
        isAutoSaving={isAutoSaving}
        onRefreshMatches={() => loadMatches(true)}
        isRefreshing={isRefreshing}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        evaluatedCount={evaluatedMatches.length}
        onOpenMonteCarlo={() => setIsMonteCarloOpen(true)}
      />

      {/* Minimalist Horizontal Tab Navigation Bar: 5 Streamlined Tabs */}
      <MinimalistTabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        evaluatedCount={evaluatedMatches.length}
        liveMatchesCount={liveCount}
      />

      {/* Main Tab Content View Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-4 sm:py-5">
        {errorNotice && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between">
            <span>{errorNotice}</span>
            <button
              onClick={() => loadMatches(true)}
              className="px-2.5 py-1 rounded bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 dark:hover:bg-rose-800 text-rose-900 dark:text-rose-100 font-medium cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        )}

        {activeTab === 'top5' && (
          <Top5Tab
            matches={todayMatches}
            bankroll={bankroll}
            activeProfile={activeProfile}
            isLoading={isLoading}
            onOpenMonteCarlo={() => setIsMonteCarloOpen(true)}
            onUpdateProfileObjective={(objective) => {
              handleSaveProfile({
                ...activeProfile,
                filterObjective: objective,
                updatedAt: new Date().toISOString(),
              });
            }}
          />
        )}

        {activeTab === 'matches' && (
          <MatchesTab
            matches={matches}
            selectedLeague={selectedLeague}
            onSelectLeague={setSelectedLeague}
            isLoading={isLoading}
            activeProfile={activeProfile}
            onUpdateProfileObjective={(objective) => {
              handleSaveProfile({
                ...activeProfile,
                filterObjective: objective,
                updatedAt: new Date().toISOString(),
              });
            }}
          />
        )}

        {activeTab === 'learning' && (
          <ModelLearningTab
            weights={weights}
            versions={versions}
            evaluatedMatches={evaluatedMatches}
            onResetHistory={handleResetHistory}
            telegramHistory={telegramHistory} 
          />
        )}

        {activeTab === 'markets' && (
          <MarketsPerformanceTab
            evaluatedMatches={evaluatedMatches}
            matches={matches}
          />
        )}

        {activeTab === 'filters' && (
          <VariablesAndFiltersTab
            activeProfile={activeProfile}
            profiles={profiles}
            onSelectProfile={handleSelectProfile}
            onSaveProfile={handleSaveProfile}
            onDeleteProfile={handleDeleteProfile}
            onUpdateWeights={handleUpdateWeights}
            onLogAudit={handleLogAudit}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            bankroll={bankroll}
            onSaveBankroll={setBankroll}
            oddsApiKey={oddsApiKey}
            onSaveOddsApiKey={handleSaveOddsApiKey}
            currentUserEmail={currentUserEmail || undefined}
            onOpenFirebaseModal={() => setIsFirebaseSyncOpen(true)}
            liveOddsMatchesCount={
              matches.filter((m) => m.odds?.some((o: any) => o.isLiveOddsApi)).length
            }
          />
        )}
      </main>

      {/* Cloud Sync Modal by Email */}
      <FirebaseSyncModal
        isOpen={isFirebaseSyncOpen}
        onClose={() => setIsFirebaseSyncOpen(false)}
        currentUserEmail={currentUserEmail}
        onEmailConnected={(email, cloudData) => {
          localStorage.setItem('user_email', email);
          setCurrentUserEmail(email);
          if (cloudData) {
            if (cloudData.bankroll) setBankroll(cloudData.bankroll);
            if (cloudData.weights) setWeights(cloudData.weights);
            if (cloudData.records) {
              setEvaluatedMatches(
                cloudData.records.map((rec) =>
                  reconcileEvaluatedMatch(rec, undefined, cloudData.bankroll?.currency || bankroll.currency)
                )
              );
            }
            if (cloudData.profiles) setProfiles(cloudData.profiles);
            if (cloudData.versions) setVersions(cloudData.versions);
            if (cloudData.auditLog) setAuditLogs(cloudData.auditLog);
            if (cloudData.watchlist) setWatchlist(cloudData.watchlist);
            if (cloudData.notificationConfig) setNotificationConfig(cloudData.notificationConfig);
          }
        }}
        onEmailDisconnected={() => {
          localStorage.removeItem('user_email');
          setCurrentUserEmail(null);
        }}
        bankroll={bankroll}
        records={evaluatedMatches}
        weights={weights}
        lastSyncedAt={lastSyncedAt}
        isAutoSaving={isAutoSaving}
      />

      {/* Telegram & Cloud Schedule Notifications Modal */}
      <NotificationsModal
        isOpen={isNotificationsModalOpen}
        onClose={() => setIsNotificationsModalOpen(false)}
        config={notificationConfig}
        onSaveConfig={(newCfg) => setNotificationConfig(newCfg)}
        matches={todayMatches}
        activeProfile={activeProfile}
        bankroll={bankroll}
        weights={weights}
        oddsApiKey={oddsApiKey}
        currentUserEmail={currentUserEmail}
      />

      {/* Monte Carlo Simulation Modal (Idea 3: Stress test & Dynamic Kelly) */}
      <MonteCarloModal
        isOpen={isMonteCarloOpen}
        onClose={() => setIsMonteCarloOpen(false)}
        signals={allActiveSignals}
        bankroll={bankroll}
        onApplyDynamicKelly={handleApplyDynamicKelly}
      />
      </div>
      </FilterProvider>
    </CurrencyProvider>
  );
}
export default App;
