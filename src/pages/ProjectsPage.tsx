import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FolderKanban, LayoutGrid, List, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent } from '@/components/ui/card';
import { Input, Textarea, Field } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { ConfirmDialog } from '@/components/ui/confirm';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { useProjectMutations, useProjects } from '@/hooks/useProjects';
import { cn, parseTags, relativeTime } from '@/lib/utils';
import type { ProjectStatus, ProjectSummary } from '@/types';
import { toast } from 'sonner';

export const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: 'planning', label: 'Planificación' },
  { value: 'in_progress', label: 'En curso' },
  { value: 'on_hold', label: 'En pausa' },
  { value: 'completed', label: 'Completado' },
  { value: 'archived', label: 'Archivado' },
];

export const STATUS_STYLES: Record<ProjectStatus, string> = {
  planning: 'bg-[var(--surface-3)] text-[var(--foreground-muted)]',
  in_progress: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  on_hold: 'bg-[var(--surface-3)] text-[var(--warning)]',
  completed: 'bg-[var(--surface-3)] text-[var(--success)]',
  archived: 'bg-[var(--surface-3)] text-[var(--foreground-subtle)]',
};

interface Draft {
  id?: string;
  name: string;
  description: string;
  status: ProjectStatus;
  technologies: string;
  objectives: string;
}

const EMPTY: Draft = { name: '', description: '', status: 'planning', technologies: '', objectives: '' };

export function ProjectsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = React.useState<ProjectStatus | 'all'>('all');
  const [search, setSearch] = React.useState('');
  const [view, setView] = React.useState<'cards' | 'list'>('cards');
  const [draft, setDraft] = React.useState<Draft | null>(params.get('new') === '1' ? EMPTY : null);
  const [deleteTarget, setDeleteTarget] = React.useState<ProjectSummary | null>(null);

  const projects = useProjects({ status, search });
  const mutations = useProjectMutations();
  const list = projects.data ?? [];

  const close = () => {
    setDraft(null);
    if (params.get('new')) {
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error('Pon un nombre al proyecto.');
      return;
    }
    const payload = {
      name: draft.name,
      description: draft.description,
      status: draft.status,
      technologies: parseTags(draft.technologies),
      objectives: draft.objectives,
    };
    try {
      if (draft.id) {
        await mutations.update.mutateAsync({ id: draft.id, patch: payload });
        toast.success('Proyecto actualizado.');
        close();
      } else {
        const id = await mutations.create.mutateAsync(payload);
        close();
        navigate(`/projects/${id}`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el proyecto.');
    }
  };

  return (
    <div className="page space-y-5">
      <PageHeader
        eyebrow="Espacio de trabajo"
        title="Proyectos"
        description="Objetivos, stack, documentación y las notas que pertenecen a cada proyecto."
        actions={
          <Button size="sm" onClick={() => setDraft(EMPTY)}>
            <Plus className="size-3.5" />
            Nuevo proyecto
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar proyectos…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Select value={status} onValueChange={(value) => setStatus(value as ProjectStatus | 'all')}>
          <SelectTrigger className="h-8 w-[142px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {PROJECT_STATUSES.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-0.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
          <Button
            variant={view === 'cards' ? 'secondary' : 'ghost'}
            size="icon-sm"
            className="size-6"
            onClick={() => setView('cards')}
            aria-label="Vista de tarjetas"
          >
            <LayoutGrid className="size-3" />
          </Button>
          <Button
            variant={view === 'list' ? 'secondary' : 'ghost'}
            size="icon-sm"
            className="size-6"
            onClick={() => setView('list')}
            aria-label="Vista de lista"
          >
            <List className="size-3" />
          </Button>
        </div>
      </div>

      {projects.isError ? <ErrorState error={projects.error} onRetry={() => void projects.refetch()} /> : null}
      {projects.isPending ? <LoadingRows rows={3} /> : null}

      {projects.isSuccess && list.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={search ? 'Ningún proyecto coincide con la búsqueda' : 'Aún no hay proyectos'}
          description="Documenta lo que estás construyendo: objetivos, stack, decisiones y las notas que lo acompañan."
          action={
            <Button size="sm" onClick={() => setDraft(EMPTY)}>
              <Plus className="size-3.5" />
              Crear un proyecto
            </Button>
          }
        />
      ) : null}

      {view === 'cards' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((project) => (
            <Card key={project.id} className="group transition-colors hover:border-[var(--border-strong)]">
              <CardContent className="space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/projects/${project.id}`} className="min-w-0 flex-1">
                    <h3 className="truncate text-[13px] font-medium text-[var(--foreground)]">{project.name}</h3>
                  </Link>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${project.name}`}>
                        <MoreHorizontal className="size-3.5" />
                      </Button>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem
                        onSelect={() =>
                          setDraft({
                            id: project.id,
                            name: project.name,
                            description: project.description,
                            status: project.status,
                            technologies: project.technologies.join(', '),
                            objectives: project.objectives,
                          })
                        }
                      >
                        Editar detalles
                      </MenuItem>
                      <MenuItem icon={Trash2} destructive onSelect={() => setDeleteTarget(project)}>
                        Eliminar
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </div>
                <span
                  className={cn(
                    'inline-flex rounded-xs px-1.5 py-px text-[10px] font-medium',
                    STATUS_STYLES[project.status],
                  )}
                >
                  {PROJECT_STATUSES.find((item) => item.value === project.status)?.label}
                </span>
                <p className="line-clamp-2 text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
                  {project.description || 'Sin descripción todavía.'}
                </p>
                {project.technologies.length ? (
                  <div className="flex flex-wrap gap-1">
                    {project.technologies.slice(0, 4).map((tech) => (
                      <Badge key={tech} variant="outline">
                        {tech}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <div className="flex items-center justify-between text-[10px] text-[var(--foreground-subtle)]">
                  <span>
                    {project.note_count} {project.note_count === 1 ? 'nota' : 'notas'}
                  </span>
                  <span>{relativeTime(project.updated_at)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
          {list.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-[var(--surface-2)]"
            >
              <FolderKanban className="size-3.5 text-[var(--foreground-subtle)]" />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--foreground)]">{project.name}</span>
              <span className="hidden max-w-72 truncate text-[11px] text-[var(--foreground-muted)] sm:block">
                {project.description}
              </span>
              <span className={cn('rounded-xs px-1.5 py-px text-[10px]', STATUS_STYLES[project.status])}>
                {PROJECT_STATUSES.find((item) => item.value === project.status)?.label}
              </span>
              <span className="w-16 text-right text-[10px] text-[var(--foreground-subtle)]">
                {project.note_count} {project.note_count === 1 ? 'nota' : 'notas'}
              </span>
            </Link>
          ))}
        </div>
      )}

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? undefined : close())}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Editar proyecto' : 'Nuevo proyecto'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {draft ? (
              <>
                <Field label="Nombre">
                  <Input
                    autoFocus
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    placeholder="p. ej. Asegurar el laboratorio de casa"
                  />
                </Field>
                <Field label="Descripción">
                  <Textarea
                    value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    className="min-h-16"
                  />
                </Field>
                <Field label="Estado">
                  <Select
                    value={draft.status}
                    onValueChange={(value) => setDraft({ ...draft, status: value as ProjectStatus })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PROJECT_STATUSES.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Tecnologías" hint="Separadas por comas: docker, kubernetes, postgres">
                  <Input
                    value={draft.technologies}
                    onChange={(event) => setDraft({ ...draft, technologies: event.target.value })}
                  />
                </Field>
                <Field label="Objetivos" hint="Uno por línea.">
                  <Textarea
                    value={draft.objectives}
                    onChange={(event) => setDraft({ ...draft, objectives: event.target.value })}
                    className="min-h-20"
                  />
                </Field>
              </>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={close}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={mutations.create.isPending || mutations.update.isPending}>
              Guardar proyecto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
        title={`¿Eliminar «${deleteTarget?.name ?? ''}»?`}
        description="El proyecto y sus enlaces se eliminan. Las notas permanecen en la base de conocimiento."
        onConfirm={() =>
          deleteTarget &&
          mutations.remove.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.success('Proyecto eliminado.');
              setDeleteTarget(null);
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </div>
  );
}
