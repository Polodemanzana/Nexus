import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Archive,
  Brain,
  CheckCircle2,
  Clock3,
  Database,
  Gauge,
  History,
  Loader2,
  Plus,
  Radar,
  ScanLine,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton, Spinner } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState, ErrorState } from '@/components/common';
import { useAnimus, useAnimusHistory, useAnimusSync } from '@/hooks/useAnimus';
import { useMemorySequences, useMemorySequenceMutations } from '@/hooks/useMemorySequences';
import { useProjects } from '@/hooks/useProjects';
import {
  MEMORY_SEQUENCE_CATEGORIES,
  MEMORY_SEQUENCE_CATEGORY_LABELS,
  MEMORY_SEQUENCE_STATUS_LABELS,
} from '@/data/repos/memorySequences';
import { cn, relativeTime } from '@/lib/utils';
import type { MemorySequence, MemorySequenceCategory } from '@/types';

function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

const CATEGORY_STYLES: Record<MemorySequenceCategory, string> = {
  project: 'border-[color-mix(in_srgb,#6ec8ff_35%,transparent)] text-[#8ed6ff]',
  learning: 'border-[color-mix(in_srgb,#b7a6ff_35%,transparent)] text-[#c9bcff]',
  discovery: 'border-[color-mix(in_srgb,#7be0c3_35%,transparent)] text-[#98efd7]',
  infrastructure: 'border-[color-mix(in_srgb,#ffc978_35%,transparent)] text-[#ffd69b]',
  personal: 'border-[color-mix(in_srgb,#ff9bc8_35%,transparent)] text-[#ffb8d8]',
};

export function AnimusPage() {
  const navigate = useNavigate();
  const animus = useAnimus();
  const history = useAnimusHistory();
  const sync = useAnimusSync();
  const projects = useProjects({ status: 'all' });
  const [category, setCategory] = React.useState<MemorySequenceCategory | 'all'>('all');
  const [status, setStatus] = React.useState<'all' | 'active' | 'completed' | 'archived'>('all');
  const sequences = useMemorySequences({ category, status });
  const mutations = useMemorySequenceMutations();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [syncOpen, setSyncOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    name: '',
    description: '',
    category: 'project' as MemorySequenceCategory,
    startedAt: new Date().toISOString().slice(0, 10),
    projectIds: [] as string[],
  });

  const projectNames = new Map((projects.data ?? []).map((project) => [project.id, project.name]));
  const snapshot = animus.data;
  const percent = snapshot?.percent ?? 0;

  const runSync = () => {
    setSyncOpen(true);
    sync.mutate();
  };

  const createSequence = async () => {
    try {
      const id = await mutations.create.mutateAsync({
        name: form.name,
        description: form.description,
        category: form.category,
        startedAt: form.startedAt ? new Date(`${form.startedAt}T00:00:00`).toISOString() : undefined,
        projectIds: form.projectIds,
      });
      setCreateOpen(false);
      toast.success('Secuencia creada. Se ha importado el historial que ya existía.');
      navigate(`/animus/sequences/${id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la secuencia.');
    }
  };

  const toggleProject = (id: string) => {
    setForm((current) => ({
      ...current,
      projectIds: current.projectIds.includes(id)
        ? current.projectIds.filter((projectId) => projectId !== id)
        : [...current.projectIds, id],
    }));
  };

  return (
    <div className="page page-wide">
      <section className="relative overflow-hidden rounded-[14px] border border-[color-mix(in_srgb,#4fc9e8_28%,var(--border))] bg-[linear-gradient(135deg,#061426_0%,#071b31_52%,#04101f_100%)] px-5 py-5 text-[#e6fbff] shadow-[0_18px_60px_-28px_rgba(0,0,0,0.8)]">
        <div className="animus-grid pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />
        <ScanLine className="pointer-events-none absolute -right-8 -top-8 size-48 text-[#5de6ff] opacity-[0.07]" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#7fe8ff]">
              <Radar className="size-3.5" />
              Animus · archivo de memoria
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-mono)] text-[27px] font-semibold leading-tight tracking-[-0.03em]">
              Memory Sequences
            </h1>
            <p className="mt-1.5 max-w-[68ch] text-[12px] leading-relaxed text-[#a9c8d8]">
              Reconstruye cómo evolucionaron tus proyectos y descubrimientos. Cada secuencia enlaza registros reales:
              notas, proyectos, conceptos, fragmentos y acontecimientos guardados en SQLite.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus />
              Nueva secuencia
            </Button>
            <Button size="sm" onClick={runSync} disabled={sync.isPending}>
              {sync.isPending ? <Loader2 className="animate-spin" /> : <Gauge />}
              {sync.isPending ? 'Sincronizando…' : 'Synchronize'}
            </Button>
          </div>
        </div>

        <div className="relative mt-5 grid gap-3 lg:grid-cols-[1.1fr_1px_1fr]">
          <div className="rounded-[10px] border border-[color-mix(in_srgb,#6fe4ff_20%,transparent)] bg-[rgba(4,16,31,0.72)] px-4 py-3.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[9.5px] uppercase tracking-[0.18em] text-[#83a9bb]">Sincronización real</p>
                <p className="mt-1 flex items-end gap-1 font-[family-name:var(--font-mono)] text-[42px] leading-none tabular-nums text-[#e8fdff]">
                  {snapshot ? percent : '—'}
                  <span className="pb-1 text-[17px] text-[#71dff5]">%</span>
                </p>
              </div>
              <div className="text-right text-[10px] leading-relaxed text-[#8fb1c2]">
                <p>{snapshot ? `${snapshot.categories.length} categorías ponderadas` : 'Leyendo la biblioteca'}</p>
                <p>{snapshot?.lastSync ? `Último análisis ${relativeTime(snapshot.lastSync.finishedAt)}` : 'Sin análisis guardado'}</p>
              </div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#0c263a]">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#2ba7d8,#6cf1ff)] shadow-[0_0_14px_rgba(94,231,255,0.7)] transition-[width] duration-700"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {(snapshot?.categories ?? []).map((item) => (
                <div key={item.id} className="flex items-center gap-2 text-[9.5px] text-[#a4c3d2]">
                  <span className="w-[78px] shrink-0 truncate">{item.label}</span>
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-[#0c263a]">
                    <span className="block h-full rounded-full bg-[#53d9f4]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                  </span>
                  <span className="w-8 text-right tabular-nums text-[#6f98a9]">{Math.round(item.progress * 100)}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="hidden bg-[color-mix(in_srgb,#6fe4ff_16%,transparent)] lg:block" />

          <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <SyncFact icon={Database} label="Acontecimientos válidos" value={snapshot?.totals.memoryEvents ?? 0} />
            <SyncFact icon={Archive} label="Secuencias" value={snapshot?.totals.sequences ?? 0} />
            <SyncFact icon={Brain} label="Fragmentos revisados" value={snapshot?.totals.memoryFragments ?? 0} />
          </div>
        </div>
      </section>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-label flex items-center gap-1.5">
            <Archive className="size-3.5 text-[var(--accent)]" />
            Memory Archive
          </h2>
          <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
            {sequences.data ? `${sequences.data.length} secuencia${sequences.data.length === 1 ? '' : 's'} disponibles` : 'Leyendo secuencias…'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
            value={category}
            onChange={(event) => setCategory(event.target.value as MemorySequenceCategory | 'all')}
            aria-label="Filtrar por categoría"
          >
            <option value="all">Todas las categorías</option>
            {MEMORY_SEQUENCE_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {MEMORY_SEQUENCE_CATEGORY_LABELS[item]}
              </option>
            ))}
          </select>
          <select
            className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
            aria-label="Filtrar por estado"
          >
            <option value="all">Todos los estados</option>
            {Object.entries(MEMORY_SEQUENCE_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {sequences.isPending ? (
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-[190px]" />
          <Skeleton className="h-[190px]" />
          <Skeleton className="h-[190px]" />
        </div>
      ) : sequences.isError ? (
        <div className="mt-3">
          <ErrorState error={sequences.error} onRetry={() => void sequences.refetch()} />
        </div>
      ) : sequences.data.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={Archive}
            title="El archivo de memoria está vacío"
            description="Crea una secuencia para reconstruir un proyecto, un aprendizaje o una etapa de tu infraestructura."
            action={
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus />
                Crear la primera secuencia
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sequences.data.map((sequence) => (
            <SequenceCard
              key={sequence.id}
              sequence={sequence}
              projects={sequence.projectIds.map((id) => projectNames.get(id) ?? id)}
              onOpen={() => navigate(`/animus/sequences/${sequence.id}`)}
            />
          ))}
        </div>
      )}

      <section className="mt-6 grid gap-3 lg:grid-cols-[1fr_0.9fr]">
        <div className="rounded-[11px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="flex items-center gap-2">
            <History className="size-3.5 text-[var(--accent)]" />
            <h2 className="text-[12px] font-semibold">Historial de sincronización</h2>
            <Link to="/animus" className="ml-auto text-[10px] text-[var(--foreground-subtle)] hover:text-[var(--foreground)]">
              Se guarda aparte del porcentaje
            </Link>
          </div>
          {history.isPending ? (
            <Skeleton className="mt-3 h-20" />
          ) : (history.data ?? []).length === 0 ? (
            <p className="mt-3 text-[11px] text-[var(--foreground-subtle)]">
              Aún no hay análisis guardados. Pulsa Synchronize para crear el primero.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {history.data!.slice(0, 6).map((run) => (
                <div key={run.id} className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                    <Clock3 className="size-3 text-[var(--foreground-subtle)]" />
                    <span className="text-[var(--foreground-muted)]">{new Date(run.finishedAt).toLocaleString('es-ES')}</span>
                    <span className="ml-auto font-[family-name:var(--font-mono)] tabular-nums text-[var(--foreground)]">
                      {run.previousPercent}% → {run.currentPercent}%
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-[var(--foreground-subtle)]">
                    {run.notesAnalyzed} notas · {run.projectsAnalyzed} proyectos · {run.newElements} nuevos ·{' '}
                    {run.modifiedElements} modificados · {run.removedElements} eliminados
                  </p>
                  {run.issues.length > 0 ? (
                    <p className="mt-1 flex items-start gap-1 text-[10px] text-[var(--warning)]">
                      <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                      {run.issues.join(' ')}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-[11px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="flex items-center gap-2">
            <Activity className="size-3.5 text-[var(--accent)]" />
            <h2 className="text-[12px] font-semibold">Qué mide el porcentaje</h2>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--foreground-muted)]">
            Es una media ponderada de lo que existe ahora: notas con contenido válido, conceptos y etiquetas,
            relaciones reales, proyectos documentados, conocimiento revisado y secuencias con sus hitos. Borrar
            contenido reduce el porcentaje; no se conserva un máximo antiguo.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Badge variant="outline">Notas vacías: 0 puntos</Badge>
            <Badge variant="outline">Demo eliminada: no cuenta</Badge>
            <Badge variant="outline">Historial: independiente</Badge>
          </div>
        </div>
      </section>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent size="lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Nueva secuencia de memoria</DialogTitle>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              Una secuencia no copia datos. Enlaza proyectos y registros reales para reconstruir su evolución.
            </p>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre">
                <Input
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Laboratorio de virtualización"
                  autoFocus
                />
              </Field>
              <Field label="Categoría">
                <Select value={form.category} onValueChange={(value) => setForm({ ...form, category: value as MemorySequenceCategory })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MEMORY_SEQUENCE_CATEGORIES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {MEMORY_SEQUENCE_CATEGORY_LABELS[item]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field label="Descripción" hint="Qué quieres reconstruir y por qué importa.">
              <Textarea
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                placeholder="Cómo monté el laboratorio, qué probé y qué aprendí."
              />
            </Field>
            <Field label="Fecha de inicio" hint="Solo se usa como inicio de la secuencia; no inventa acontecimientos.">
              <Input type="date" value={form.startedAt} onChange={(event) => setForm({ ...form, startedAt: event.target.value })} />
            </Field>
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-[var(--foreground-muted)]">Proyectos vinculados</p>
              {(projects.data ?? []).length === 0 ? (
                <p className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2 text-[11px] text-[var(--foreground-subtle)]">
                  No hay proyectos todavía. Puedes crear la secuencia y vincularlos más adelante.
                </p>
              ) : (
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-[8px] border border-[var(--border)] p-1.5">
                  {projects.data!.map((project) => (
                    <label
                      key={project.id}
                      className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-[11.5px] hover:bg-[var(--surface-2)]"
                    >
                      <input
                        type="checkbox"
                        checked={form.projectIds.includes(project.id)}
                        onChange={() => toggleProject(project.id)}
                        className="accent-[var(--accent)]"
                      />
                      <span className="truncate">{project.name}</span>
                      <span className="ml-auto text-[9.5px] uppercase text-[var(--foreground-subtle)]">{project.status}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button size="sm" disabled={!form.name.trim() || mutations.create.isPending} onClick={() => void createSequence()}>
              {mutations.create.isPending ? <Spinner /> : <Plus />}
              Crear secuencia
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={syncOpen}
        onOpenChange={(open) => {
          setSyncOpen(open);
          if (!open && !sync.isPending) sync.reset();
        }}
      >
        <DialogContent size="lg" className="animus-sync-dialog overflow-hidden border-[color-mix(in_srgb,#5de6ff_35%,transparent)] bg-[#04101f] text-[#e6fbff]" aria-describedby={undefined}>
          <div className="animus-scanlines pointer-events-none absolute inset-0 opacity-30" aria-hidden="true" />
          <DialogHeader className="relative border-[color-mix(in_srgb,#5de6ff_20%,transparent)]">
            <p className="flex items-center gap-2 text-[9.5px] uppercase tracking-[0.22em] text-[#76e7ff]">
              <Gauge className="size-3.5" />
              Animus · Synchronize
            </p>
            <DialogTitle className="mt-1 font-[family-name:var(--font-mono)] text-[17px] text-[#edfdff]">
              {sync.isPending ? 'Analizando la biblioteca' : 'Análisis completado'}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="relative space-y-3">
            {sync.isPending ? (
              <div className="py-6">
                <div className="mx-auto grid size-16 place-items-center rounded-full border border-[#5de6ff]/30 bg-[#5de6ff]/5">
                  <Loader2 className="size-7 animate-spin text-[#67e8ff]" />
                </div>
                <p className="mt-4 text-center text-[12px] text-[#b6d6e3]">
                  Escaneando notas, proyectos, conceptos, fragmentos y secuencias…
                </p>
                <p className="mt-1 text-center text-[10.5px] text-[#6f9bae]">
                  No hay porcentaje animado: el resultado aparece cuando el análisis real termina.
                </p>
              </div>
            ) : sync.isError ? (
              <div className="rounded-[8px] border border-[#ff8d8d]/30 bg-[#ff8d8d]/5 p-3 text-[11.5px] text-[#ffc4c4]">
                {sync.error instanceof Error ? sync.error.message : 'No se pudo sincronizar.'}
              </div>
            ) : sync.data ? (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3 rounded-[10px] border border-[#5de6ff]/20 bg-[#061a2c] px-4 py-3">
                  <div>
                    <p className="text-[9.5px] uppercase tracking-[0.18em] text-[#7fa9ba]">Resultado real</p>
                    <p className="mt-1 font-[family-name:var(--font-mono)] text-[34px] leading-none tabular-nums text-[#ecfeff]">
                      {sync.data.run.currentPercent}
                      <span className="text-[15px] text-[#66dff5]">%</span>
                    </p>
                  </div>
                  <div className="text-right text-[10.5px] leading-relaxed text-[#9dc0cf]">
                    <p>
                      Antes: <span className="text-[#e6fbff]">{sync.data.run.previousPercent}%</span>
                    </p>
                    <p>{new Date(sync.data.run.finishedAt).toLocaleString('es-ES')}</p>
                  </div>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {sync.data.run.phases.map((phase) => (
                    <div key={phase.key} className="flex items-center gap-2 rounded-[7px] border border-[#5de6ff]/15 bg-[#061a2c]/70 px-2.5 py-1.5 text-[10.5px] text-[#b6d6e3]">
                      <CheckCircle2 className="size-3 shrink-0 text-[#74eccf]" />
                      <span className="truncate">{phase.label}</span>
                      <span className="ml-auto tabular-nums text-[#e6fbff]">{phase.count}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[10.5px] leading-relaxed text-[#8fb1c2]">
                  {sync.data.run.notesAnalyzed} notas · {sync.data.run.projectsAnalyzed} proyectos ·{' '}
                  {sync.data.run.newElements} nuevos · {sync.data.run.modifiedElements} modificados ·{' '}
                  {sync.data.run.removedElements} eliminados
                </p>
                {sync.data.run.issues.length > 0 ? (
                  <div className="rounded-[8px] border border-[#ffc978]/25 bg-[#ffc978]/5 p-2.5 text-[10.5px] text-[#ffd69b]">
                    <p className="mb-1 flex items-center gap-1 font-medium">
                      <TriangleAlert className="size-3" />
                      Incidencias detectadas
                    </p>
                    <ul className="space-y-0.5">
                      {sync.data.run.issues.map((issue) => (
                        <li key={issue}>· {issue}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <p className="text-[10px] text-[#6f9bae]">
                  El historial se guarda en <code>animus_sync_runs</code> y no modifica el porcentaje anterior.
                </p>
              </>
            ) : null}
          </DialogBody>
          <DialogFooter className="relative border-[color-mix(in_srgb,#5de6ff_20%,transparent)] bg-[#061a2c]/50">
            <Button size="sm" variant="secondary" onClick={() => setSyncOpen(false)} disabled={sync.isPending}>
              Cerrar
            </Button>
            {!sync.isPending ? (
              <Button size="sm" onClick={() => sync.mutate()} disabled={sync.isPending}>
                <Gauge />
                Repetir análisis
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SyncFact({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-[8px] border border-[color-mix(in_srgb,#6fe4ff_16%,transparent)] bg-[rgba(4,16,31,0.55)] px-3 py-2">
      <Icon className="size-3.5 text-[#5de6ff]" />
      <p className="mt-1 font-[family-name:var(--font-mono)] text-[18px] leading-none tabular-nums text-[#e8fdff]">{value}</p>
      <p className="mt-1 text-[9px] uppercase tracking-[0.12em] text-[#7fa9ba]">{label}</p>
    </div>
  );
}

function SequenceCard({
  sequence,
  projects,
  onOpen,
}: {
  sequence: MemorySequence;
  projects: string[];
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative overflow-hidden rounded-[11px] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] hover:shadow-[var(--elevation-2)]"
    >
      <div className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,#5de6ff_14%,transparent),transparent_70%)]" />
      <div className="flex items-start gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]">
          <ScanLine className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[13px] font-medium text-[var(--foreground)]">{sequence.name}</h3>
            <Badge variant={sequence.status === 'active' ? 'accent' : 'outline'} className="ml-auto">
              {MEMORY_SEQUENCE_STATUS_LABELS[sequence.status]}
            </Badge>
          </div>
          <p className={cn('mt-0.5 text-[9.5px] uppercase tracking-[0.12em]', CATEGORY_STYLES[sequence.category])}>
            {MEMORY_SEQUENCE_CATEGORY_LABELS[sequence.category]}
          </p>
        </div>
      </div>
      <p className="mt-2 line-clamp-2 min-h-[32px] text-[11px] leading-relaxed text-[var(--foreground-muted)]">
        {sequence.description || 'Sin descripción. La reconstrucción mostrará solo los registros enlazados.'}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        {projects.slice(0, 3).map((project) => (
          <span key={project} className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[9.5px] text-[var(--foreground-muted)]">
            {project}
          </span>
        ))}
        {projects.length > 3 ? <span className="text-[9.5px] text-[var(--foreground-subtle)]">+{projects.length - 3}</span> : null}
      </div>
      <div className="mt-3 flex items-center gap-3 border-t border-[var(--border)] pt-2 text-[9.5px] text-[var(--foreground-subtle)]">
        <span>{sequence.eventCount} recuerdos</span>
        <span>{sequence.milestoneCount} hitos</span>
        <span>{sequence.fragmentCount} fragmentos</span>
        <span className="ml-auto">{shortDate(sequence.lastActivityAt)}</span>
      </div>
    </button>
  );
}
