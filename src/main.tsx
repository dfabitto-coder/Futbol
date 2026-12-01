import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

window.addEventListener('vite:preloadError', () => {
  const key = 'kvantbet_chunk_reload';
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    window.location.reload();
  }
});

class RootErrorBoundary extends React.Component<
  {children: React.ReactNode},
  {hasError: boolean; message: string}
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error) {
    return {hasError: true, message: error?.message || 'Error inesperado en la aplicación'};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3 text-center">
            <h2 className="text-base font-bold text-white">No se pudo cargar la pantalla</h2>
            <p className="text-xs text-slate-400 break-words">{this.state.message}</p>
            <div className="flex gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
              >
                Recargar
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.clear();
                    if ('caches' in window) {
                      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
                    }
                  } catch {}
                  window.location.reload();
                }}
                className="px-3 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs font-semibold"
              >
                Limpiar caché y recargar
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
