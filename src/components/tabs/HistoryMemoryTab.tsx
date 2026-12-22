/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle,
  Database,
  Download,
  FileText,
  Filter,
  History,
  Lock,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AuditLogEntry, EvaluatedMatch } from '../../types/football';
import { classifyMarketCategory } from '../../context/FilterContext';
import { isNonPnlSecondaryMarket } from '../../services/telegramNotifications';

interface HistoryMemoryTabProps {
  evaluatedMatches: EvaluatedMatch[];
  auditLogs: AuditLogEntry[];
  lastSyncedAt?: string;
  modelVersion: string;
  onClearMemory: () => void;
}

export const HistoryMemoryTab: React.FC<HistoryMemoryTabProps> = ({
  evaluatedMatches,
  auditLogs,
  lastSyncedAt,
  modelVersion,
  onClearMemory,
}) => {
  const [subTab, setSubTab] = useState<'matches' | 'audit'>('matches');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'acertado' | 'fallido'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showConfirmReset, setShowConfirmReset] = useState<boolean>(false);

  const preMatchMatches = evaluatedMatches.filter(
    (m) => m.predictionSource === 'pre_match_snapshot' && !m.isSimulatedOdds
  );
  const excludedReconstructedCount = evaluatedMatches.length - preMatchMatches.length;

  // Filter evaluated matches (solo predicciones guardadas antes del partido)
  const filteredMatches = preMatchMatches.filter((m) => {
    if (outcomeFilter !== 'ALL' && m.status !== outcomeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        m.matchName.toLowerCase().includes(q) ||
        m.leagueName.toLowerCase().includes(q) ||
        m.selectionName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const exportJSON = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      modelVersion,
      evaluatedMatches: preMatchMatches,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kvantbet_memoria_historial_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCSV = () => {
    const headers = 'ID,Partido,Liga,Fecha,Seleccion,Cuota,ProbModelo,EdgePct,ResultadoReal,Estado,BrierScore,Beneficio\n';
    const rows = preMatchMatches.map((m) =>
      `"${m.id}","${m.matchName}","${m.leagueName}","${m.date}","${m.selectionName}",${m.odds ?? ''},${m.modelProb},${m.edgePct ?? ''},"${m.actualScore}","${m.status}",${m.brierScore},${m.profitOrLoss ?? ''}`
    ).join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kvantbet_evaluaciones_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clvRecords = preMatchMatches.filter((m) => typeof m.clvPct === 'number' && Number.isFinite(m.clvPct));
  const avgCLV =
    clvRecords.length > 0
      ? clvRecords.reduce((acc, curr) => acc + (curr.clvPct as number), 0) / clvRecords.length
      : null;

  return (
    <div className="space-y-4 text-xs text-slate-200">
      {/* Persistence State Banner */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Memoria Persistente & Auditoría del Modelo
            </h2>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Historial protegido en base de datos Firestore y LocalStorage duradero: sobrevive a recargas, reinicios y despliegues.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportCSV}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
          <button
            onClick={exportJSON}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar JSON</span>
          </button>
          <button
            onClick={() => setShowConfirmReset(true)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition cursor-pointer"
            title="Borrar memoria e historial"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Memory Status KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Estado Base de Datos</div>
          <div className="text-base font-mono font-bold text-slate-100 mt-1 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Firestore DB</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {lastSyncedAt ? `Última: ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'En sincronía'}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Partidos Pre-Partido</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">{preMatchMatches.length}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {excludedReconstructedCount > 0
              ? `${excludedReconstructedCount} reconstruidos/simulados excluidos`
              : 'Guardados antes del inicio'}
          </div>
        </div>

        {/* CLV observado real */}
        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">CLV Medio vs Cierre</div>
          <div className="text-lg font-mono font-bold text-emerald-400 mt-1">
            {avgCLV !== null ? `${avgCLV >= 0 ? '+' : ''}${avgCLV.toFixed(1)}%` : 'N/D'}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {avgCLV !== null ? `${clvRecords.length} con cuota de cierre` : 'Sin cuotas de cierre'}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Versión Modelo</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">{modelVersion}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Aprendizaje continuo</div>
        </div>

        <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="text-slate-400 text-[11px]">Registros Auditoría</div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">{auditLogs.length}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Trazabilidad total</div>
        </div>
      </div>

      {/* Sub Tabs Selector: Evaluated Matches vs Audit Log */}
      <div className="flex border-b border-slate-800 gap-3 text-xs font-semibold">
        <button
          onClick={() => setSubTab('matches')}
          className={`pb-2 transition border-b-2 ${
            subTab === 'matches'
              ? 'border-slate-300 text-white font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-300'
          }`}
        >
          Partidos Evaluados Automáticamente ({preMatchMatches.length})
        </button>
        <button
          onClick={() => setSubTab('audit')}
          className={`pb-2 transition border-b-2 ${
            subTab === 'audit'
              ? 'border-slate-300 text-white font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-300'
          }`}
        >
          Registro de Auditoría (Ajustes Manuales vs Automáticos) ({auditLogs.length})
        </button>
      </div>

      {/* SubTab 1: Evaluated Matches List */}
      {subTab === 'matches' && (
        <div className="space-y-3">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setOutcomeFilter('ALL')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                  outcomeFilter === 'ALL'
                    ? 'bg-slate-800 border-slate-700 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                Todos ({preMatchMatches.length})
              </button>
              <button
                onClick={() => setOutcomeFilter('acertado')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                  outcomeFilter === 'acertado'
                    ? 'bg-slate-800 border-slate-700 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                Acertados ({preMatchMatches.filter((m) => m.status === 'acertado').length})
              </button>
              <button
                onClick={() => setOutcomeFilter('fallido')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                  outcomeFilter === 'fallido'
                    ? 'bg-slate-800 border-slate-700 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                Fallidos ({preMatchMatches.filter((m) => m.status === 'fallido').length})
              </button>
            </div>

            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Filtrar por partido o equipo..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 outline-none"
              />
            </div>
          </div>

          {/* Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
            {filteredMatches.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-xs italic">
                No hay partidos evaluados en el historial aún. A medida que finalicen encuentros oficiales en ESPN, se evaluarán automáticamente aquí.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Partido & Torneo</th>
                      <th className="py-2.5 px-3">Selección Predicha</th>
                      <th className="py-2.5 px-3 font-mono">Cuota</th>
                      <th className="py-2.5 px-3 font-mono text-center">Prob.</th>
                      <th className="py-2.5 px-3 font-mono text-center">Marcador</th>
                      <th className="py-2.5 px-3 text-center">Estado</th>
                      <th className="py-2.5 px-3 font-mono text-center">Brier</th>
                      <th className="py-2.5 px-3 font-mono text-right">Beneficio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {filteredMatches.map((m) => {
                      const cat = m.marketCategory || classifyMarketCategory(m.pick, m.selectionName);
                      const hasRealOdds = !m.isSimulatedOdds && typeof m.odds === 'number' && Number.isFinite(m.odds) && m.odds > 1.01;
                      const hasPnl = !isNonPnlSecondaryMarket(cat) && hasRealOdds && typeof m.profitOrLoss === 'number';
                      return (
                        <tr key={m.id} className="hover:bg-slate-800/30">
                          <td className="py-2.5 px-3 font-sans">
                            <div className="font-semibold text-slate-200">{m.matchName}</div>
                            <div className="text-[10px] text-slate-500">
                              {m.leagueName} • Mod: {m.modelVersion}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-sans">
                            <div className="font-semibold text-white">{m.selectionName}</div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {hasRealOdds && typeof m.edgePct === 'number'
                                ? `Edge: ${m.edgePct >= 0 ? '+' : ''}${m.edgePct.toFixed(1)}%`
                                : 'sin cuota'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-200">
                            {hasRealOdds ? m.odds!.toFixed(2) : <span className="text-slate-500 font-normal">sin cuota</span>}
                          </td>
                          <td className="py-2.5 px-3 text-center text-slate-300">
                            {(m.modelProb * 100).toFixed(0)}%
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-white">
                            {m.actualScore}
                          </td>
                          <td className="py-2.5 px-3 text-center font-sans">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                m.status === 'acertado'
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : m.status === 'anulado'
                                  ? 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              }`}
                            >
                              {m.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center text-slate-400">
                            {m.brierScore.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold">
                            {hasPnl ? (
                              <span className={m.profitOrLoss! >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {m.profitOrLoss! >= 0 ? '+' : ''}{m.profitOrLoss!.toFixed(1)} u.
                              </span>
                            ) : (
                              <span className="text-slate-500 font-normal">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SubTab 2: Audit Log (Manual vs Automatic) */}
      {subTab === 'audit' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
          {auditLogs.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-xs italic">
              No hay entradas de auditoría registradas aún.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Fecha y Hora</th>
                    <th className="py-2.5 px-3">Origen / Actor</th>
                    <th className="py-2.5 px-3">Acción</th>
                    <th className="py-2.5 px-3">Detalle</th>
                    <th className="py-2.5 px-3">Impacto en el Sistema</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {auditLogs.slice().reverse().map((a) => (
                    <tr key={a.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 text-slate-400">
                        {new Date(a.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="py-2.5 px-3 font-sans font-bold">
                        {a.actor === 'USUARIO' ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-sky-500/10 text-sky-300 border border-sky-500/30">
                            USUARIO
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                            AUTO-APRENDIZAJE
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-200 font-sans">
                        {a.action}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 font-sans">
                        {a.detail}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 font-sans">
                        {a.impact}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Confirmation Dialog before clearing */}
      {showConfirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>Confirmación de Reinicio de Memoria</span>
            </div>
            <p className="text-slate-300 text-xs leading-relaxed">
              ¿Estás seguro de que deseas vaciar el historial de partidos evaluados y auditoría? Esta acción se registrará formalmente en el sistema y no se puede deshacer.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowConfirmReset(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onClearMemory();
                  setShowConfirmReset(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
              >
                Confirmar y Vaciar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
