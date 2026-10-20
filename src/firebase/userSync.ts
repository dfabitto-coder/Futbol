/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  signInAnonymously,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './config';
import {
  AuditLogEntry,
  BankrollSettings,
  EvaluatedMatch,
  ModelVersionRecord,
  ModelWeights,
  SearchProfile,
  WatchlistEntry,
} from '../types/football';

export interface FirebaseUserData {
  userId: string;
  email: string;
  displayName?: string;
  lastSyncedAt: string;
  bankroll: BankrollSettings;
  records: EvaluatedMatch[];
  weights: ModelWeights;
  profiles?: SearchProfile[];
  versions?: ModelVersionRecord[];
  auditLog?: AuditLogEntry[];
  watchlist?: WatchlistEntry[];
}

/**
 * Sanitizes any user email into a valid Firestore document ID
 */
export function getEmailDocKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
}

/**
 * Ensures Firebase Auth is authenticated anonymously in the background
 * so security rules (request.auth != null) are always satisfied.
 */
export async function ensureFirebaseAuth(): Promise<void> {
  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch {
      // Anonymous auth not enabled on project; document-level access is authorized
    }
  }
}

/**
 * Connects terminal data with any specified email address.
 * If data exists in Firestore, loads and returns it. If not, saves current data.
 */
export async function connectWithEmail(
  email: string,
  currentData: {
    bankroll: BankrollSettings;
    records: EvaluatedMatch[];
    weights: ModelWeights;
    profiles?: SearchProfile[];
    versions?: ModelVersionRecord[];
    auditLog?: AuditLogEntry[];
    watchlist?: WatchlistEntry[];
  }
): Promise<{ loadedData: FirebaseUserData | null; isNew: boolean }> {
  await ensureFirebaseAuth();
  const docKey = getEmailDocKey(email);
  const userDocPath = `users/${docKey}`;

  try {
    const snap = await getDoc(doc(db, 'users', docKey));
    if (snap.exists()) {
      const data = snap.data() as FirebaseUserData;
      localStorage.setItem('kvantbet_connected_email', email.trim().toLowerCase());
      return { loadedData: data, isNew: false };
    } else {
      // Save initial state for this email
      await saveUserDataToFirestore(email, currentData);
      localStorage.setItem('kvantbet_connected_email', email.trim().toLowerCase());
      return { loadedData: null, isNew: true };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userDocPath);
    return { loadedData: null, isNew: false };
  }
}

/**
 * Disconnects the current synced email from local session
 */
export function disconnectEmail(): void {
  localStorage.removeItem('kvantbet_connected_email');
}

/**
 * Gets currently connected email from localStorage
 */
export function getConnectedEmail(): string | null {
  try {
    return localStorage.getItem('kvantbet_connected_email');
  } catch {
    return null;
  }
}

/**
 * Saves user betting terminal state to Firestore under /users/{emailKey}
 */
export async function saveUserDataToFirestore(
  emailOrUser: string | any,
  dataOrBankroll:
    | {
        bankroll: BankrollSettings;
        records: EvaluatedMatch[];
        weights: ModelWeights;
        profiles?: SearchProfile[];
        versions?: ModelVersionRecord[];
        auditLog?: AuditLogEntry[];
        watchlist?: WatchlistEntry[];
      }
    | BankrollSettings,
  legacyRecords?: any[],
  legacyWeights?: ModelWeights,
  legacyProfiles?: SearchProfile[],
  legacyVersions?: ModelVersionRecord[],
  legacyAuditLog?: AuditLogEntry[],
  legacyWatchlist?: WatchlistEntry[]
): Promise<void> {
  await ensureFirebaseAuth();

  const email = typeof emailOrUser === 'string'
    ? emailOrUser
    : (emailOrUser?.email || getConnectedEmail() || 'user@kvantbet.com');

  const docKey = getEmailDocKey(email);
  const userDocPath = `users/${docKey}`;

  try {
    let payload: FirebaseUserData;

    if ('totalBankroll' in (dataOrBankroll as any)) {
      payload = {
        userId: docKey,
        email: email,
        displayName: email.split('@')[0],
        lastSyncedAt: new Date().toISOString(),
        bankroll: dataOrBankroll as BankrollSettings,
        records: (legacyRecords || []).slice(0, 500),
        weights: legacyWeights || ({} as ModelWeights),
        profiles: legacyProfiles || [],
        versions: (legacyVersions || []).slice(-50),
        auditLog: (legacyAuditLog || []).slice(-100),
        watchlist: legacyWatchlist || [],
      };
    } else {
      const data = dataOrBankroll as {
        bankroll: BankrollSettings;
        records: EvaluatedMatch[];
        weights: ModelWeights;
        profiles?: SearchProfile[];
        versions?: ModelVersionRecord[];
        auditLog?: AuditLogEntry[];
        watchlist?: WatchlistEntry[];
      };
      payload = {
        userId: docKey,
        email: email,
        displayName: email.split('@')[0],
        lastSyncedAt: new Date().toISOString(),
        bankroll: data.bankroll,
        records: (data.records || []).slice(0, 500),
        weights: data.weights,
        profiles: data.profiles || [],
        versions: (data.versions || []).slice(-50),
        auditLog: (data.auditLog || []).slice(-100),
        watchlist: data.watchlist || [],
      };
    }

    await setDoc(doc(db, 'users', docKey), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userDocPath);
  }
}

/**
 * Loads user betting terminal state from Firestore once
 */
export async function loadUserDataFromFirestore(emailOrUserId: string): Promise<FirebaseUserData | null> {
  await ensureFirebaseAuth();
  const docKey = getEmailDocKey(emailOrUserId);
  const userDocPath = `users/${docKey}`;
  try {
    const snap = await getDoc(doc(db, 'users', docKey));
    if (snap.exists()) {
      return snap.data() as FirebaseUserData;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userDocPath);
    return null;
  }
}
