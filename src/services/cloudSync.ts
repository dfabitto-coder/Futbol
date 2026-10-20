/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankrollSettings, ModelWeights, UserSyncProfile, ValidationRecord } from '../types/football';

const SYNC_KEY_STORAGE = 'kvantbet_user_sync_key';

export function getStoredSyncKey(): string {
  let key = localStorage.getItem(SYNC_KEY_STORAGE);
  if (!key) {
    key = 'KVANT-' + Math.random().toString(36).substring(2, 9).toUpperCase();
    localStorage.setItem(SYNC_KEY_STORAGE, key);
  }
  return key;
}

export function setStoredSyncKey(key: string): void {
  localStorage.setItem(SYNC_KEY_STORAGE, key.trim().toUpperCase());
}

export async function uploadToCloud(
  syncKey: string,
  bankroll: BankrollSettings,
  records: ValidationRecord[],
  weights: ModelWeights
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  try {
    const payload: UserSyncProfile = {
      syncKey,
      lastSyncedAt: new Date().toISOString(),
      bankroll,
      records,
      weights,
    };

    const res = await fetch('/api/cloud-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncKey, data: payload }),
    });

    if (!res.ok) {
      throw new Error('Error al sincronizar con el servidor');
    }

    const data = await res.json();
    return { success: true, updatedAt: data.updatedAt };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error en la sincronización' };
  }
}

export async function downloadFromCloud(syncKey: string): Promise<UserSyncProfile | null> {
  try {
    const res = await fetch(`/api/cloud-sync/${encodeURIComponent(syncKey)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.data || null;
  } catch (err) {
    console.error('Error downloading from cloud:', err);
    return null;
  }
}

export function exportBackupJSON(profile: UserSyncProfile): void {
  const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kvantbet_backup_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function importBackupJSON(file: File): Promise<UserSyncProfile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string);
        if (!parsed.bankroll || !parsed.records) {
          throw new Error('Archivo de copia de seguridad no válido');
        }
        resolve(parsed);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsText(file);
  });
}
