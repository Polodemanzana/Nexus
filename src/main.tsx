import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { PreferencesProvider } from './features/preferences/PreferencesContext';
import { TooltipProvider } from './components/ui/tooltip';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/**
 * If a screen throws, React would unmount everything and leave an empty window.
 * This shows the error instead, so a failure can be read and reported.
 */
class AppBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error('[NEXUS] error de la interfaz', error);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-6">
        <div className="w-full max-w-lg space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="eyebrow">NEXUS · arranque</p>
          <h1 className="text-sm font-semibold text-[var(--foreground)]">La interfaz ha fallado</h1>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            NEXUS abrió su ventana, pero una pantalla lanzó un error. Tus datos siguen en{' '}
            <code className="font-mono">%APPDATA%\NEXUS</code>.
          </p>
          <p className="max-h-32 overflow-auto rounded-md bg-[var(--surface-2)] px-2.5 py-2 font-mono text-[11px] text-[var(--danger)]">
            {this.state.error.message || String(this.state.error)}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--foreground)]"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }
}

const container = document.getElementById('root');
if (!container) throw new Error('Falta el elemento raíz.');

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <AppBoundary>
      <QueryClientProvider client={queryClient}>
        <PreferencesProvider>
          <TooltipProvider>
            <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <App />
            </HashRouter>
          </TooltipProvider>
        </PreferencesProvider>
      </QueryClientProvider>
    </AppBoundary>
  </React.StrictMode>,
);
