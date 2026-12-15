import * as React from 'react';
import { Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { api } from '@/services/api';
import { useI18n } from '@/i18n';
import { AppShell } from '@/components/layout/AppShell';
import { UiProvider } from '@/features/ui/UiContext';
import { CompanionProvider } from '@/features/companion/CompanionContext';
import { EagleVisionProvider } from '@/features/eagleVision/EagleVisionContext';
import { CompanionDock } from '@/features/companion/CompanionDock';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/card';
import { DashboardPage } from '@/pages/DashboardPage';
import { NotesPage } from '@/pages/NotesPage';
import { NoteEditorPage } from '@/pages/NoteEditorPage';
import { VaultPage } from '@/pages/VaultPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { ProjectDetailPage } from '@/pages/ProjectDetailPage';
import { ProjectUniversePage } from '@/pages/ProjectUniversePage';
import { GraphPage } from '@/pages/GraphPage';
import { UniversePage } from '@/pages/UniversePage';
import { MemoryFragmentsPage } from '@/pages/MemoryFragmentsPage';
import { AnimusPage } from '@/pages/AnimusPage';
import { InfraPage } from '@/pages/InfraPage';
import { MemorySequencePage } from '@/pages/MemorySequencePage';
import { ResourcesPage } from '@/pages/ResourcesPage';
import { AiPage } from '@/pages/AiPage';
import { TemplatesPage } from '@/pages/TemplatesPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

/**
 * Boot gate: the app waits for the local service, and tells the user exactly
 * what to do if it is not running. No screen shows fabricated data.
 */
function BootGate({ children }: { children: React.ReactNode }) {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api.health(),
    retry: 6,
    retryDelay: (attempt) => Math.min(400 * 2 ** attempt, 4000),
    refetchInterval: (query) => (query.state.status === 'error' ? 5000 : false),
  });

  if (health.isPending) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-[var(--background)]">
        <div className="grid size-10 place-items-center rounded-lg bg-[var(--accent)] text-lg font-bold text-[var(--accent-foreground)]">
          N
        </div>
        <p className="text-xs text-[var(--foreground-muted)]">Iniciando NEXUS…</p>
        <Spinner className="text-[var(--accent)]" />
      </div>
    );
  }

  if (health.isError) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--background)] px-6">
        <div className="w-full max-w-md space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h1 className="text-sm font-semibold">NEXUS no puede conectar con su servicio local</h1>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            La aplicación de escritorio inicia el servicio automáticamente. Si ejecutas NEXUS desde una
            terminal, inicia la API con <code className="font-mono">npm run dev</code> o <code className="font-mono">npm start</code>.
          </p>
          <p className="rounded-md bg-[var(--surface-2)] px-2.5 py-2 font-mono text-[11px] text-[var(--danger)]">
            {health.error instanceof Error ? health.error.message : 'Conexión rechazada'}
          </p>
          <Button size="sm" onClick={() => void health.refetch()}>
            Reintentar
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  const { locale } = useI18n();
  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <BootGate>
      <UiProvider>
        <EagleVisionProvider>
        <CompanionProvider>
          <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/notes/:id" element={<NoteEditorPage />} />
            <Route path="/vault" element={<VaultPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:id" element={<ProjectDetailPage />} />
            <Route path="/projects/:id/universe" element={<ProjectUniversePage />} />
            <Route path="/animus" element={<AnimusPage />} />
            <Route path="/infra" element={<InfraPage />} />
            <Route path="/universe" element={<UniversePage />} />
            <Route path="/memory" element={<MemoryFragmentsPage />} />
            <Route path="/graph" element={<GraphPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/ai" element={<AiPage />} />
            <Route path="/templates" element={<TemplatesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route path="/animus/sequences/:id" element={<MemorySequencePage />} />
          </Routes>
          <CompanionDock />
          <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              color: 'var(--foreground)',
              fontSize: '12.5px',
              borderRadius: '9px',
            },
          }}
          />
        </CompanionProvider>
        </EagleVisionProvider>
      </UiProvider>
    </BootGate>
  );
}
