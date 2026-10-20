/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  Globe,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { DataSourceHealth } from '../../types/football';
import { fetchDataSourceHealth } from '../../services/api';

export const DataSourcesTab: React.FC = () => {
  const [sources, setSources] = useState<DataSourceHealth[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [lastCheckTime, setLastCheckTime] = useState<string>('');

  const checkHealth = async () => {
    setIsLoading(true);
    try {
      const data = await fetchDataSourceHealth();
      setSources(data);
      setLastCheckTime(new Date().toLocaleTimeString());
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  return (
    <div className="space-y-4 text-xs text-slate-200">
      {/* Header */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Server className="w-4 h-4 text-slate-400" />
            Salud, Latencia & Calidad de Fuentes de Datos Reales
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Monitoreo en tiempo real de endpoints, cuotas de peticiones y políticas de caché con cero datos inventados.
          </p>
        </div>

        <button
          onClick={checkHealth}
          disabled={isLoading}
          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 transition text-xs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Comprobar Estado</span>
        </button>
      </div>

      {/* Grid of Sources Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {sources.map((src) => (
          <div
            key={src.id}
            className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3 flex flex-col justify-between"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-100 text-sm truncate">{src.name}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    src.status === 'OPERATIVO'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : src.status === 'DEGRADADO'
                      ? 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {src.status}
                </span>
              </div>

              <div className="text-[11px] text-slate-400 font-mono break-all bg-slate-950 p-2 rounded border border-slate-800/80">
                {src.endpoint}
              </div>

              <div className="space-y-1 text-[11px] text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-500">Proveedor:</span>
                  <span className="font-medium text-slate-200">{src.provider}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Latencia de Red:</span>
                  <span className="font-mono font-bold text-slate-200">{src.latencyMs} ms</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">TTL de Caché:</span>
                  <span className="font-mono text-slate-200">{src.cacheTTLMinutes > 0 ? `${src.cacheTTLMinutes} minutos` : 'Tiempo Real'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Límite de Peticiones:</span>
                  <span className="text-slate-200">{src.rateLimitStatus}</span>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/60 text-[10px] text-slate-500 flex items-center justify-between font-mono">
              <span>Cobertura: {src.coverage}</span>
              <span>{src.latencyMs < 200 ? 'Óptimo' : 'Normal'}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Traceability Guarantee Statement */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 space-y-2">
        <div className="flex items-center gap-2 text-slate-200 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Política de Integridad y Trazabilidad de Datos</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          KvantBet opera bajo un principio estricto de cero datos simulados (zero-mock). Si un partido no cuenta con cuotas o estadísticas oficiales en el momento de consulta, el sistema mostrará explícitamente «No disponible». La procedencia de cada registro es auditable: las probabilidades provienen del motor Dixon-Coles pre-partido, las cuotas del feed de The Odds API con benchmark sharp de Pinnacle, y los resultados oficiales de la API de ESPN Soccer.
        </p>
      </div>
    </div>
  );
};
