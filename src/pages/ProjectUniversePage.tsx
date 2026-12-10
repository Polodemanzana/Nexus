import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Eye,
  Link2,
  Loader2,
  Maximize2,
  Minus,
  Network,
  Plus,
  Search,
  Target,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Field, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/common';
import { useProject } from '@/hooks/useProjects';
import { useProjectUniverse, useProjectUniverseMutations } from '@/hooks/useProjectUniverse';
import { useEagleVision } from '@/features/eagleVision/EagleVisionContext';
import { computeProjectEagleHighlights } from '@/features/projectUniverse/highlights';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { cn } from '@/lib/utils';
import type { ProjectElement, ProjectElementStatus, ProjectGoal, ProjectGoalStatus, ProjectRelationKind } from '@/types';

const RELATION_LABELS: Record<ProjectRelationKind, string> = {
  executes: 'Ejecuta',
  depends_on: 'Depende de',
  hosted_in: 'Está alojado en',
  connects_to: 'Se conecta con',
  protects: 'Protege a',
  uses: 'Utiliza',
  documents: 'Documenta',
  part_of: 'Forma parte de',
};

const STATUS_LABELS: Record<ProjectElementStatus, string> = {
  implemented: 'Implementado',
  pending: 'Pendiente',
  incomplete: 'Incompleto',
  blocked: 'Bloqueado',
};

const STATUS_COLORS: Record<ProjectElementStatus, string> = {
  implemented: '#7fb069',
  pending: '#c9a45c',
  incomplete: '#c98b7a',
  blocked: '#a05a5a',
};

const GOAL_STATUS_LABELS: Record<ProjectGoalStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En progreso',
  completed: 'Completado',
  blocked: 'Bloqueado',
};

export function ProjectUniversePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const project = useProject(id);
  const universe = useProjectUniverse(id);
  const mutations = useProjectUniverseMutations(id as string);
  const eagle = useEagleVision();
  const { preferences } = usePreferences();

  const container = React.useRef<HTMLDivElement>(null);
  const cy = React.useRef<Core | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [elementDialog, setElementDialog] = React.useState<{ open: boolean; editing: ProjectElement | null }>({
    open: false,
    editing: null,
  });
  const [relationDialog, setRelationDialog] = React.useState(false);
  const [goalDialog, setGoalDialog] = React.useState(false);
  const [form, setForm] = React.useState({
    name: '',
    description: '',
    category: '',
    type: '',
    status: 'pending' as ProjectElementStatus,
    technologies: '',
    tags: '',
    noteId: '',
  });
  const [relationForm, setRelationForm] = React.useState({
    sourceId: '',
    targetId: '',
    kind: 'depends_on' as ProjectRelationKind,
  });
  const [goalForm, setGoalForm] = React.useState({ title: '', elementId: '', status: 'pending' as ProjectGoalStatus });

  const data = universe.data;
  const dark = preferences.theme === 'dark' ||
    (preferences.theme === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const elements = React.useMemo<ElementDefinition[]>(() => {
    if (!data) return [];
    const nodes = data.elements.map((el) => ({
      data: {
        id: el.id,
        label: el.name,
        status: el.status,
        color: STATUS_COLORS[el.status],
        category: el.category,
      },
    }));
    const ids = new Set(nodes.map((n) => n.data.id));
    const edges = data.relations
      .filter((r) => ids.has(r.source_id) && ids.has(r.target_id))
      .map((r) => ({
        data: {
          id: `${r.source_id}->${r.target_id}`,
          source: r.source_id,
          target: r.target_id,
          kind: r.kind,
          label: RELATION_LABELS[r.kind],
        },
      }));
    return [...nodes, ...edges];
  }, [data]);

  React.useEffect(() => {
    const node = container.current;
    if (!node) return;
    if (!data) return;

    const instance = cytoscape({
      container: node,
      elements,
      minZoom: 0.2,
      maxZoom: 3,
      wheelSensitivity: 0.2,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'font-size': 10,
            'font-family': 'Inter, system-ui, sans-serif',
            color: dark ? '#efe3ce' : '#2c2017',
            'text-valign': 'bottom',
            'text-margin-y': 4,
            'text-max-width': '96px',
            'text-wrap': 'ellipsis',
            'text-outline-color': dark ? '#140d09' : '#f1e7d6',
            'text-outline-width': 2.5,
            'background-color': 'data(color)',
            width: 18,
            height: 18,
            'border-width': 1.5,
            'border-color': dark ? '#f1e7d6' : '#2c2017',
            'transition-property': 'opacity, border-color, background-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.2,
            'line-color': dark ? 'rgba(150,160,185,0.35)' : 'rgba(80,88,105,0.35)',
            'curve-style': 'bezier',
            'target-arrow-shape': 'triangle',
            'target-arrow-color': dark ? 'rgba(150,160,185,0.5)' : 'rgba(80,88,105,0.5)',
            'arrow-scale': 0.6,
            label: 'data(label)',
            'font-size': 8,
            'text-rotation': 'autorotate',
            'text-margin-y': -6,
            color: dark ? '#b8a890' : '#5a4a3a',
            'text-outline-color': dark ? '#140d09' : '#f1e7d6',
            'text-outline-width': 2,
            'transition-property': 'opacity, line-color, width',
            'transition-duration': 180,
          },
        },
        { selector: 'node.ev-focus', style: { 'border-width': 3, 'border-color': '#cfe3ff', 'background-color': '#5fb3ff', 'text-opacity': 1, opacity: 1 } },
        { selector: 'node.ev-direct', style: { 'border-width': 2, 'border-color': '#5fb3ff', 'background-color': '#7fc9ff', 'text-opacity': 1, opacity: 1 } },
        { selector: 'node.ev-indirect', style: { 'border-color': '#5fb3ff', 'border-opacity': 0.6, opacity: 0.8 } },
        { selector: 'node.ev-mode', style: { 'border-color': '#5fb3ff', 'border-width': 1.8 } },
        { selector: 'node.ev-dim', style: { opacity: 0.12 } },
        { selector: 'edge.ev-edge-direct', style: { 'line-color': '#5fb3ff', width: 2, opacity: 0.9 } },
        { selector: 'edge.ev-edge-dim', style: { opacity: 0.04 } },
        { selector: 'node.selected', style: { 'border-width': 3, 'border-color': dark ? '#f6ecd8' : '#3a2a1e' } },
      ],
      layout: { name: 'cose', animate: false, padding: 60, nodeRepulsion: () => 8000, idealEdgeLength: () => 120 },
    });

    instance.on('tap', 'node', (event) => {
      setSelectedId(String(event.target.id()));
    });
    instance.on('tap', (event) => {
      if (event.target === instance) setSelectedId(null);
    });

    instance.fit(undefined, 60);
    cy.current = instance;
    (window as unknown as { __nexusCy?: Core }).__nexusCy = instance;

    return () => {
      instance.destroy();
      cy.current = null;
    };
  }, [elements, data, dark]);

  React.useEffect(() => {
    const instance = cy.current;
    if (!instance || !data) return;
    instance.elements().removeClass('ev-focus ev-direct ev-indirect ev-mode ev-dim ev-edge-direct ev-edge-dim');
    if (!eagle.active) return;

    const highlight = computeProjectEagleHighlights(data, eagle.mode, selectedId);
    const focusId = highlight.focusId;
    const direct = new Set(highlight.direct);
    const indirect = new Set(highlight.indirect);
    const modeNodes = new Set(highlight.modeNodes);

    instance.nodes().forEach((el) => {
      const id = el.id();
      el.addClass('ev-dim');
      if (modeNodes.has(id)) { el.removeClass('ev-dim'); el.addClass('ev-mode'); }
      if (indirect.has(id)) { el.removeClass('ev-dim'); el.addClass('ev-indirect'); }
      if (direct.has(id)) { el.removeClass('ev-dim'); el.addClass('ev-direct'); }
      if (focusId && id === focusId) { el.removeClass('ev-dim'); el.addClass('ev-focus'); }
    });
    instance.edges().forEach((el) => {
      const s = el.source().id();
      const t = el.target().id();
      const relevant = (id: string) => id === focusId || direct.has(id) || indirect.has(id) || modeNodes.has(id);
      if (relevant(s) && relevant(t)) el.addClass('ev-edge-direct');
      else el.addClass('ev-edge-dim');
    });
  }, [eagle.active, eagle.mode, eagle.selectedItem, selectedId, data]);

  const selectedElement = React.useMemo(
    () => (data && selectedId ? data.elements.find((e) => e.id === selectedId) ?? null : null),
    [data, selectedId],
  );

  function openElementDialog(editing: ProjectElement | null) {
    if (editing) {
      setForm({
        name: editing.name,
        description: editing.description,
        category: editing.category,
        type: editing.type,
        status: editing.status,
        technologies: editing.technologies.join(', '),
        tags: editing.tags.join(', '),
        noteId: editing.note_id ?? '',
      });
    } else {
      setForm({ name: '', description: '', category: '', type: '', status: 'pending', technologies: '', tags: '', noteId: '' });
    }
    setElementDialog({ open: true, editing });
  }

  async function submitElement() {
    try {
      const technologies = form.technologies.split(',').map((s) => s.trim()).filter(Boolean);
      const tags = form.tags.split(',').map((s) => s.trim()).filter(Boolean);
      if (elementDialog.editing) {
        await mutations.updateElement.mutateAsync({
          id: elementDialog.editing.id,
          patch: {
            name: form.name,
            description: form.description,
            category: form.category,
            type: form.type,
            status: form.status,
            technologies,
            tags,
            noteId: form.noteId || null,
          },
        });
        toast.success('Elemento actualizado.');
      } else {
        await mutations.createElement.mutateAsync({
          name: form.name,
          description: form.description,
          category: form.category,
          type: form.type,
          status: form.status,
          technologies,
          tags,
          noteId: form.noteId || null,
        });
        toast.success('Elemento creado.');
      }
      setElementDialog({ open: false, editing: null });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se guardó el elemento.');
    }
  }

  async function submitRelation() {
    try {
      await mutations.addRelation.mutateAsync({
        sourceId: relationForm.sourceId,
        targetId: relationForm.targetId,
        kind: relationForm.kind,
      });
      toast.success('Relación creada.');
      setRelationDialog(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se creó la relación.');
    }
  }

  async function submitGoal() {
    try {
      await mutations.createGoal.mutateAsync({
        title: goalForm.title,
        elementId: goalForm.elementId || null,
        status: goalForm.status,
      });
      toast.success('Objetivo creado.');
      setGoalDialog(false);
      setGoalForm({ title: '', elementId: '', status: 'pending' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se creó el objetivo.');
    }
  }

  if (project.isPending || universe.isPending) return <LoadingBlock label="Abriendo universo del proyecto" />;
  if (project.isError || universe.isError) {
    return (
      <div className="p-5">
        <ErrorState error={(project.error ?? universe.error) as Error} onRetry={() => { void project.refetch(); void universe.refetch(); }} />
      </div>
    );
  }
  if (!project.data) {
    return (
      <div className="p-5">
        <EmptyState icon={Network} title="Este proyecto no existe" action={<Button size="sm" onClick={() => navigate('/projects')}>Volver a Proyectos</Button>} />
      </div>
    );
  }

  const stats = data?.stats;
  const filteredElements = data?.elements.filter((e) => e.name.toLowerCase().includes(search.toLowerCase())) ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="chrome relative z-30 flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] px-3.5 py-2">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate(`/projects/${id}`)} aria-label="Volver al proyecto">
          <ArrowLeft className="size-3.5" />
        </Button>
        <div className="flex min-w-0 items-center gap-1">
          <span className="mr-1 grid size-[26px] place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]">
            <Network className="size-3 text-[var(--accent)]" />
          </span>
          <span className="text-[12.5px] font-medium text-[var(--foreground)]">
            Universo del proyecto · {project.data.name}
          </span>
        </div>

        <div className="relative ml-2 w-60">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar elemento…"
            className="h-[28px] pl-8 text-[11.5px]"
          />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Button variant={eagle.active ? 'secondary' : 'ghost'} size="sm" className="gap-1.5" onClick={eagle.toggle}>
            <Eye /> Eagle Vision
          </Button>
          <Button size="sm" onClick={() => openElementDialog(null)}>
            <Plus /> Nuevo elemento
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setRelationDialog(true)}>
            <Link2 /> Conectar
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setGoalDialog(true)}>
            <Target /> Objetivo
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[var(--background)]">
          <div ref={container} className="h-full w-full" style={{ cursor: 'grab' }} />
          <div className="absolute bottom-3 right-3 z-10 flex flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface)]/75 shadow-[var(--elevation-2)] backdrop-blur-xl">
            <button type="button" onClick={() => cy.current && (cy.current.zoom(cy.current.zoom() * 1.35))} className="px-2 py-1.5 text-[var(--foreground-muted)] hover:text-[var(--foreground)]">
              <Plus className="size-3.5" />
            </button>
            <button type="button" onClick={() => cy.current && (cy.current.zoom(cy.current.zoom() / 1.35))} className="px-2 py-1.5 text-[var(--foreground-muted)] hover:text-[var(--foreground)]">
              <Minus className="size-3.5" />
            </button>
            <button type="button" onClick={() => cy.current?.fit(undefined, 60)} className="px-2 py-1.5 text-[var(--foreground-muted)] hover:text-[var(--foreground)]">
              <Maximize2 className="size-3.5" />
            </button>
          </div>
        </div>

        <aside className="w-[320px] shrink-0 overflow-y-auto border-l border-[var(--border)] bg-[var(--surface)]/60 p-3">
          {stats ? (
            <div className="mb-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                Progreso del proyecto
              </div>
              <div className="mb-2 text-2xl font-semibold text-[var(--foreground)]">{stats.progress}%</div>
              <div className="h-1.5 w-full overflow-hidden rounded bg-[var(--surface-3)]">
                <div className="h-full rounded bg-[var(--accent)]" style={{ width: `${stats.progress}%` }} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-[10.5px] text-[var(--foreground-muted)]">
                <span>Elementos: {stats.elements}</span>
                <span>Implementados: {stats.implemented}</span>
                <span>Pendientes: {stats.pending}</span>
                <span>Incompletos: {stats.incomplete}</span>
                <span>Bloqueados: {stats.blocked}</span>
                <span>Aislados: {stats.isolated}</span>
                <span>Dep. incompletas: {stats.incompleteDependencies}</span>
                <span>Objetivos: {stats.goalsCompleted}/{stats.goalsTotal}</span>
              </div>
            </div>
          ) : null}

          {selectedElement ? (
            <div className="mb-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[var(--foreground)]">{selectedElement.name}</span>
                <div className="flex gap-1">
                  <Button size="icon-sm" variant="ghost" onClick={() => openElementDialog(selectedElement)}>
                    <Plus className="size-3" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await mutations.removeElement.mutateAsync(selectedElement.id);
                        setSelectedId(null);
                        toast.success('Elemento eliminado.');
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : 'No se eliminó.');
                      }
                    }}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              </div>
              <div className="text-[10.5px] text-[var(--foreground-muted)]">
                {selectedElement.category || 'Sin categoría'} · {selectedElement.type || 'Sin tipo'} · {STATUS_LABELS[selectedElement.status]}
              </div>
              {selectedElement.description ? (
                <p className="mt-2 text-[11px] text-[var(--foreground-muted)]">{selectedElement.description}</p>
              ) : null}
              {selectedElement.technologies.length ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {selectedElement.technologies.map((t) => (
                    <span key={t} className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 text-[9.5px]">{t}</span>
                  ))}
                </div>
              ) : null}
              {selectedElement.note_id ? (
                <Link to={`/notes/${selectedElement.note_id}`} className="mt-2 block text-[10.5px] text-[var(--accent)] hover:underline">
                  Abrir nota vinculada
                </Link>
              ) : null}
              {data ? (
                <div className="mt-3">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                    Relaciones
                  </div>
                  <ul className="space-y-1">
                    {data.relations
                      .filter((r) => r.source_id === selectedElement.id || r.target_id === selectedElement.id)
                      .map((r) => {
                        const otherId = r.source_id === selectedElement.id ? r.target_id : r.source_id;
                        const other = data.elements.find((e) => e.id === otherId);
                        return (
                          <li key={`${r.source_id}-${r.target_id}`} className="flex items-center justify-between text-[10.5px]">
                            <span className="text-[var(--foreground-muted)]">
                              {RELATION_LABELS[r.kind]} → {other?.name ?? otherId}
                            </span>
                            <button
                              type="button"
                              onClick={() => mutations.removeRelation.mutate({ sourceId: r.source_id, targetId: r.target_id })}
                              className="text-[var(--foreground-subtle)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </li>
                        );
                      })}
                    {data.relations.filter((r) => r.source_id === selectedElement.id || r.target_id === selectedElement.id).length === 0 ? (
                      <li className="text-[10.5px] text-[var(--foreground-subtle)]">Sin relaciones.</li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mb-3 text-[11px] text-[var(--foreground-subtle)]">
              Selecciona un elemento para ver sus detalles.
            </p>
          )}

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
              Objetivos
            </div>
            <ul className="space-y-1.5">
              {(data?.goals ?? []).map((g: ProjectGoal) => (
                <li key={g.id} className="flex items-center justify-between text-[11px]">
                  <span className={cn('text-[var(--foreground-muted)]', g.status === 'completed' && 'line-through opacity-60')}>
                    {g.title}
                  </span>
                  <Select
                    value={g.status}
                    onValueChange={(v) =>
                      mutations.updateGoal.mutate({ id: g.id, patch: { status: v as ProjectGoalStatus } })
                    }
                  >
                    <SelectTrigger className="h-6 w-[110px] text-[9.5px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(GOAL_STATUS_LABELS) as ProjectGoalStatus[]).map((s) => (
                        <SelectItem key={s} value={s}>
                          {GOAL_STATUS_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              ))}
              {(data?.goals ?? []).length === 0 ? (
                <li className="text-[10.5px] text-[var(--foreground-subtle)]">Sin objetivos todavía.</li>
              ) : null}
            </ul>
          </div>

          <div className="mt-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
              Elementos ({filteredElements.length})
            </div>
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {filteredElements.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(e.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[11px] transition-colors',
                      selectedId === e.id ? 'bg-[var(--surface-3)] text-[var(--foreground)]' : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)]',
                    )}
                  >
                    <span className="size-2 rounded-full" style={{ background: STATUS_COLORS[e.status] }} />
                    <span className="truncate">{e.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      <Dialog open={elementDialog.open} onOpenChange={(o) => setElementDialog({ open: o, editing: o ? elementDialog.editing : null })}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{elementDialog.editing ? 'Editar elemento' : 'Nuevo elemento'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <Field label="Nombre">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Descripción">
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="min-h-16" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Categoría">
                <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Hardware, Redes…" />
              </Field>
              <Field label="Tipo">
                <Input value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} placeholder="Servidor, VLAN…" />
              </Field>
            </div>
            <Field label="Estado">
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as ProjectElementStatus })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS_LABELS) as ProjectElementStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Tecnologías" hint="Separadas por comas.">
              <Input value={form.technologies} onChange={(e) => setForm({ ...form, technologies: e.target.value })} />
            </Field>
            <Field label="Etiquetas" hint="Separadas por comas.">
              <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
            </Field>
            <Field label="Nota vinculada (id)" hint="Opcional.">
              <Input value={form.noteId} onChange={(e) => setForm({ ...form, noteId: e.target.value })} placeholder="id de nota" />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setElementDialog({ open: false, editing: null })}>Cancelar</Button>
            <Button size="sm" onClick={() => void submitElement()} disabled={mutations.createElement.isPending || mutations.updateElement.isPending}>
              {mutations.createElement.isPending || mutations.updateElement.isPending ? <Loader2 className="animate-spin" /> : null}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={relationDialog} onOpenChange={setRelationDialog}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>Conectar elementos</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            <Field label="Origen">
              <Select value={relationForm.sourceId} onValueChange={(v) => setRelationForm({ ...relationForm, sourceId: v })}>
                <SelectTrigger><SelectValue placeholder="Selecciona…" /></SelectTrigger>
                <SelectContent>
                  {(data?.elements ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Relación">
              <Select value={relationForm.kind} onValueChange={(v) => setRelationForm({ ...relationForm, kind: v as ProjectRelationKind })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(RELATION_LABELS) as ProjectRelationKind[]).map((k) => (
                    <SelectItem key={k} value={k}>{RELATION_LABELS[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Destino">
              <Select value={relationForm.targetId} onValueChange={(v) => setRelationForm({ ...relationForm, targetId: v })}>
                <SelectTrigger><SelectValue placeholder="Selecciona…" /></SelectTrigger>
                <SelectContent>
                  {(data?.elements ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setRelationDialog(false)}>Cancelar</Button>
            <Button size="sm" onClick={() => void submitRelation()} disabled={!relationForm.sourceId || !relationForm.targetId}>
              Conectar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={goalDialog} onOpenChange={setGoalDialog}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>Nuevo objetivo</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            <Field label="Título">
              <Input value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} />
            </Field>
            <Field label="Elemento asociado (opcional)">
              <Select value={goalForm.elementId} onValueChange={(v) => setGoalForm({ ...goalForm, elementId: v })}>
                <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Ninguno</SelectItem>
                  {(data?.elements ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Estado">
              <Select value={goalForm.status} onValueChange={(v) => setGoalForm({ ...goalForm, status: v as ProjectGoalStatus })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(GOAL_STATUS_LABELS) as ProjectGoalStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{GOAL_STATUS_LABELS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setGoalDialog(false)}>Cancelar</Button>
            <Button size="sm" onClick={() => void submitGoal()} disabled={!goalForm.title.trim()}>
              Crear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
