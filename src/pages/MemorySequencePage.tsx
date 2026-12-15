import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  CircleDot,
  Clock3,
  Crosshair,
  Database,
  ExternalLink,
  Eye,
  Flag,
  GitBranch,
  Layers,
  ListFilter,
  Pause,
  Plus,
  Play,
  Radar,
  ScanLine,
  SkipBack,
  SkipForward,
  Sparkles,
  Target,
  TriangleAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/common';
import { useMemorySequence, useMemorySequenceMutations } from '@/hooks/useMemorySequences';
import {
  MEMORY_SEQUENCE_CATEGORY_LABELS,
  MEMORY_SEQUENCE_STATUS_LABELS,
  memoryEventKindLabel,
} from '@/data/repos/memorySequences';
import { cn } from '@/lib/utils';
import type { MemoryEvent, MemoryEventKind, MemorySequenceDetail } from '@/types';

type FilterId = 'all' | 'notes' | 'projects' | 'relations' | 'fragments' | 'milestones' | 'elements' | 'goals';

const FILTERS: { id: FilterId; label: string; kinds: MemoryEventKind[] }[] = [
  { id: 'all', label: 'Todo', kinds: [] },
  { id: 'notes', label: 'Notas', kinds: ['note_created', 'note_updated', 'note_status', 'note_deleted'] },
  { id: 'projects', label: 'Proyectos', kinds: ['project_created', 'project_updated', 'project_status', 'project_deleted', 'project_linked'] },
  { id: 'relations', label: 'Relaciones', kinds: ['relation_created', 'concept_linked', 'element_relation'] },
  { id: 'fragments', label: 'Fragmentos', kinds: ['fragment_created', 'fragment_status'] },
  { id: 'milestones', label: 'Hitos', kinds: ['milestone', 'goal_completed'] },
  { id: 'elements', label: 'Elementos', kinds: ['element_created', 'element_updated', 'element_linked'] },
  { id: 'goals', label: 'Objetivos', kinds: ['goal_created', 'goal_completed'] },
];

const SPEEDS = [0.5, 1, 1.5, 2];

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function MemorySequencePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const detail = useMemorySequence(id);
  const sequence = detail.data;
  const mutations = useMemorySequenceMutations();

  const [filter, setFilter] = React.useState<FilterId>('all');
  const [milestoneOpen, setMilestoneOpen] = React.useState(false);
  const [milestoneTitle, setMilestoneTitle] = React.useState('');
  const [milestoneDate, setMilestoneDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [milestoneError, setMilestoneError] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [eagle, setEagle] = React.useState(false);
  const [entered, setEntered] = React.useState(false);
  const [exiting, setExiting] = React.useState(false);
  const reduced = React.useMemo(prefersReducedMotion, []);

  React.useEffect(() => {
    if (reduced) {
      setEntered(true);
      return;
    }
    const timer = window.setTimeout(() => setEntered(true), 820);
    return () => window.clearTimeout(timer);
  }, [reduced]);

  const filtered = React.useMemo(() => {
    if (!sequence) return [];
    const active = FILTERS.find((item) => item.id === filter);
    if (!active || active.id === 'all') return sequence.events;
    return sequence.events.filter((event) => active.kinds.includes(event.kind));
  }, [sequence, filter]);

  const selected = React.useMemo(
    () => filtered.find((event) => event.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId],
  );

  const currentIndex = selected ? filtered.findIndex((event) => event.id === selected.id) : -1;

  React.useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  React.useEffect(() => {
    if (!playing || filtered.length < 2) return;
    const timer = window.setInterval(() => {
      setSelectedId((current) => {
        const index = filtered.findIndex((event) => event.id === current);
        if (index < 0) return filtered[0]!.id;
        if (index >= filtered.length - 1) {
          setPlaying(false);
          return current;
        }
        return filtered[index + 1]!.id;
      });
    }, 2600 / speed);
    return () => window.clearInterval(timer);
  }, [playing, speed, filtered]);

  const go = (direction: 1 | -1) => {
    if (!filtered.length) return;
    const index = currentIndex < 0 ? 0 : currentIndex;
    const next = Math.min(filtered.length - 1, Math.max(0, index + direction));
    setSelectedId(filtered[next]!.id);
  };

  const close = () => {
    setPlaying(false);
    if (reduced) {
      navigate('/animus');
      return;
    }
    setExiting(true);
    window.setTimeout(() => navigate('/animus'), 520);
  };

  const openEntity = (event: MemoryEvent) => {
    if (event.entityType === 'note' || (event.entityType === 'concept' && event.metadata.noteId)) {
      navigate(`/notes/${event.entityType === 'note' ? event.entityId : String(event.metadata.noteId)}`);
      return;
    }
    if (event.entityType === 'project') {
      navigate(`/projects/${event.entityId}`);
      return;
    }
    if (event.entityType === 'fragment') {
      navigate('/memory');
      return;
    }
    if (event.entityType === 'element') {
      if (event.projectId) navigate(`/projects/${event.projectId}/universe`);
      return;
    }
    if (event.entityType === 'goal') {
      if (event.projectId) navigate(`/projects/${event.projectId}`);
      return;
    }
    if (event.entityType === 'sequence') return;
    navigate('/universe');
  };

  if (detail.isPending) {
    return (
      <div className="animus-reconstruction fixed inset-0 z-40 grid place-items-center bg-[#030b18]">
        <div className="text-center">
          <Radar className="mx-auto size-7 animate-pulse text-[#5de6ff]" />
          <p className="mt-3 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-[#88c8d9]">
            Cargando reconstrucción
          </p>
        </div>
      </div>
    );
  }

  if (detail.isError) {
    return (
      <div className="animus-reconstruction fixed inset-0 z-40 overflow-y-auto p-6">
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      </div>
    );
  }

  if (!sequence) {
    return (
      <div className="animus-reconstruction fixed inset-0 z-40 grid place-items-center p-6">
        <EmptyState
          icon={ScanLine}
          title="Esta secuencia no existe"
          description="Puede que se haya eliminado. Vuelve al archivo de Animus."
          action={<Button onClick={() => navigate('/animus')}>Volver a Animus</Button>}
        />
      </div>
    );
  }

  const nearestMilestone = sequence.milestones.length
    ? sequence.milestones.reduce((closest, milestone) => {
        if (!selected) return closest;
        const a = Math.abs(new Date(milestone.occurredAt).getTime() - new Date(selected.occurredAt).getTime());
        const b = Math.abs(new Date(closest.occurredAt).getTime() - new Date(selected.occurredAt).getTime());
        return a < b ? milestone : closest;
      })
    : null;

  const ordis = buildOrdis(selected, sequence);

  return (
    <div
      className={cn(
        'animus-reconstruction fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#030b18] text-[#dff8ff]',
        (entered || reduced) && 'is-entered',
        exiting && 'is-exiting',
        reduced && 'is-reduced',
      )}
    >
      <div className="animus-reconstruction-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="animus-reconstruction-scan pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(45,183,224,0.12),transparent_55%)]" aria-hidden="true" />

      <header className="relative z-10 flex shrink-0 items-center gap-3 border-b border-[#5de6ff]/15 bg-[#04101f]/80 px-4 py-2.5 backdrop-blur">
        <Button variant="ghost" size="icon-sm" onClick={close} aria-label="Salir de la reconstrucción" className="text-[#a8d7e4] hover:bg-[#5de6ff]/10 hover:text-[#e9fdff]">
          <ArrowLeft />
        </Button>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[8.5px] uppercase tracking-[0.22em] text-[#6fd9ee]">
            <ScanLine className="size-3" />
            Animus · memory reconstruction
          </p>
          <h1 className="truncate font-[family-name:var(--font-mono)] text-[16px] font-semibold tracking-[-0.02em] text-[#edfdff]">
            {sequence.sequence.name}
          </h1>
        </div>
        <Badge className="ml-auto border-[#5de6ff]/25 bg-[#5de6ff]/5 text-[#9cecff]" variant="outline">
          {MEMORY_SEQUENCE_CATEGORY_LABELS[sequence.sequence.category]}
        </Badge>
        <span className="hidden text-[10px] text-[#7fa9ba] sm:block">
          {MEMORY_SEQUENCE_STATUS_LABELS[sequence.sequence.status]} · {sequence.events.length} recuerdos
        </span>
        <Button
          size="sm"
          variant={eagle ? 'default' : 'secondary'}
          onClick={() => setEagle((value) => !value)}
          className={eagle ? 'bg-[#0f8ba8] text-[#ecfeff] hover:bg-[#12a0c0]' : 'border-[#5de6ff]/20 bg-[#062134] text-[#bcecf7] hover:bg-[#0a2c42]'}
        >
          <Eye />
          Eagle Vision
        </Button>
      </header>

      <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 gap-0 overflow-y-auto md:grid-cols-[240px_minmax(0,1fr)] md:overflow-hidden xl:grid-cols-[270px_minmax(0,1fr)_300px]">
        <aside className="border-b border-[#5de6ff]/12 bg-[#04101f]/45 p-3 md:row-span-2 md:min-h-0 md:overflow-y-auto md:border-b-0 md:border-r xl:row-span-1">
          <div className="flex items-center gap-2">
            <ListFilter className="size-3.5 text-[#5de6ff]" />
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9dc8d7]">DNA Timeline</h2>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={cn(
                  'rounded-[4px] border px-1.5 py-1 text-[9px] transition-colors',
                  filter === item.id
                    ? 'border-[#5de6ff]/50 bg-[#5de6ff]/10 text-[#c8f7ff]'
                    : 'border-[#5de6ff]/12 text-[#7fa9ba] hover:border-[#5de6ff]/30 hover:text-[#bcecf7]',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-4">
            <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-[#6f9bae]">
              <Flag className="size-3" />
              Hitos
              <button
                type="button"
                onClick={() => {
                  setMilestoneOpen((open) => !open);
                  setMilestoneError(null);
                }}
                className="ml-auto flex items-center gap-1 rounded-[3px] border border-[#5de6ff]/20 px-1.5 py-0.5 text-[8px] tracking-[0.08em] text-[#8fd8e8] transition-colors hover:border-[#5de6ff]/45 hover:text-[#d6f9ff]"
                aria-label="Añadir hito"
              >
                <Plus className="size-2.5" />
                Hito
              </button>
            </div>
            {milestoneOpen ? (
              <form
                className="mt-1.5 space-y-1.5 rounded-[6px] border border-[#5de6ff]/18 bg-[#061523]/70 p-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const title = milestoneTitle.trim();
                  if (!title) {
                    setMilestoneError('El hito necesita un título.');
                    return;
                  }
                  const date = new Date(`${milestoneDate}T12:00:00`);
                  if (Number.isNaN(date.getTime())) {
                    setMilestoneError('La fecha del hito no es válida.');
                    return;
                  }
                  setMilestoneError(null);
                  mutations.addMilestone.mutate(
                    { sequenceId: sequence.sequence.id, title, occurredAt: date.toISOString() },
                    {
                      onSuccess: () => {
                        setMilestoneTitle('');
                        setMilestoneOpen(false);
                      },
                      onError: (error) => setMilestoneError(error instanceof Error ? error.message : 'No se pudo guardar el hito.'),
                    },
                  );
                }}
              >
                <input
                  value={milestoneTitle}
                  onChange={(event) => setMilestoneTitle(event.target.value)}
                  placeholder="Título del hito"
                  className="w-full rounded-[4px] border border-[#5de6ff]/18 bg-[#04101f] px-2 py-1.5 text-[11px] text-[#dff8ff] placeholder:text-[#5d8494] focus:border-[#5de6ff]/50 focus:outline-none"
                  autoFocus
                />
                <div className="flex gap-1.5">
                  <input
                    type="date"
                    value={milestoneDate}
                    onChange={(event) => setMilestoneDate(event.target.value)}
                    className="min-w-0 flex-1 rounded-[4px] border border-[#5de6ff]/18 bg-[#04101f] px-2 py-1.5 text-[10px] text-[#b8dce7] focus:border-[#5de6ff]/50 focus:outline-none"
                    aria-label="Fecha del hito"
                  />
                  <Button type="submit" size="sm" className="h-7 px-2 text-[10px]" disabled={mutations.addMilestone.isPending}>
                    Añadir
                  </Button>
                </div>
                {milestoneError ? <p className="text-[9px] text-[#ff9c9c]">{milestoneError}</p> : null}
              </form>
            ) : null}
            {sequence.milestones.length === 0 ? (
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#6f9bae]">
                Aún no hay hitos registrados. Añade el primero cuando ocurra.
              </p>
            ) : (
              <div className="mt-1.5 space-y-1">
                {sequence.milestones.map((milestone) => (
                  <button
                    key={milestone.id}
                    type="button"
                    onClick={() => {
                      const event = sequence.events.find(
                        (item) =>
                          item.id === milestone.sourceEventId ||
                          Math.abs(new Date(item.occurredAt).getTime() - new Date(milestone.occurredAt).getTime()) < 1000,
                      );
                      if (event) setSelectedId(event.id);
                    }}
                    className="w-full rounded-[6px] border border-[#5de6ff]/12 px-2 py-1.5 text-left transition-colors hover:border-[#5de6ff]/35 hover:bg-[#5de6ff]/5"
                  >
                    <span className="block truncate text-[10px] text-[#c8eaf3]">{milestone.title}</span>
                    <span className="block text-[9px] text-[#6f9bae]">{formatDate(milestone.occurredAt)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4">
            <p className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-[#6f9bae]">
              <GitBranch className="size-3" />
              Recuerdos
            </p>
            <div className="mt-1.5 space-y-0.5">
              {filtered.map((event, index) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(event.id);
                    setPlaying(false);
                  }}
                  className={cn(
                    'group flex w-full items-start gap-2 rounded-[6px] border px-2 py-1.5 text-left transition-colors',
                    selected?.id === event.id
                      ? 'border-[#5de6ff]/40 bg-[#5de6ff]/8'
                      : 'border-transparent hover:border-[#5de6ff]/20 hover:bg-[#5de6ff]/5',
                  )}
                >
                  <span className={cn('mt-1 size-1.5 shrink-0 rounded-full', selected?.id === event.id ? 'bg-[#65e7ff] shadow-[0_0_8px_#65e7ff]' : 'bg-[#3b7182]')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[10.5px] leading-snug text-[#c8eaf3]">{event.title}</span>
                    <span className="mt-0.5 block text-[9px] text-[#6f9bae]">
                      {String(index + 1).padStart(2, '0')} · {formatDate(event.occurredAt)}
                    </span>
                  </span>
                </button>
              ))}
              {filtered.length === 0 ? <p className="px-1 py-2 text-[10px] text-[#6f9bae]">Sin recuerdos para este filtro.</p> : null}
            </div>
          </div>
        </aside>

        <main className="relative flex flex-col p-4 md:min-h-0 md:overflow-y-auto lg:p-6">
          <div className="animus-dna-rail relative mb-4 h-10 shrink-0" aria-hidden="true">
            <span className="absolute inset-x-0 top-1/2 h-px bg-[#5de6ff]/20" />
            <span
              className="absolute top-1/2 h-px bg-[linear-gradient(90deg,transparent,#5de6ff)] transition-[left] duration-300"
              style={{ left: 0, width: `${filtered.length > 1 ? (Math.max(currentIndex, 0) / (filtered.length - 1)) * 100 : 50}%` }}
            />
            {filtered.map((event, index) => {
              const left = filtered.length > 1 ? (index / (filtered.length - 1)) * 100 : 50;
              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => setSelectedId(event.id)}
                  title={event.title}
                  className={cn(
                    'absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-all',
                    selected?.id === event.id
                      ? 'scale-150 border-[#9ff4ff] bg-[#65e7ff] shadow-[0_0_12px_#65e7ff]'
                      : 'border-[#4b8ea2] bg-[#071c2b] hover:border-[#8fefff]',
                  )}
                  style={{ left: `${left}%` }}
                  aria-label={`Ir al recuerdo ${index + 1}: ${event.title}`}
                />
              );
            })}
            <span
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[8px] uppercase tracking-[0.16em] text-[#68dff5] transition-[left] duration-300"
              style={{ left: `${filtered.length > 1 ? (Math.max(currentIndex, 0) / (filtered.length - 1)) * 100 : 50}%` }}
            >
              <span className="block size-1 rounded-full bg-[#a8f6ff] shadow-[0_0_10px_#65e7ff]" />
            </span>
          </div>

          <div className="animus-reticle pointer-events-none absolute inset-x-6 inset-y-16 rounded-[16px]" aria-hidden="true" />

          {selected ? (
            <div className="relative min-h-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-[#5de6ff]/30 text-[#8fefff]">
                  {memoryEventKindLabel(selected.kind)}
                </Badge>
                <span className="text-[10px] text-[#6f9bae]">{formatDateTime(selected.occurredAt)}</span>
                <span className="ml-auto text-[9px] uppercase tracking-[0.14em] text-[#6f9bae]">
                  {selected.source === 'backfill' ? 'Reconstruido desde timestamp' : selected.source === 'live' ? 'Registro en vivo' : 'Registro manual'}
                </span>
              </div>

              <div className="mt-5 max-w-[68ch]">
                <p className="text-[9px] uppercase tracking-[0.2em] text-[#5de6ff]">
                  Recuerdo {String(Math.max(currentIndex + 1, 1)).padStart(2, '0')} / {String(filtered.length).padStart(2, '0')}
                </p>
                <h2 className="mt-1 font-[family-name:var(--font-mono)] text-[25px] font-semibold leading-tight tracking-[-0.03em] text-[#f0feff]">
                  {selected.title}
                </h2>
                <p className="mt-3 text-[13px] leading-relaxed text-[#b8dce7]">{selected.detail || 'Sin detalle adicional registrado.'}</p>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                <Badge variant="outline" className="border-[#5de6ff]/20 text-[#9dd7e5]">
                  {selected.entityType}: {selected.entityId}
                </Badge>
                {selected.projectId ? (
                  <Badge variant="outline" className="border-[#5de6ff]/20 text-[#9dd7e5]">
                    proyecto: {sequence.projects.find((project) => project.projectId === selected.projectId)?.name ?? selected.projectId}
                  </Badge>
                ) : null}
                {typeof selected.metadata.sourceId === 'string' ? (
                  <Badge variant="outline" className="border-[#5de6ff]/20 text-[#9dd7e5]">
                    origen: {selected.metadata.sourceId}
                  </Badge>
                ) : null}
                {typeof selected.metadata.targetId === 'string' ? (
                  <Badge variant="outline" className="border-[#5de6ff]/20 text-[#9dd7e5]">
                    destino: {selected.metadata.targetId}
                  </Badge>
                ) : null}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => openEntity(selected)} className="border-[#5de6ff]/20 bg-[#062134] text-[#d8f9ff] hover:bg-[#0a2c42]">
                  <ExternalLink />
                  Abrir el registro original
                </Button>
                {selected.source === 'backfill' ? (
                  <span className="text-[10px] leading-snug text-[#7fa9ba]">
                    Este recuerdo procede de una fecha guardada en la base de datos. No es una grabación completa del pasado.
                  </span>
                ) : null}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 rounded-[10px] border border-[#5de6ff]/15 bg-[#041525]/70 px-3 py-2">
                <Button variant="ghost" size="icon-sm" onClick={() => go(-1)} disabled={currentIndex <= 0} className="text-[#bcecf7] hover:bg-[#5de6ff]/10">
                  <SkipBack />
                </Button>
                <Button size="icon-sm" onClick={() => setPlaying((value) => !value)} disabled={filtered.length < 2} className="bg-[#0e8ba8] text-[#ecfeff] hover:bg-[#12a3c4]">
                  {playing ? <Pause /> : <Play />}
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => go(1)} disabled={currentIndex < 0 || currentIndex >= filtered.length - 1} className="text-[#bcecf7] hover:bg-[#5de6ff]/10">
                  <SkipForward />
                </Button>
                <span className="ml-1 text-[9px] uppercase tracking-[0.14em] text-[#6f9bae]">Velocidad</span>
                <div className="flex gap-1">
                  {SPEEDS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSpeed(value)}
                      className={cn(
                        'rounded-[4px] border px-1.5 py-0.5 text-[9px]',
                        speed === value ? 'border-[#5de6ff]/50 bg-[#5de6ff]/10 text-[#d8f9ff]' : 'border-[#5de6ff]/12 text-[#7fa9ba]',
                      )}
                    >
                      {value}x
                    </button>
                  ))}
                </div>
                {nearestMilestone ? (
                  <button
                    type="button"
                    onClick={() => {
                      const event = sequence.events.find(
                        (item) =>
                          item.id === nearestMilestone.sourceEventId ||
                          Math.abs(new Date(item.occurredAt).getTime() - new Date(nearestMilestone.occurredAt).getTime()) < 1000,
                      );
                      if (event) setSelectedId(event.id);
                    }}
                    className="ml-auto inline-flex items-center gap-1 text-[9.5px] text-[#8fefff] hover:underline"
                  >
                    <Target className="size-3" />
                    Ir al hito más cercano
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={ScanLine}
                title="Sin recuerdos en este filtro"
                description="La secuencia no tiene acontecimientos de esta categoría. Cambia el filtro o crea contenido real."
              />
            </div>
          )}
        </main>

        <aside className="border-t border-[#5de6ff]/12 bg-[#04101f]/60 p-3 md:col-span-2 md:min-h-0 md:overflow-y-auto xl:col-span-1 xl:border-l xl:border-t-0">
          <div className="flex items-center gap-2">
            <Crosshair className="size-3.5 text-[#5de6ff]" />
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9dc8d7]">Contexto</h2>
          </div>

          <div className="mt-2 rounded-[8px] border border-[#5de6ff]/15 bg-[#061a2c]/70 p-2.5">
            <p className="text-[9px] uppercase tracking-[0.14em] text-[#6f9bae]">Proyectos vinculados</p>
            {sequence.projects.length === 0 ? (
              <p className="mt-1 text-[10px] text-[#7fa9ba]">Sin proyectos vinculados.</p>
            ) : (
              <div className="mt-1 space-y-1">
                {sequence.projects.map((project) => (
                  <button
                    key={project.projectId}
                    type="button"
                    onClick={() => navigate(`/projects/${project.projectId}`)}
                    className="flex w-full items-center gap-1.5 rounded-[5px] px-1 py-1 text-left text-[10.5px] text-[#c8eaf3] hover:bg-[#5de6ff]/8"
                  >
                    <Database className="size-3 text-[#5de6ff]" />
                    <span className="truncate">{project.name}</span>
                    <ChevronRight className="ml-auto size-3 text-[#5d8c9d]" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-2 rounded-[8px] border border-[#5de6ff]/15 bg-[#061a2c]/70 p-2.5">
            <p className="text-[9px] uppercase tracking-[0.14em] text-[#6f9bae]">Elementos asociados</p>
            {sequence.elements.length === 0 ? (
              <p className="mt-1 text-[10px] leading-relaxed text-[#7fa9ba]">
                Los elementos se muestran cuando vinculan notas, conceptos o componentes del proyecto.
              </p>
            ) : (
              <div className="mt-1 space-y-1">
                {sequence.elements.map((element) => (
                  <button
                    key={element.id}
                    type="button"
                    onClick={() => {
                      if (element.entityType === 'note') navigate(`/notes/${element.entityId}`);
                      else if (element.entityType === 'project') navigate(`/projects/${element.entityId}`);
                      else if (element.entityType === 'concept') navigate('/universe');
                      else if (element.entityType === 'fragment') navigate('/memory');
                      else if (element.entityType === 'snippet') navigate('/vault');
                      else if (element.entityType === 'resource') navigate('/resources');
                    }}
                    className="flex w-full items-center gap-1.5 rounded-[5px] px-1 py-1 text-left text-[10.5px] text-[#c8eaf3] hover:bg-[#5de6ff]/8"
                  >
                    <Layers className="size-3 text-[#5de6ff]" />
                    <span className="truncate">{element.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {eagle ? (
            <div className="animus-eagle mt-2 rounded-[8px] border border-[#65e7ff]/40 bg-[#062a3a]/80 p-2.5 shadow-[0_0_30px_-10px_rgba(101,231,255,0.6)]">
              <p className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-[#9ff4ff]">
                <Eye className="size-3" />
                Eagle Vision · relaciones reales
              </p>
              {selected ? (
                <>
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#c8eaf3]">
                    {selected.relatedEventIds.length > 0
                      ? `${selected.relatedEventIds.length} recuerdo${selected.relatedEventIds.length === 1 ? '' : 's'} comparte${selected.relatedEventIds.length === 1 ? '' : 'n'} una entidad, un proyecto o una relación verificada.`
                      : 'No hay conexiones registradas para este recuerdo.'}
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {selected.relatedEventIds.map((relatedId) => {
                      const related = sequence.events.find((event) => event.id === relatedId);
                      if (!related) return null;
                      return (
                        <button
                          key={related.id}
                          type="button"
                          onClick={() => setSelectedId(related.id)}
                          className="flex w-full items-center gap-1.5 rounded-[5px] border border-[#65e7ff]/15 px-1.5 py-1 text-left text-[10px] text-[#c8eaf3] hover:border-[#65e7ff]/45 hover:bg-[#65e7ff]/5"
                        >
                          <CircleDot className="size-2.5 shrink-0 text-[#65e7ff]" />
                          <span className="truncate">{related.title}</span>
                        </button>
                      );
                    })}
                  </div>
                  {selected.kind === 'element_relation' || selected.kind === 'relation_created' ? (
                    <p className="mt-1.5 flex items-start gap-1 text-[9.5px] leading-relaxed text-[#8fdcea]">
                      <GitBranch className="mt-0.5 size-3 shrink-0" />
                      Dependencia registrada: {selected.detail}
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          <div className="mt-2 rounded-[8px] border border-[#b58cff]/25 bg-[#160f2d]/80 p-2.5">
            <p className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-[#cbb6ff]">
              <Sparkles className="size-3" />
              Ordis
            </p>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#d7ccff]">
              {ordis.text}
            </p>
            <p className="mt-1 text-[9px] text-[#8b7fba]">Fuente: {ordis.source}</p>
          </div>

          <div className="mt-2 rounded-[8px] border border-[#5de6ff]/12 bg-[#041525]/70 p-2.5">
            <p className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-[#6f9bae]">
              <Clock3 className="size-3" />
              Historial
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-[#9dc0cf]">
              {sequence.stats.backfilledEvents > 0
                ? `${sequence.stats.backfilledEvents} recuerdo${sequence.stats.backfilledEvents === 1 ? '' : 's'} se reconstruyen desde fechas ya almacenadas. El historial anterior a esta versión no está completo.`
                : 'Los acontecimientos se registran desde que se activó Memory Sequences. No se inventa historial anterior.'}
            </p>
          </div>

          <div className="mt-2 rounded-[8px] border border-[#5de6ff]/12 bg-[#041525]/70 p-2.5">
            <p className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-[#6f9bae]">
              <TriangleAlert className="size-3" />
              Honestidad del archivo
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-[#9dc0cf]">
              Solo se muestran filas de SQLite: notas, proyectos, relaciones, fragmentos, elementos y objetivos. Si un
              recuerdo no existe en la base de datos, no aparece.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function buildOrdis(event: MemoryEvent | null, detail: MemorySequenceDetail): { text: string; source: string } {
  if (!event) {
    return { text: 'Selecciona un recuerdo para leer su contexto.', source: 'Sin selección' };
  }
  const project = detail.projects.find((item) => item.projectId === event.projectId);
  const projectName = project?.name ?? null;
  if (event.kind === 'milestone') {
    return {
      text: projectName
        ? `Este hito pertenece a ${projectName} y se registró el ${formatDate(event.occurredAt)}.`
        : `Este hito se registró el ${formatDate(event.occurredAt)}. No hay más contexto almacenado.`,
      source: `${event.title} · ${formatDate(event.occurredAt)}`,
    };
  }
  if (event.kind === 'goal_completed') {
    return {
      text: projectName
        ? `Este objetivo se completó dentro de ${projectName}. La fecha es la última actualización registrada.`
        : 'Este objetivo se completó. La fecha es la última actualización registrada.',
      source: `${event.title} · ${formatDate(event.occurredAt)}`,
    };
  }
  if (event.entityType === 'note' && projectName) {
    return {
      text: `Esta nota forma parte del proyecto ${projectName}. La relación está guardada en project_notes.`,
      source: `${event.title} · ${formatDate(event.occurredAt)}`,
    };
  }
  if (event.kind === 'relation_created') {
    return {
      text: 'Esta relación está guardada como una fila real. No es una sugerencia ni una inferencia.',
      source: `${event.title} · ${formatDate(event.occurredAt)}`,
    };
  }
  if (event.entityType === 'fragment') {
    return {
      text: 'Este Memory Fragment está enlazado a la secuencia y conserva sus referencias originales.',
      source: `${event.title} · ${formatDate(event.occurredAt)}`,
    };
  }
  return {
    text: projectName
      ? `Este recuerdo pertenece a ${projectName}. La secuencia lo muestra desde su registro original.`
      : 'Este recuerdo procede de un registro real de la biblioteca.',
    source: `${event.title} · ${formatDate(event.occurredAt)}`,
  };
}
