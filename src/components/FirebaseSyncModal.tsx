/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  LogOut,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import { connectWithEmail, disconnectEmail, saveUserDataToFirestore } from '../firebase/userSync';
import { BankrollSettings, ModelWeights } from '../types/football';

interface FirebaseSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserEmail: string | null;
  onEmailConnected: (email: string, cloudData: any) => void;
  onEmailDisconnected: () => void;
  bankroll: BankrollSettings;
  records: any[];
  weights: ModelWeights;
  lastSyncedAt?: string;
  isAutoSaving?: boolean;
}

export const FirebaseSyncModal: React.FC<FirebaseSyncModalProps> = ({
  isOpen,
  onClose,
  currentUserEmail,
  onEmailConnected,
  onEmailDisconnected,
  bankroll,
  records,
  weights,
  lastSyncedAt,
  isAutoSaving,
}) => {
  const [inputEmail, setInputEmail] = useState(currentUserEmail || '');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOpen) return null;

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputEmail.trim() || !inputEmail.includes('@')) {
      setErrorMessage('Por favor introduce un correo electrónico válido.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage('');
    setStatusMessage('Sincronizando datos con la nube...');

    try {
      const email = inputEmail.trim().toLowerCase();
      const result = await connectWithEmail(email, {
        bankroll,
        records,
        weights,
      });

      if (result.loadedData) {
        onEmailConnected(email, result.loadedData);
        setStatusMessage(`¡Datos recuperados de la nube para ${email}!`);
      } else {
        onEmailConnected(email, null);
        setStatusMessage(`¡Terminal conectado y guardado para ${email}!`);
      }

      setTimeout(() => {
        setStatusMessage('');
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error(err);
      let userMsg = 'Error al conectar con la nube.';
      try {
        const parsed = JSON.parse(err.message);
        userMsg = parsed.error || userMsg;
      } catch {
        userMsg = err.message || userMsg;
      }
      setErrorMessage(userMsg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDisconnect = () => {
    disconnectEmail();
    onEmailDisconnected();
    setInputEmail('');
    setStatusMessage('Desconectado de la sincronización en la nube.');
    setTimeout(() => setStatusMessage(''), 1500);
  };

  const handleSaveNow = async () => {
    if (!currentUserEmail) return;
    setIsProcessing(true);
    setErrorMessage('');
    try {
      await saveUserDataToFirestore(currentUserEmail, {
        bankroll,
        records,
        weights,
      });
      setStatusMessage('¡Datos guardados en Firestore correctamente!');
      setTimeout(() => setStatusMessage(''), 1800);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error al guardar.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden flex flex-col text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-emerald-500" />
            <h3 className="font-semibold text-sm">Sincronización en la Nube</h3>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 text-xs">
          {currentUserEmail ? (
            /* Connected state */
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-emerald-500" />
                    <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">
                      {currentUserEmail}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold">
                    Conectado
                  </span>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between pt-1">
                  <span>Guardado automático: {isAutoSaving ? 'Guardando...' : 'Al día'}</span>
                  {lastSyncedAt && <span>{new Date(lastSyncedAt).toLocaleTimeString()}</span>}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleSaveNow}
                  disabled={isProcessing}
                  className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
                  <span>Guardar a la Nube Ahora</span>
                </button>

                <button
                  onClick={handleDisconnect}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-semibold text-xs transition cursor-pointer"
                  title="Desconectar correo"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            /* Not connected form */
            <form onSubmit={handleConnect} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-slate-600 dark:text-slate-400 font-medium">
                  Introduce cualquier correo para sincronizar:
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    placeholder="tu-correo@ejemplo.com"
                    value={inputEmail}
                    onChange={(e) => setInputEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                  Tus datos se guardarán y sincronizarán automáticamente bajo este correo sin necesidad de contraseñas ni ventanas emergentes.
                </p>
              </div>

              <button
                type="submit"
                disabled={isProcessing}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Conectando...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Conectar y Sincronizar</span>
                  </>
                )}
              </button>
            </form>
          )}

          {statusMessage && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-center text-xs">
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-2 text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
