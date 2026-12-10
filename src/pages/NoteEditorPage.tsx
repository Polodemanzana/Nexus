import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  CornerDownLeft,
  Download,
  FileText,
  Link2,
  Paperclip,
  PanelRight,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Spinner } from '@/components/ui/card';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip } from '@/components/ui/tooltip';
import { ConfirmDialog } from '@/components/ui/confirm';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import { MarkdownView } from '@/components/MarkdownView';
import { TagInput } from '@/components/TagInput';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/common';
import { useNote, useNoteMutations } from '@/hooks/useNotes';
import { useFlatFolders, useTemplates } from '@/hooks/useLibrary';
import { useAiInsight, useAiStatus } from '@/hooks/useAi';
import { useWikiNavigation } from '@/hooks/useWikiNavigation';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { api } from '@/services/api';
import { repos } from '@/services/repos';
import { serializeNoteFile } from '@/lib/frontmatter';
import { downloadText, formatBytes, formatDateTime, modifierKey, relativeTime, slugify } from '@/lib/utils';
import type { Attachment } from '@/types';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

type SaveState = { status: 'idle' | 'saving' | 'saved' | 'error'; at?: string; message?: string };

const MODE_LABEL: Record<'edit' | 'split' | 'preview', string> = {
  edit: 'Editar',
  split: 'Dividida',
  preview: 'Vista previa',
};

export function NoteEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const note = useNote(id);
  const folders = useFlatFolders();
  const templates = useTemplates();
  const mutations = useNoteMutations();
  const { preferences, update } = usePreferences();
  const aiStatus = useAiStatus();
  const insight = useAiInsight();
  const openWiki = useWikiNavigation();

  const [title, setTitle] = React.useState('');
  const [content, setContent] = React.useState('');
  const [tags, setTags] = React.useState<string[]>([]);
  const [folderId, setFolderId] = React.useState<string | null>(null);
  const [save, setSave] = React.useState<SaveState>({ status: 'idle' });
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [templateOpen, setTemplateOpen] = React.useState(false);
  const [aiPanel, setAiPanel] = React.useState(false);
  const [summary, setSummary] = React.useState<string | null>(null);
  const [related, setRelated] = React.useState<{ noteId: string; title: string; excerpt: string; score: number }[]>([]);
  const [suggestedTags, setSuggestedTags] = React.useState<string[]>([]);
  const [attachments, setAttachments] = React.useState<Attachment[]>([]);
  const [missingFiles, setMissingFiles] = React.useState<string[]>([]);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const loadedFor = React.useRef<string | null>(null);
  const lastSaved = React.useRef<{ title: string; content: string }>({ title: '', content: '' });

  const data = note.data;

  React.useEffect(() => {
    if (!data || loadedFor.current === data.id) return;
    loadedFor.current = data.id;
    setTitle(data.title);
    setContent(data.content);
    setTags(data.tags);
    setFolderId(data.folder_id);
    setAttachments(data.attachments);
    setSave({ status: 'saved', at: data.updated_at });
    lastSaved.current = { title: data.title, content: data.content };
  }, [data]);

  React.useEffect(() => {
    api.files
      .missing()
      .then((result) => setMissingFiles(result.missing))
      .catch(() => setMissingFiles([]));
  }, [attachments.length]);

  const persist = React.useCallback(
    async (patch?: { title?: string; content?: string }) => {
      if (!id) return;
      const nextTitle = patch?.title ?? title;
      const nextContent = patch?.content ?? content;
      setSave({ status: 'saving' });
      try {
        await repos().notes.update(id, { title: nextTitle, content: nextContent });
        lastSaved.current = { title: nextTitle, content: nextContent };
        setSave({ status: 'saved', at: new Date().toISOString() });
        void note.refetch();
      } catch (error) {
        setSave({ status: 'error', message: error instanceof Error ? error.message : 'No se pudo guardar.' });
      }
    },
    [id, title, content, note],
  );

  // Autosave: writes are debounced, and skipped when nothing changed.
  React.useEffect(() => {
    if (!data) return;
    if (title === lastSaved.current.title && content === lastSaved.current.content) return;
    const timer = setTimeout(() => {
      void persist();
    }, 900);
    return () => clearTimeout(timer);
  }, [title, content, data, persist]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void persist();
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        void createNote();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist]);

  const createNote = async () => {
    const newId = await repos().notes.create({ title: 'Nota sin título', folderId });
    navigate(`/notes/${newId}`);
  };

  const applyTags = async (next: string[]) => {
    setTags(next);
    if (!id) return;
    try {
      await repos().notes.update(id, { tags: next });
      void note.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se guardaron las etiquetas.');
    }
  };

  const upload = async (file: File) => {
    if (!id) return;
    try {
      await api.files.upload(file, id);
      const refreshed = await repos().notes.get(id);
      setAttachments(refreshed?.attachments ?? []);
      toast.success(`${file.name} adjuntado.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'La subida falló.');
    }
  };

  const runInsight = (mode: 'summarize' | 'tags' | 'related') => {
    if (!id) return;
    setAiPanel(true);
    insight.mutate(
      { mode, noteId: id },
      {
        onSuccess: (result) => {
          if (mode === 'summarize') setSummary(String(result.summary ?? ''));
          if (mode === 'tags') setSuggestedTags((result.tags as string[]) ?? []);
          if (mode === 'related') {
            setRelated(
              (result.related as { noteId: string; title: string; excerpt: string; score: number }[]) ?? [],
            );
          }
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  if (note.isPending) return <LoadingBlock label="Abriendo nota" />;
  if (note.isError) {
    return (
      <div className="p-5">
        <ErrorState error={note.error} onRetry={() => void note.refetch()} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="p-5">
        <EmptyState
          icon={FileText}
          title="Esta nota no existe"
          description="Puede que se haya eliminado. El enlace está obsoleto."
          action={
            <Button size="sm" onClick={() => navigate('/notes')}>
              Volver a Notas
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="chrome relative z-10 flex h-[52px] shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] px-3.5">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate('/notes')} aria-label="Volver a Notas">
          <ArrowLeft className="size-3.5" />
        </Button>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => void persist()}
          className="min-w-0 flex-1 rounded-[5px] bg-transparent px-1 py-0.5 text-[15.5px] font-semibold tracking-[-0.022em] text-[var(--foreground)] transition-colors placeholder:text-[var(--foreground-subtle)] focus:bg-[var(--surface-2)]/50 focus:outline-none"
          aria-label="Título de la nota"
          placeholder="Nota sin título"
        />

        <SaveIndicator state={save} />

        <select
          value={folderId ?? ''}
          onChange={async (event) => {
            const value = event.target.value || null;
            setFolderId(value);
            if (id) {
              await repos().notes.move(id, value);
              void note.refetch();
            }
          }}
          className="h-[26px] rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)]/70 px-1.5 text-[11px] text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] focus:outline-none focus-visible:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))]"
          aria-label="Carpeta"
        >
          <option value="">Sin carpeta</option>
          {(folders.data ?? []).map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </select>

        <Tooltip content={data.is_favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() =>
              mutations.favorite.mutate(
                { id: data.id, favorite: !data.is_favorite },
                {
                  onSuccess: () => void note.refetch(),
                  onError: (error) => toast.error(error.message),
                },
              )
            }
            aria-label="Alternar favorito"
          >
            <Star
              className={cn('size-3.5', data.is_favorite && 'fill-[var(--warning)] text-[var(--warning)]')}
            />
          </Button>
        </Tooltip>

        <div className="flex items-center gap-px rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]/60 p-[2px]">
          {(['edit', 'split', 'preview'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => update({ editorMode: mode })}
              className={cn(
                'rounded-[5px] px-2 py-[3px] text-[10.5px] capitalize transition-colors',
                preferences.editorMode === mode
                  ? 'bg-[var(--surface)] font-medium text-[var(--foreground)] shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                  : 'text-[var(--foreground-subtle)] hover:text-[var(--foreground)]',
              )}
            >
              {MODE_LABEL[mode]}
            </button>
          ))}
        </div>

        <Tooltip content="Acciones de IA">
          <Button
            variant={aiPanel ? 'secondary' : 'ghost'}
            size="icon-sm"
            onClick={() => setAiPanel((current) => !current)}
            aria-label="Panel de IA"
          >
            <Bot className="size-3.5" />
          </Button>
        </Tooltip>

        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Más acciones">
              <PanelRight className="size-3.5" />
            </Button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem
              icon={Copy}
              onSelect={() =>
                mutations.duplicate.mutate(data.id, {
                  onSuccess: (newId) => navigate(`/notes/${newId}`),
                  onError: (error) => toast.error(error.message),
                })
              }
            >
              Duplicar nota
            </MenuItem>
            <MenuItem icon={Sparkles} onSelect={() => setTemplateOpen(true)}>
              Insertar una plantilla
            </MenuItem>
            <MenuItem
              icon={Download}
              onSelect={() => {
                const text = serializeNoteFile({
                  id: data.id,
                  title,
                  content,
                  folder: folders.data?.find((folder) => folder.id === folderId)?.name ?? null,
                  tags,
                  status: data.status,
                  created_at: data.created_at,
                  updated_at: data.updated_at,
                });
                downloadText(`${slugify(title || 'note')}.md`, text, 'text/markdown');
              }}
            >
              Exportar como Markdown
            </MenuItem>
            <MenuItem
              icon={data.status === 'archived' ? ArchiveRestore : Archive}
              onSelect={() =>
                mutations.archive.mutate(
                  { id: data.id, archived: data.status !== 'archived' },
                  {
                    onSuccess: () => {
                      toast.success(data.status === 'archived' ? 'Nota restaurada.' : 'Nota archivada.');
                      void note.refetch();
                    },
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              {data.status === 'archived' ? 'Restaurar nota' : 'Archivar nota'}
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={Trash2} destructive onSelect={() => setDeleteOpen(true)}>
              Eliminar nota
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="mx-auto flex min-w-0 w-full max-w-[920px] flex-1 flex-col gap-2.5 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-56 flex-1">
              <TagInput value={tags} onChange={(next) => void applyTags(next)} disabled={false} />
            </div>
            {data.status === 'archived' ? <Badge variant="warning">Archivada</Badge> : null}
            <span className="text-[10.5px] text-[var(--foreground-subtle)]">
              {data.word_count} palabras · actualizada {relativeTime(data.updated_at)}
            </span>
          </div>

          <MarkdownEditor
            value={content}
            onChange={setContent}
            mode={preferences.editorMode}
            status={
              save.status === 'saving' ? (
                <span className="flex items-center gap-1 text-[var(--foreground-subtle)]">
                  <Spinner className="size-2.5" /> guardando
                </span>
              ) : save.status === 'error' ? (
                <span className="text-[var(--danger)]">sin guardar</span>
              ) : (
                <span className="flex items-center gap-1 text-[var(--success)]">
                  <Check className="size-2.5" /> guardado
                </span>
              )
            }
            className="min-h-0 flex-1"
            autoFocus={!content}
          />

          <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--foreground-subtle)]">
            <span>
              Escribe <span className="font-mono text-[var(--foreground-muted)]">[[</span> para enlazar una nota ·{' '}
              <span className="font-mono text-[var(--foreground-muted)]">{modifierKey()}+S</span> para guardar ahora
            </span>
            <span>Creada {formatDateTime(data.created_at)}</span>
          </div>
        </div>

        <aside className="hidden w-[296px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_28%,transparent)] px-3.5 py-4 xl:flex">
          {aiPanel ? (
            <section className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-[var(--foreground-subtle)]">
                  <Bot className="size-3 text-[var(--accent)]" /> NEXUS IA
                </h3>
                <Button variant="ghost" size="icon-sm" onClick={() => setAiPanel(false)} aria-label="Cerrar panel de IA">
                  <X className="size-3" />
                </Button>
              </div>
              {aiStatus.data?.enabled && aiStatus.data.provider !== 'none' ? (
                <div className="flex flex-wrap gap-1">
                  <Button variant="secondary" size="sm" className="h-6 text-[10.5px]" onClick={() => runInsight('summarize')}>
                    Resumir
                  </Button>
                  <Button variant="secondary" size="sm" className="h-6 text-[10.5px]" onClick={() => runInsight('tags')}>
                    Sugerir etiquetas
                  </Button>
                  <Button variant="secondary" size="sm" className="h-6 text-[10.5px]" onClick={() => runInsight('related')}>
                    Relacionadas
                  </Button>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                  La IA está desactivada. Actívala en <Link to="/settings" className="text-[var(--accent)] hover:underline">Configuración → IA</Link>.
                  Las notas relacionadas siguen funcionando con embeddings locales.
                </p>
              )}
              {insight.isPending ? <p className="text-[11px] text-[var(--foreground-subtle)]">Trabajando…</p> : null}
              {summary ? (
                <div className="rounded-md bg-[var(--surface-2)] p-2">
                  <MarkdownView content={summary} onOpenNote={(title) => void openWiki(title)} />
                  <div className="mt-1 flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-[10px]"
                      onClick={() => {
                        void navigator.clipboard.writeText(summary);
                        toast.success('Resumen copiado.');
                      }}
                    >
                      Copiar
                    </Button>
                  </div>
                </div>
              ) : null}
              {suggestedTags.length ? (
                <div className="flex flex-wrap gap-1">
                  {suggestedTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => void applyTags([...new Set([...tags, tag.toLowerCase()])])}
                      className="rounded-xs border border-[var(--border)] px-1.5 py-0.5 text-[10.5px] text-[var(--foreground-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              ) : null}
              {related.length ? (
                <ul className="space-y-1">
                  {related.map((item) => (
                    <li key={item.noteId}>
                      <Link
                        to={`/notes/${item.noteId}`}
                        className="block truncate rounded px-1 py-0.5 text-[11.5px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                      >
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}

          <section className="space-y-1">
            <h3 className="section-label">
              Enlaces entrantes ({data.backlinks.length})
            </h3>
            {data.backlinks.length === 0 ? (
              <p className="text-[11px] text-[var(--foreground-subtle)]">Ninguna otra nota enlaza aquí todavía.</p>
            ) : (
              data.backlinks.map((item) => (
                <Link
                  key={item.id}
                  to={`/notes/${item.id}`}
                  className="flex items-center gap-1.5 rounded px-1 py-1 text-[11.5px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                >
                  <Link2 className="size-3 text-[var(--foreground-subtle)]" />
                  <span className="truncate">{item.title}</span>
                </Link>
              ))
            )}
          </section>

          <section className="space-y-1">
            <h3 className="section-label">
              Enlaces salientes ({data.outgoing.length})
            </h3>
            {data.outgoing.length === 0 ? (
              <p className="text-[11px] text-[var(--foreground-subtle)]">Esta nota no enlaza a ningún otro sitio.</p>
            ) : (
              data.outgoing.map((item) => (
                <Link
                  key={item.id}
                  to={`/notes/${item.id}`}
                  className="flex items-center gap-1.5 rounded px-1 py-1 text-[11.5px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                >
                  <ArrowUpRight className="size-3 text-[var(--foreground-subtle)]" />
                  <span className="truncate">{item.title}</span>
                </Link>
              ))
            )}
          </section>

          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="section-label">
                Adjuntos ({attachments.length})
              </h3>
              <Tooltip content="Adjuntar un archivo (máx. 50 MB)">
                <Button variant="ghost" size="icon-sm" onClick={() => fileInput.current?.click()} aria-label="Adjuntar archivo">
                  <Upload className="size-3" />
                </Button>
              </Tooltip>
            </div>
            <input
              ref={fileInput}
              type="file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
                event.target.value = '';
              }}
            />
            {attachments.length === 0 ? (
              <p className="text-[11px] text-[var(--foreground-subtle)]">No hay archivos adjuntos.</p>
            ) : (
              attachments.map((attachment) => {
                const missing = missingFiles.includes(attachment.filename);
                return (
                  <div
                    key={attachment.id}
                    className="flex items-center gap-1.5 rounded border border-[var(--border)] px-1.5 py-1"
                  >
                    <Paperclip className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
                    <div className="min-w-0 flex-1">
                      {missing ? (
                        <span className="block truncate text-[11px] text-[var(--danger)]" title="Falta el archivo">
                          {attachment.filename} (no encontrado)
                        </span>
                      ) : (
                        <a
                          href={api.files.url(attachment.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-[11px] text-[var(--foreground)] hover:underline"
                        >
                          {attachment.filename}
                        </a>
                      )}
                      <span className="text-[10px] text-[var(--foreground-subtle)]">{formatBytes(attachment.size)}</span>
                    </div>
                    <button
                      type="button"
                      title="Insertar este archivo en la nota"
                      onClick={() => {
                        const isImage = attachment.mime.startsWith('image/');
                        const syntax = isImage
                          ? `![${attachment.filename}](/api/files/${attachment.id}/raw)`
                          : `[${attachment.filename}](/api/files/${attachment.id}/raw)`;
                        setContent((current) => `${current}${current.endsWith('\n') ? '' : '\n'}\n${syntax}\n`);
                      }}
                      className="text-[var(--foreground-subtle)] hover:text-[var(--accent)]"
                      aria-label={`Insertar ${attachment.filename}`}
                    >
                      <CornerDownLeft className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.files.remove(attachment.id);
                          setAttachments((current) => current.filter((item) => item.id !== attachment.id));
                          toast.success('Adjunto eliminado.');
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : 'No se pudo eliminar el archivo.');
                        }
                      }}
                      className="text-[var(--foreground-subtle)] hover:text-[var(--danger)]"
                      aria-label={`Quitar ${attachment.filename}`}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                );
              })
            )}
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`¿Eliminar «${title}»?`}
        description="La nota y sus enlaces se eliminan de la base de datos. Esto no se puede deshacer."
        onConfirm={() =>
          mutations.remove.mutate(data.id, {
            onSuccess: () => {
              toast.success('Nota eliminada.');
              navigate('/notes');
            },
            onError: (error) => toast.error(error.message),
          })
        }
        busy={mutations.remove.isPending}
      />

      <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Insertar una plantilla</DialogTitle>
            <p className="text-[11px] text-[var(--foreground-muted)]">
              La plantilla se añade debajo del contenido actual. No se sobrescribe nada.
            </p>
          </DialogHeader>
          <DialogBody className="space-y-1">
            {(templates.data ?? []).map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => {
                  const body = template.content.replaceAll('{{title}}', title || 'Nota sin título');
                  setContent((current) => `${current}${current.trim() ? '\n\n' : ''}${body}`);
                  setTemplateOpen(false);
                  toast.success(`Plantilla «${template.name}» insertada.`);
                }}
                className="w-full rounded-md border border-[var(--border)] px-2.5 py-2 text-left hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
              >
                <span className="block text-[12px] font-medium text-[var(--foreground)]">{template.name}</span>
                <span className="block text-[11px] text-[var(--foreground-muted)]">{template.description}</span>
              </button>
            ))}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setTemplateOpen(false)}>
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state.status === 'saving') {
    return (
      <span className="flex items-center gap-1 text-[10.5px] text-[var(--foreground-subtle)]">
        <Spinner className="size-2.5" /> Guardando…
      </span>
    );
  }
  if (state.status === 'error') {
    return <span className="text-[10.5px] text-[var(--danger)]">{state.message ?? 'Sin guardar'}</span>;
  }
  if (state.status === 'saved' && state.at) {
    return (
      <span className="flex items-center gap-1 text-[10.5px] text-[var(--foreground-subtle)]">
        <Check className="size-2.5 text-[var(--success)]" /> Guardado {relativeTime(state.at)}
      </span>
    );
  }
  return null;
}
