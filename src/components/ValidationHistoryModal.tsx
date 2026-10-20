/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  Award,
  CheckCircle,
  Cloud,
  Download,
  Flame,
  PieChart,
  RefreshCw,
  Sliders,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { BankrollSettings, ModelWeights, ValidationRecord } from '../types/football';
import {
  exportBackupJSON,
  getStoredSyncKey,
  importBackupJSON,
  setStoredSyncKey,
  uploadToCloud,
  downloadFromCloud,
} from '../services/cloudSync';

interface ValidationHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: ValidationRecord[];
  onAutoValidate: () => void;
  isValidating: boolean;
  bankroll: BankrollSettings;
  weights: ModelWeights;
  onUpdateWeights: (weights: ModelWeights) => void;
  onUpdateRecords: (records: ValidationRecord[]) => void;
  onUpdateBankroll: (bankroll: BankrollSettings) => void;
}

export const ValidationHistoryModal: React.FC<ValidationHistoryModalProps> = ({
  isOpen,
  onClose,
  records,
  onAutoValidate,
  isValidating,
  bankroll,
  weights,
  onUpdateWeights,
  onUpdateRecords,
  onUpdateBankroll,
}) => {
  const [activeTab, setActiveTab] = useState<'history' | 'cloud'>('history');
  const [syncKey, setSyncKey] = useState<string>(getStoredSyncKey());
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const settled = records.filter((r) => r.status === 'acertado' || r.status === 'fallido' || r.status === 'anulado');
  const won = records.filter((r) => r.status === 'acertado');
  const lost = records.filter((r) => r.status === 'fallido');
  const pushed = records.filter((r) => r.status === 'anulado');

  const totalStaked = settled.reduce((acc, curr) => acc + (curr.status !== 'anulado' ? curr.stake : 0), 0);
  const netProfit = settled.reduce((acc, curr) => acc + (curr.profitOrLoss || 0), 0);

  const winRate = settled.length - pushed.length > 0
    ? (won.length / (settled.length - pushed.length)) * 100
    : 0;

  const yieldPct = totalStaked > 0 ? (netProfit / totalStaked) * 100 : 0;
  const roiPct = totalStaked > 0 ? ((netProfit + totalStaked) / totalStaked - 1) * 100 : 0;

  const handleUploadCloud = async () => {
    setIsSyncing(true);
    setSyncStatus('Sincronizando con la nube...');
    const res = await uploadToCloud(syncKey, bankroll, records, weights);
    setIsSyncing(false);
    if (res.success) {
      setSyncStatus(`¡Sincronizado con éxito! Guardado en la nube (${new Date().toLocaleTimeString()}).`);
    } else {
      setSyncStatus(`Error: ${res.error}`);
    }
  };

  const handleDownloadCloud = async () => {
    setIsSyncing(true);
    setSyncStatus('Recuperando datos de la nube...');
    const profile = await downloadFromCloud(syncKey);
    setIsSyncing(false);
    if (profile) {
      if (profile.bankroll) onUpdateBankroll(profile.bankroll);
      if (profile.records) onUpdateRecords(profile.records);
      if (profile.weights) onUpdateWeights(profile.weights);
      setSyncStatus(`¡Datos restaurados con éxito! (${profile.records?.length || 0} apuestas).`);
    } else {
      setSyncStatus('No se encontraron datos para esta clave.');
    }
  };

  const handleExportJSON = () => {
    exportBackupJSON({
      syncKey,
      lastSyncedAt: new Date().toISOString(),
      bankroll,
      records,
      weights,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await importBackupJSON(file);
      if (data.bankroll) onUpdateBankroll(data.bankroll);
      if (data.records) onUpdateRecords(data.records);
      if (data.weights) onUpdateWeights(data.weights);
      setSyncStatus(`Copia de seguridad importada con éxito.`);
    } catch (err: any) {
      setSyncStatus(`Error al importar: ${err.message}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4 animate-in fade-in">
      <div className="w-full max-w-3xl rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Historial de Apuestas & Calibración
              </h2>
              <p className="text-xs text-slate-400">
                Auditoría cuantitativa, rendimiento real y sincronización en la nube
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-slate-800 px-5 pt-2 gap-4 bg-slate-950/40 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('history')}
            className={`pb-2.5 flex items-center gap-1.5 transition border-b-2 cursor-pointer ${
              activeTab === 'history'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <PieChart className="w-4 h-4" />
            <span>Rendimiento & Historial ({settled.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('cloud')}
            className={`pb-2.5 flex items-center gap-1.5 transition border-b-2 cursor-pointer ${
              activeTab === 'cloud'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Cloud className="w-4 h-4" />
            <span>Cloud Sync & Copias de Seguridad</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'history' ? (
            <>
              {/* Performance Metrics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {/* Total Net Profit */}
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                    <span>Beneficio Neto</span>
                    {netProfit >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-400" />
                    )}
                  </div>
                  <div
                    className={`mt-2 font-mono font-black text-xl ${
                      netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {netProfit >= 0 ? '+' : ''}
                    {netProfit.toFixed(1)} {bankroll.currency}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">Total acumulado</div>
                </div>

                {/* Yield % */}
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                    <span>Yield (Rentabilidad)</span>
                    <Flame className="w-4 h-4 text-amber-400" />
                  </div>
                  <div
                    className={`mt-2 font-mono font-black text-xl ${
                      yieldPct >= 0 ? 'text-amber-400' : 'text-rose-400'
                    }`}
                  >
                    {yieldPct >= 0 ? '+' : ''}
                    {yieldPct.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">Sobre total apostado</div>
                </div>

                {/* Win Rate */}
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                    <span>Aciertos (Win Rate)</span>
                    <CheckCircle className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="mt-2 font-mono font-black text-xl text-cyan-300">
                    {winRate.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    {won.length}V - {lost.length}D - {pushed.length}N
                  </div>
                </div>

                {/* Model Calibration Iterations */}
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                    <span>Calibraciones Modelo</span>
                    <Sliders className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="mt-2 font-mono font-black text-xl text-emerald-400">
                    {weights.calibrationIterations || 42}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">Pasos de gradiente</div>
                </div>
              </div>

              {/* Action: Auto Validate with ESPN */}
              <div className="p-3.5 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 flex items-center justify-between flex-wrap gap-2">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                    Auto-Validación Inteligente ESPN
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Cruza automáticamente los pronósticos con los resultados oficiales de la jornada.
                  </div>
                </div>

                <button
                  onClick={onAutoValidate}
                  disabled={isValidating}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin' : ''}`} />
                  <span>{isValidating ? 'Validando...' : 'Auto-Validar Resultados'}</span>
                </button>
              </div>

              {/* Settled Bets Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Registro de Apuestas Resueltas ({settled.length})
                </h4>

                {settled.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 border border-slate-800 rounded-2xl bg-slate-950/40 text-xs italic">
                    Aún no hay apuestas resueltas. Añade apuestas desde los partidos y valídalas manualmente o con ESPN al finalizar los encuentros.
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-800 overflow-hidden bg-slate-950/50">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="py-2 px-3">Partido</th>
                          <th className="py-2 px-3">Selección</th>
                          <th className="py-2 px-3">Cuota</th>
                          <th className="py-2 px-3">Stake</th>
                          <th className="py-2 px-3 text-center">Resultado</th>
                          <th className="py-2 px-3 text-right">Beneficio</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {settled.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-800/40">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-200">{r.matchName}</div>
                              <div className="text-[10px] text-slate-400">
                                {r.leagueName} • Score: {r.finalScore || 'FT'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-white">{r.selectionName}</span>
                              <div className="text-[10px] text-slate-400 font-mono">
                                Edge: +{r.edgePct?.toFixed(1)}%
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-300">
                              {r.odds.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-300">
                              {r.stake.toFixed(1)} {bankroll.currency}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {r.status === 'acertado' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                                  <CheckCircle className="w-3 h-3" /> ACERTADO
                                </span>
                              )}
                              {r.status === 'fallido' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40">
                                  <XCircle className="w-3 h-3" /> FALLIDO
                                </span>
                              )}
                              {r.status === 'anulado' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700/40 text-slate-300">
                                  ANULADO
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">
                              <span
                                className={
                                  (r.profitOrLoss || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }
                              >
                                {(r.profitOrLoss || 0) >= 0 ? '+' : ''}
                                {(r.profitOrLoss || 0).toFixed(1)} {bankroll.currency}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Cloud Sync & Backup Tab */
            <div className="space-y-5 text-xs">
              <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Cloud className="w-5 h-5 text-sky-400" />
                  <h4 className="text-sm font-bold text-white">Sincronización en la Nube Gratuita</h4>
                </div>
                <p className="text-slate-400 text-xs">
                  Guarda y restaura tu historial de apuestas, configuración de banca y pesos calibrados en cualquier dispositivo usando tu clave única.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-slate-400 font-semibold">Clave de Usuario (Sync Key)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={syncKey}
                      onChange={(e) => {
                        setSyncKey(e.target.value.toUpperCase());
                        setStoredSyncKey(e.target.value);
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono text-emerald-400 font-bold focus:border-emerald-500 outline-none"
                    />
                    <button
                      onClick={() => {
                        const newKey = 'KVANT-' + Math.random().toString(36).substring(2, 9).toUpperCase();
                        setSyncKey(newKey);
                        setStoredSyncKey(newKey);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
                    >
                      Generar Nueva
                    </button>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={handleUploadCloud}
                    disabled={isSyncing}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Subir a la Nube</span>
                  </button>
                  <button
                    onClick={handleDownloadCloud}
                    disabled={isSyncing}
                    className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-sky-600/20 active:scale-95"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar de la Nube</span>
                  </button>
                </div>

                {syncStatus && (
                  <div className="mt-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-emerald-400 text-center font-medium">
                    {syncStatus}
                  </div>
                )}
              </div>

              {/* JSON Backup Export & Import */}
              <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-amber-400" />
                  <h4 className="text-sm font-bold text-white">Copia de Seguridad en Archivo JSON</h4>
                </div>
                <p className="text-slate-400 text-xs">
                  Exporta un archivo descargable con todas tus apuestas, banca y calibraciones para guardarlo localmente o importarlo sin conexión.
                </p>

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={handleExportJSON}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>Exportar JSON</span>
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-cyan-400" />
                    <span>Importar JSON</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
