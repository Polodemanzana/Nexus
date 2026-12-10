import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Brain,
  CheckCircle2,
  Compass,
  Eye,
  Filter,
  FolderKanban,
  Lightbulb,
  Link2,
  Loader2,
  NotebookPen,
  Play,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, ErrorState } from '@/components/common';
import { relativeTime } from '@/lib/utils';
import {
  useMemoryFragments,
  useMemoryFragmentStats,
  useExploreMemoryFragments,
  useSetMemoryFragmentStatus,
} from '@/hooks/useMemoryFragments';
import type { MemoryFragment, MemoryFragmentCategory, MemoryFragmentStatus } from '@/types';

const CATEGORY_LABELS: Record<MemoryFragmentCategory, string> = {
  echo: 'Eco de memoria',
  discovery: 'Descubrimiento',
  connection: 'Conexión',
  incomplete: 'Memoria incompleta',
  project: 'Memoria de proyecto',
  milestone: 'Hito',
};

const CATEGORY_ICON: Record<MemoryFragmentCategory, React.ComponentType<{ className?: string }>> = {
  echo: Brain,
  discovery: Lightbulb,
  connection: Link2,
  incomplete: NotebookPen,
  project: FolderKanban,
  milestone: Sparkles,
};

const STATUS_LABELS: Record<MemoryFragmentStatus, string> = {
  new: 'Nuevo',
  reviewed: 'Revisado',
  saved: 'Guardado',
  dismissed: 'Descartado',
};

export function MemoryFragmentsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = React.useState<string>('all');
  const [categoryFilter, setCategoryFilter] = React.useState<string>('all');
  const [selected, setSelected] = React.useState<MemoryFragment | null>(null);
  const [exploring, setExploring] = React.useState(false);
  const [progress, setProgress] = React.useState<{ label: string; done: boolean }[]>([]);

  const fragmentsQuery = useMemoryFragments(statusFilter === 'all' ? undefined : statusFilter);
  const statsQuery = useMemoryFragmentStats();
  const explore = useExploreMemoryFragments();
  const setStatus = useSetMemoryFragmentStatus();

  const fragments = (fragmentsQuery.data ?? []).filter((f) =>
    categoryFilter === 'all' ? true : f.category === categoryFilter,
  );

  const runExplore = async () => {
    setExploring(true);
    setProgress([]);
    try {
      const result = await explore.mutateAsync();
      setProgress(result.steps.map((s) => ({ label: s.label, done: true })));
    } catch (error) {
      // surfaced by query state
    } finally {
      setExploring(false);
    }
  };

  const changeStatus = (id: string, status: MemoryFragmentStatus) => {
    setStatus.mutate({ id, status });
    if (selected?.id === id) setSelected({ ...selected, status });
  };

  if (fragmentsQuery.isError) {
    return (
      <div className="page">
        <ErrorState error={fragmentsQuery.error} onRetry={() => void fragmentsQuery.refetch()} />
      </div>
    );
  }

  const stats = statsQuery.data;

  return (
    <div className="page page-wide">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-[26px] leading-tight text-[var(--foreground)]">Memory Fragments</h1>
          <p className="page-lede mt-1 max-w-[60ch]">
            Redescubre recuerdos, conexiones y documentación pendiente a partir de tu biblioteca local.
          </p>
        </div>
        <Button onClick={runExplore} disabled={exploring}>
          {exploring ? <Loader2 className="animate-spin" /> : <Play />}
          {exploring ? 'Explorando…' : 'Iniciar exploración'}
        </Button>
      </div>

      {/* Dashboard */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Fragmentos disponibles" value={stats?.total ?? 0} icon={Brain} />
        <StatCard label="Nuevos descubrimientos" value={stats?.newCount ?? 0} icon={Lightbulb} />
        <StatCard label="Conexiones pendientes" value={stats?.byCategory?.connection ?? 0} icon={Link2} />
        <StatCard label="Memorias incompletas" value={stats?.byCategory?.incomplete ?? 0} icon={NotebookPen} />
      </div>

      {exploring || progress.length > 0 ? (
        <Card className="mb-4 p-4">
          <p className="mb-2 text-[11.5px] font-medium text-[var(--foreground)]">Exploración en curso</p>
          <div className="space-y-1.5">
            {(progress.length ? progress : [{ label: 'Preparando…', done: false }]).map((step, index) => (
              <div key={index} className="flex items-center gap-2 text-[11px] text-[var(--foreground-muted)]">
                {step.done ? (
                  <CheckCircle2 className="size-3.5 text-[var(--success)]" />
                ) : (
                  <Loader2 className="size-3.5 animate-spin text-[var(--accent)]" />
                )}
                <span>{step.label}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Filter className="size-3.5 text-[var(--foreground-subtle)]" />
        <select
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">Todos los estados</option>
          <option value="new">Nuevos</option>
          <option value="reviewed">Revisados</option>
          <option value="saved">Guardados</option>
          <option value="dismissed">Descartados</option>
        </select>
        <select
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">Todas las categorías</option>
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {fragmentsQuery.isPending ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-[120px]" />
          <Skeleton className="h-[120px]" />
          <Skeleton className="h-[120px]" />
          <Skeleton className="h-[120px]" />
        </div>
      ) : fragments.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="Aún no hay fragmentos"
          description="Pulsa «Iniciar exploración» para analizar tu biblioteca y descubrir recuerdos y conexiones."
          action={
            <Button size="sm" onClick={runExplore} disabled={exploring}>
              <Play />
              Explorar ahora
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {fragments.map((fragment) => {
            const Icon = CATEGORY_ICON[fragment.category];
            return (
              <Card
                key={fragment.id}
                className="flex flex-col gap-2 p-4 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex items-start gap-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-[13px] font-medium text-[var(--foreground)]">{fragment.title}</h3>
                      <Badge variant="default" className="px-1.5 text-[9px]">
                        {STATUS_LABELS[fragment.status]}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[10.5px] uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                      {CATEGORY_LABELS[fragment.category]}
                    </p>
                  </div>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">{fragment.description}</p>
                <p className="text-[10.5px] text-[var(--foreground-subtle)]">{fragment.reason}</p>
                {fragment.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {fragment.tags.slice(0, 6).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[9.5px] text-[var(--foreground-muted)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setSelected(fragment)}>
                    <Eye />
                    Ver detalle
                  </Button>
                  {fragment.noteIds.length > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => navigate(`/notes/${fragment.noteIds[0]}`)}
                    >
                      <NotebookPen />
                      Abrir nota
                    </Button>
                  ) : null}
                  {fragment.projectIds.length > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => navigate(`/projects/${fragment.projectIds[0]}`)}
                    >
                      <FolderKanban />
                      Abrir proyecto
                    </Button>
                  ) : null}
                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => changeStatus(fragment.id, 'reviewed')}
                      disabled={fragment.status === 'reviewed'}
                    >
                      <CheckCircle2 />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => changeStatus(fragment.id, 'saved')}
                      disabled={fragment.status === 'saved'}
                    >
                      <Sparkles />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => changeStatus(fragment.id, 'dismissed')}
                      disabled={fragment.status === 'dismissed'}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <p className="text-[9.5px] text-[var(--foreground-subtle)]">
                  Descubierto {relativeTime(fragment.discoveredAt)}
                </p>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-lg">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
              </DialogHeader>
              <div className="space-y-3 text-[12px]">
                <p className="text-[var(--foreground-muted)]">{selected.description}</p>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.09em] text-[var(--foreground-subtle)]">Motivo</p>
                  <p className="text-[var(--foreground)]">{selected.reason}</p>
                </div>
                {selected.noteIds.length > 0 ? (
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.09em] text-[var(--foreground-subtle)]">Notas relacionadas</p>
                    <ul className="mt-1 space-y-1">
                      {selected.noteIds.map((id) => (
                        <li key={id}>
                          <Link to={`/notes/${id}`} className="text-[var(--accent)] hover:underline">
                            {id}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {selected.projectIds.length > 0 ? (
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.09em] text-[var(--foreground-subtle)]">Proyectos relacionados</p>
                    <ul className="mt-1 space-y-1">
                      {selected.projectIds.map((id) => (
                        <li key={id}>
                          <Link to={`/projects/${id}`} className="text-[var(--accent)] hover:underline">
                            {id}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {selected.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {selected.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[9.5px] text-[var(--foreground-muted)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" onClick={() => changeStatus(selected.id, 'reviewed')}>
                    <CheckCircle2 />
                    Marcar revisado
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => changeStatus(selected.id, 'saved')}>
                    <Sparkles />
                    Guardar para más tarde
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => changeStatus(selected.id, 'dismissed')}>
                    <X />
                    Descartar
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card className="flex items-center gap-3 p-3.5">
      <span className="grid size-9 place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]">
        <Icon className="size-4" />
      </span>
      <div>
        <p className="text-[18px] font-medium leading-none tabular-nums text-[var(--foreground)]">{value}</p>
        <p className="mt-1 text-[9.5px] uppercase tracking-[0.09em] text-[var(--foreground-subtle)]">{label}</p>
      </div>
    </Card>
  );
}

