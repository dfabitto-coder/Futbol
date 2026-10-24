import React, { useState } from 'react';

export function FirebaseSyncModal({
  isOpen,
  onClose,
  currentUserEmail,
  onEmailConnected,
  onEmailDisconnected,
  lastSyncedAt, // <-- Nueva prop para la hora
}: any) {
  const [email, setEmail] = useState('');

  if (!isOpen) return null;

  // Formatear la hora
  const timeString = lastSyncedAt 
    ? new Date(lastSyncedAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) 
    : 'Pendiente';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 p-6 rounded-xl max-w-md w-full shadow-xl border border-slate-200 dark:border-slate-800">
        
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <svg className="w-6 h-6 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4zm0 5c0 2.21 3.582 4 8 4s8-1.79 8-4"></path>
            </svg>
            Nube Upstash
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            ✕
          </button>
        </div>
        
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          Sincronización multi-correo sin cuotas restrictivas
        </p>

        {currentUserEmail ? (
          <div className="space-y-4">
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700 flex justify-between items-center">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{currentUserEmail}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  Sincronizado con Upstash Redis
                </p>
              </div>
              <button
                onClick={() => { onEmailDisconnected(); onClose(); }}
                className="px-3 py-1.5 text-xs font-medium text-rose-600 bg-rose-50 dark:bg-rose-950/30 dark:text-rose-400 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
              >
                Salir
              </button>
            </div>
            
            <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 px-1">
              <span>Base de datos: Upstash Redis Serverless</span>
              <span>Última sinc: {timeString}</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <input
              type="email"
              placeholder="tucorreo@ejemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-2.5 border rounded-lg bg-transparent border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
            />
            <button
              onClick={() => {
                if (email.includes('@')) {
                  onEmailConnected(email, null);
                  onClose();
                }
              }}
              className="w-full py-2.5 bg-emerald-500 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 transition-colors"
            >
              Conectar a la Nube
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
