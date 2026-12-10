import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileText, Link2, MoreHorizontal, Plus, Search, SquareLibrary, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, Spinner } from '@/components/ui/card';
import { Input, Field, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { downloadText, slugify } from '@/lib/utils';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/common';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import { PROJECT_STATUSES, STATUS_STYLES } from './ProjectsPage';
import { useProject, useProjectMutations } from '@/hooks/useProjects';
import { useNotes } from '@/hooks/useNotes';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { repos } from '@/services/repos';
import { cn, relativeTime, truncate } from '@/lib/utils';
import type { ProjectStatus } from '@/types';
import { toast } from 'sonner';

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const project = useProject(id);
  const mutations = useProjectMutations();
  const { preferences } = usePreferences();
  const [documentation, setDocumentation] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [noteSearch, setNoteSearch] = React.useState('');
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [form, setForm] = React.useState({ name: '', description: '', objectives: '', technologies: '' });
  const loaded = React.useRef<string | null>(null);
  const lastSaved = React.useRef('');

  const data = project.data;

  React.useEffect(() => {
    if (!data || loaded.current === data.id) return;
    loaded.current = data.id;
    setDocumentation(data.documentation);
    lastSaved.current = data.documentation;
    setForm({
      name: data.name,
      description: data.description,
      objectives: data.objectives,
      technologies: data.technologies.join(', '),
    });
  }, [data]);

  React.useEffect(() => {
    if (!data || documentation === lastSaved.current) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        await repos().projects.update(data.id, { documentation });
        lastSaved.current = documentation;
        void project.refetch();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se guardó la documentación.');
      } finally {
        setSaving(false);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [documentation, data, project]);

  const candidates = useNotes({ search: noteSearch || null, limit: 12 });

  if (project.isPending) return <LoadingBlock label="Abriendo proyecto" />;
  if (project.isError) {
    return (
      <div className="p-5">
        <ErrorState error={project.error} onRetry={() => void project.refetch()} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="p-5">
        <EmptyState
          icon={FileText}
          title="Este proyecto no existe"
          action={
            <Button size="sm" onClick={() => navigate('/projects')}>
              Volver a Proyectos
            </Button>
          }
        />
      </div>
    );
  }

  const saveDetails = async () => {
    try {
      await mutations.update.mutateAsync({
        id: data.id,
        patch: {
          name: form.name,
          description: form.description,
          objectives: form.objectives,
          technologies: form.technologies
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean),
        },
      });
      setEditOpen(false);
      toast.success('Proyecto actualizado.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el proyecto.');
    }
  };

  return (
    <div className="page space-y-5">
      <div className="flex flex-wrap items-start gap-2">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate('/projects')} aria-label="Volver a Proyectos">
          <ArrowLeft className="size-3.5" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[19px] font-semibold tracking-[-0.015em]">{data.name}</h1>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-[var(--foreground-muted)]">
            {data.description || 'Sin descripción todavía.'}
          </p>
        </div>
        <Select
          value={data.status}
          onValueChange={(value) =>
            mutations.update.mutate(
              { id: data.id, patch: { status: value as ProjectStatus } },
              { onError: (error) => toast.error(error.message) },
            )
          }
        >
          <SelectTrigger className={cn('h-7 w-[132px] border-0 text-[11px] font-medium', STATUS_STYLES[data.status])}>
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
        <Button variant="secondary" size="sm" onClick={() => navigate(`/projects/${data.id}/universe`)}>
          Universo del proyecto
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
          Editar detalles
        </Button>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Más acciones del proyecto">
              <MoreHorizontal className="size-3.5" />
            </Button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem
              icon={Download}
              onSelect={() => {
                const markdown = [
                  `# ${data.name}`,
                  '',
                  `**Status:** ${data.status}`,
                  data.technologies.length ? `**Stack:** ${data.technologies.join(', ')}` : '',
                  '',
                  data.description,
                  '',
                  data.objectives ? `## Objectives\n\n${data.objectives}` : '',
                  '',
                  '## Documentation',
                  '',
                  documentation,
                  '',
                  '## Linked notes',
                  '',
                  ...data.notes.map((note) => `- ${note.title}`),
                  '',
                  '## Resources',
                  '',
                  ...data.resources.map((resource) => `- [${resource.title}](${resource.url})`),
                  '',
                ]
                  .filter((line) => line !== '')
                  .join('\n');
                downloadText(`${slugify(data.name)}.md`, markdown, 'text/markdown');
              }}
            >
              Exportar el proyecto como Markdown
            </MenuItem>
            <MenuItem icon={Trash2} destructive onSelect={() => setDeleteOpen(true)}>
              Eliminar proyecto
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {data.technologies.map((tech) => (
          <Badge key={tech} variant="outline">
            {tech}
          </Badge>
        ))}
        <span className="text-[10.5px] text-[var(--foreground-subtle)]">
          {data.notes.length} notas · {data.resources.length} recursos · actualizado {relativeTime(data.updated_at)}
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_290px]">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
              Documentación
            </h2>
            <span className="flex items-center gap-1 text-[10px] text-[var(--foreground-subtle)]">
              {saving ? (
                <>
                  <Spinner className="size-2.5" /> guardando
                </>
              ) : (
                'guardado automático'
              )}
            </span>
          </div>
          <MarkdownEditor
            value={documentation}
            onChange={setDocumentation}
            mode={preferences.editorMode}
            placeholder="Objetivos, decisiones, procedimientos, enlaces…"
            minHeight={380}
          />
          {data.objectives ? (
            <Card>
              <CardHeader>
                <CardTitle>Objetivos</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="whitespace-pre-wrap font-sans text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
                  {data.objectives}
                </pre>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle>Notas vinculadas</CardTitle>
              <Button variant="ghost" size="icon-sm" onClick={() => setLinkOpen(true)} aria-label="Vincular una nota">
                <Plus className="size-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-1">
              {data.notes.length === 0 ? (
                <p className="py-3 text-[11px] text-[var(--foreground-subtle)]">Aún no hay notas vinculadas.</p>
              ) : (
                data.notes.map((note) => (
                  <div key={note.id} className="group flex items-center gap-1.5">
                    <Link
                      to={`/notes/${note.id}`}
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-[11.5px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                    >
                      <Link2 className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
                      <span className="truncate">{note.title}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => mutations.unlinkNote.mutate({ projectId: data.id, noteId: note.id })}
                      className="opacity-0 text-[var(--foreground-subtle)] hover:text-[var(--danger)] group-hover:opacity-100"
                      aria-label={`Desvincular ${note.title}`}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recursos</CardTitle>
              <SquareLibrary className="size-3.5 text-[var(--foreground-subtle)]" />
            </CardHeader>
            <CardContent className="space-y-1">
              {data.resources.length === 0 ? (
                <p className="py-3 text-[11px] text-[var(--foreground-subtle)]">
                  Aquí aparecen los recursos vinculados a las notas del proyecto.
                </p>
              ) : (
                data.resources.map((resource) => (
                  <a
                    key={resource.id}
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate rounded px-1 py-1 text-[11.5px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                  >
                    {resource.title}
                  </a>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Actividad</CardTitle>
            </CardHeader>
            <CardContent>
              {data.activity.length === 0 ? (
                <p className="py-2 text-[11px] text-[var(--foreground-subtle)]">Aún no hay actividad registrada.</p>
              ) : (
                <ul className="space-y-1.5">
                  {data.activity.slice(0, 8).map((entry) => (
                    <li key={entry.id} className="text-[11px] text-[var(--foreground-muted)]">
                      <span className="text-[var(--foreground)]">{entry.action}</span> · {relativeTime(entry.created_at)}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Detalles del proyecto</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <Field label="Nombre">
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </Field>
            <Field label="Descripción">
              <Textarea
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="min-h-16"
              />
            </Field>
            <Field label="Tecnologías" hint="Separadas por comas.">
              <Input
                value={form.technologies}
                onChange={(event) => setForm({ ...form, technologies: event.target.value })}
              />
            </Field>
            <Field label="Objetivos" hint="Uno por línea.">
              <Textarea
                value={form.objectives}
                onChange={(event) => setForm({ ...form, objectives: event.target.value })}
                className="min-h-24"
              />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setEditOpen(false)}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void saveDetails()}>
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Vincular una nota</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
              <Input
                autoFocus
                value={noteSearch}
                onChange={(event) => setNoteSearch(event.target.value)}
                placeholder="Buscar notas…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {(candidates.data ?? [])
                .filter((note) => !data.notes.some((linked) => linked.id === note.id))
                .map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      mutations.linkNote.mutate(
                        { projectId: data.id, noteId: note.id },
                        {
                          onSuccess: () => {
                            toast.success('Nota vinculada.');
                            setLinkOpen(false);
                            setNoteSearch('');
                          },
                          onError: (error) => toast.error(error.message),
                        },
                      );
                    }}
                    className="block w-full rounded px-2 py-1.5 text-left text-[12px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                  >
                    <span className="block truncate">{note.title}</span>
                    <span className="block truncate text-[10px] text-[var(--foreground-subtle)]">
                      {truncate(note.content, 90) || 'Nota vacía'}
                    </span>
                  </button>
                ))}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`¿Eliminar «${data.name}»?`}
        description="El proyecto y sus enlaces se eliminan. Las notas permanecen en la base de conocimiento."
        onConfirm={() =>
          mutations.remove.mutate(data.id, {
            onSuccess: () => {
              toast.success('Proyecto eliminado.');
              navigate('/projects');
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </div>
  );
}
