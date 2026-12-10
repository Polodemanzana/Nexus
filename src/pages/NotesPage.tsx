import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  CheckSquare,
  Copy,
  FolderInput,
  MoreHorizontal,
  NotebookPen,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { FolderTree } from '@/components/notes/FolderTree';
import { useNotes, useNoteMutations } from '@/hooks/useNotes';
import { useFlatFolders, useTags } from '@/hooks/useLibrary';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { cn, relativeTime, truncate } from '@/lib/utils';
import type { NoteSummary } from '@/types';
import { toast } from 'sonner';

export function NotesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { preferences, update } = usePreferences();
  const [search, setSearch] = React.useState(params.get('q') ?? '');
  const [debounced, setDebounced] = React.useState(search);
  const [selection, setSelection] = React.useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = React.useState<NoteSummary | null>(null);
  const [bulkConfirm, setBulkConfirm] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [moveTarget, setMoveTarget] = React.useState<string>('');

  const folder = params.get('folder');
  const tag = params.get('tag');
  const archived = params.get('status') === 'archived';
  const favorites = params.get('favorite') === '1';

  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 220);
    return () => clearTimeout(timer);
  }, [search]);

  React.useEffect(() => {
    setSelection((current) => current.filter((id) => id));
  }, [folder, tag, archived, favorites, debounced]);

  const options = React.useMemo(
    () => ({
      folderId: folder,
      includeDescendants: true,
      status: archived ? ('archived' as const) : ('active' as const),
      onlyFavorites: favorites,
      tag,
      search: debounced || null,
      sort: preferences.notesSort,
    }),
    [folder, archived, favorites, tag, debounced, preferences.notesSort],
  );

  const notes = useNotes(options);
  const folders = useFlatFolders();
  const tags = useTags();
  const mutations = useNoteMutations();

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const createNote = () => {
    mutations.create.mutate(
      { title: 'Nota sin título', folderId: folder ?? null, tags: tag ? [tag] : [] },
      {
        onSuccess: (id) => navigate(`/notes/${id}`),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const toggleSelection = (id: string) => {
    setSelection((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const title = favorites
    ? 'Favoritos'
    : archived
      ? 'Archivo'
      : tag
        ? `Etiqueta: ${tag}`
        : folder
          ? folders.data?.find((item) => item.id === folder)?.name ?? 'Carpeta'
          : 'Todas las notas';

  const rows = notes.data ?? [];
  const allSelected = rows.length > 0 && selection.length === rows.length;

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-[212px] shrink-0 flex-col gap-3 border-r border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_22%,transparent)] p-2.5">
        <FolderTree selected={folder} onSelect={(id) => setParam('folder', id)} />
        <div className="min-h-0 border-t border-[var(--border)] pt-2">
          <p className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
            Etiquetas
          </p>
          <div className="max-h-56 overflow-y-auto">
            {tags.data?.length ? (
              tags.data.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setParam('tag', tag === item.name ? null : item.name)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-[11.5px] transition-colors',
                    tag === item.name
                      ? 'bg-[var(--surface-3)] text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]',
                  )}
                >
                  <span className="truncate">#{item.name}</span>
                  <span className="shrink-0 text-[10px] tabular-nums text-[var(--foreground-subtle)]">{item.note_count}</span>
                </button>
              ))
            ) : (
              <p className="px-2 py-1 text-[11px] text-[var(--foreground-subtle)]">Aún no hay etiquetas.</p>
            )}
          </div>
        </div>
        <div className="mt-auto space-y-px border-t border-[var(--border)] pt-2">
          <FilterButton active={favorites} icon={Star} label="Favoritos" onClick={() => setParam('favorite', favorites ? null : '1')} />
          <FilterButton active={archived} icon={Archive} label="Archivo" onClick={() => setParam('status', archived ? null : 'archived')} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-3.5 border-b border-[var(--border)] px-5 py-4">
          <PageHeader
            title={title}
            description={`${rows.length} ${rows.length === 1 ? 'nota' : 'notas'}${debounced ? ` que coinciden con «${debounced}»` : ''}`}
            actions={
              <Button size="sm" onClick={createNote}>
                <Plus className="size-3.5" />
                Nueva nota
              </Button>
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filtrar notas…"
                className="h-8 pl-8 text-xs"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--foreground-subtle)] hover:text-[var(--foreground)]"
                  aria-label="Limpiar filtro"
                >
                  <X className="size-3" />
                </button>
              ) : null}
            </div>
            <Select
              value={preferences.notesSort}
              onValueChange={(value) => update({ notesSort: value as typeof preferences.notesSort })}
            >
              <SelectTrigger className="h-8 w-[132px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated">Última modificación</SelectItem>
                <SelectItem value="created">Fecha de creación</SelectItem>
                <SelectItem value="title">Título</SelectItem>
                <SelectItem value="words">Número de palabras</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={createNote}
              aria-label="Nueva nota en esta carpeta"
            >
              <NotebookPen className="size-3.5" />
            </Button>
          </div>

          {selection.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5">
              <span className="text-[11.5px] text-[var(--foreground-muted)]">{selection.length} seleccionadas</span>
              <Button variant="ghost" size="sm" className="h-6 text-[11px]" onClick={() => setMoveOpen(true)}>
                <FolderInput className="size-3" />
                Mover
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-[11px]"
                onClick={() =>
                  mutations.archive.mutate(
                    { id: selection[0] as string, archived: !archived },
                    {
                      onError: (error) => toast.error(error.message),
                      onSuccess: () => {
                        void Promise.all(
                          selection.map((id) => mutations.archive.mutateAsync({ id, archived: !archived })),
                        ).then(() => {
                          setSelection([]);
                          toast.success(archived ? 'Notas restauradas.' : 'Notas archivadas.');
                        });
                      },
                    },
                  )
                }
              >
                {archived ? <ArchiveRestore className="size-3" /> : <Archive className="size-3" />}
                {archived ? 'Restaurar' : 'Archivar'}
              </Button>
              <Button variant="danger-ghost" size="sm" className="h-6 text-[11px]" onClick={() => setBulkConfirm(true)}>
                <Trash2 className="size-3" />
                Eliminar
              </Button>
              <Button variant="ghost" size="sm" className="ml-auto h-6 text-[11px]" onClick={() => setSelection([])}>
                Quitar selección
              </Button>
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
          {notes.isError ? <ErrorState error={notes.error} onRetry={() => void notes.refetch()} /> : null}
          {notes.isPending ? <LoadingRows rows={5} /> : null}

          {notes.isSuccess && rows.length === 0 ? (
            <div className="p-3">
              <EmptyState
                icon={NotebookPen}
                title={debounced ? 'Ninguna nota coincide con el filtro' : archived ? 'El archivo está vacío' : 'Esta vista está vacía'}
                description={
                  debounced
                    ? 'Prueba con otras palabras o limpia el filtro.'
                    : 'Crea una nota aquí o captura una idea y organízala después.'
                }
                action={
                  <Button size="sm" variant="secondary" onClick={createNote}>
                    <Plus className="size-3.5" />
                    Nueva nota
                  </Button>
                }
              />
            </div>
          ) : null}

          {rows.length > 0 ? (
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 px-2 pb-1">
                <button
                  type="button"
                  onClick={() => setSelection(allSelected ? [] : rows.map((note) => note.id))}
                  className="grid size-4 place-items-center rounded border border-[var(--border-strong)] text-[var(--foreground-subtle)] hover:border-[var(--accent)]"
                  aria-label={allSelected ? 'Quitar selección' : 'Seleccionar todas las notas'}
                >
                  {allSelected ? <CheckSquare className="size-3" /> : null}
                </button>
                <span className="text-[10px] uppercase tracking-wider text-[var(--foreground-subtle)]">Seleccionar todo</span>
              </div>
              {rows.map((note) => (
                <div
                  key={note.id}
                  className={cn(
                    'group flex items-start gap-2.5 rounded-md px-2 py-2 transition-colors hover:bg-[var(--surface-2)]',
                    selection.includes(note.id) && 'bg-[var(--surface-2)]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleSelection(note.id)}
                    className={cn(
                      'mt-0.5 grid size-4 shrink-0 place-items-center rounded border transition-colors',
                      selection.includes(note.id)
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'border-[var(--border-strong)] text-transparent opacity-0 group-hover:opacity-100',
                    )}
                    aria-label={`Seleccionar ${note.title}`}
                  >
                    <CheckSquare className="size-2.5" />
                  </button>

                  <Link to={`/notes/${note.id}`} className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {note.is_favorite ? <Star className="size-3 shrink-0 text-[var(--warning)]" /> : null}
                      <span className="truncate text-[12.5px] font-medium text-[var(--foreground)]">{note.title}</span>
                      {note.backlink_count > 0 ? (
                        <Badge variant="outline" className="shrink-0">
                          {note.backlink_count} enlace{note.backlink_count === 1 ? '' : 's'} de vuelta
                        </Badge>
                      ) : null}
                    </div>
                    <p className="truncate text-[11px] text-[var(--foreground-subtle)]">
                      {truncate(note.content, 140) || 'Nota vacía'}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {note.tags.slice(0, 4).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            setParam('tag', item);
                          }}
                          className="rounded-xs bg-[var(--surface-3)] px-1 py-px text-[10px] text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                        >
                          #{item}
                        </button>
                      ))}
                      <span className="text-[10px] text-[var(--foreground-subtle)]">
                        {relativeTime(note.updated_at)}
                      </span>
                    </div>
                  </Link>

                  <Menu>
                    <MenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        aria-label={`Acciones de ${note.title}`}
                      >
                        <MoreHorizontal className="size-3.5" />
                      </Button>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem icon={NotebookPen} onSelect={() => navigate(`/notes/${note.id}`)}>
                        Abrir
                      </MenuItem>
                      <MenuItem
                        icon={Star}
                        onSelect={() =>
                          mutations.favorite.mutate(
                            { id: note.id, favorite: !note.is_favorite },
                            { onError: (error) => toast.error(error.message) },
                          )
                        }
                      >
                        {note.is_favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                      </MenuItem>
                      <MenuItem
                        icon={Copy}
                        onSelect={() =>
                          mutations.duplicate.mutate(note.id, {
                            onSuccess: (id) => navigate(`/notes/${id}`),
                            onError: (error) => toast.error(error.message),
                          })
                        }
                      >
                        Duplicar
                      </MenuItem>
                      <MenuItem
                        icon={Archive}
                        onSelect={() =>
                          mutations.archive.mutate(
                            { id: note.id, archived: !archived },
                            {
                              onSuccess: () => toast.success(archived ? 'Nota restaurada.' : 'Nota archivada.'),
                              onError: (error) => toast.error(error.message),
                            },
                          )
                        }
                      >
                        {archived ? 'Restaurar' : 'Archivar'}
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem icon={Trash2} destructive onSelect={() => setDeleteTarget(note)}>
                        Eliminar
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
        title={`¿Eliminar «${deleteTarget?.title ?? ''}»?`}
        description="Esto elimina la nota y sus enlaces de forma permanente. Archívala si puede que la necesites más adelante."
        onConfirm={() => {
          if (!deleteTarget) return;
          mutations.remove.mutate(deleteTarget.id, {
            onSuccess: () => {
              setDeleteTarget(null);
              toast.success('Nota eliminada.');
            },
            onError: (error) => toast.error(error.message),
          });
        }}
        busy={mutations.remove.isPending}
      />

      <ConfirmDialog
        open={bulkConfirm}
        onOpenChange={setBulkConfirm}
        title={`¿Eliminar ${selection.length} notas?`}
        description="Esto no se puede deshacer. Las notas y sus enlaces se eliminan de la base de datos."
        onConfirm={() => {
          mutations.removeMany.mutate(selection, {
            onSuccess: () => {
              toast.success(`${selection.length} notas eliminadas.`);
              setSelection([]);
              setBulkConfirm(false);
            },
            onError: (error) => toast.error(error.message),
          });
        }}
        busy={mutations.removeMany.isPending}
      />

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent size="sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Mover {selection.length} nota{selection.length === 1 ? '' : 's'}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Select value={moveTarget} onValueChange={setMoveTarget}>
              <SelectTrigger>
                <SelectValue placeholder="Elige una carpeta" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__root">Sin carpeta</SelectItem>
                {(folders.data ?? []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setMoveOpen(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={!moveTarget || mutations.moveMany.isPending}
              onClick={() =>
                mutations.moveMany.mutate(
                  { ids: selection, folderId: moveTarget === '__root' ? null : moveTarget },
                  {
                    onSuccess: () => {
                      toast.success('Notas movidas.');
                      setSelection([]);
                      setMoveOpen(false);
                      setMoveTarget('');
                    },
                    onError: (error) => toast.error(error.message),
                  },
                )
              }
            >
              Mover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FilterButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[12px] transition-colors',
        active
          ? 'bg-[var(--surface-3)] text-[var(--foreground)]'
          : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]',
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  );
}
