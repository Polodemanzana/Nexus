import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Boxes,
  FilePlus2,
  FolderKanban,
  Network,
  NotebookPen,
  Orbit,
  Search,
  Settings,
  SquareLibrary,
  Terminal,
  Zap,
} from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/card';
import { useUi } from '@/features/ui/UiContext';
import { useGlobalSearch } from '@/hooks/useWorkspace';
import { useNoteMutations, useNotes } from '@/hooks/useNotes';
import { cn, relativeTime } from '@/lib/utils';
import type { SearchHit } from '@/types';
import { toast } from 'sonner';

interface Row {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

const PAGES = [
  { to: '/', label: 'Inicio', icon: NotebookPen },
  { to: '/notes', label: 'Base de conocimiento', icon: NotebookPen },
  { to: '/vault', label: 'Bóveda técnica', icon: Terminal },
  { to: '/projects', label: 'Proyectos', icon: FolderKanban },
  { to: '/universe', label: 'Universo del conocimiento', icon: Orbit },
  { to: '/graph', label: 'Grafo de conocimiento', icon: Network },
  { to: '/resources', label: 'Recursos', icon: SquareLibrary },
  { to: '/ai', label: 'NEXUS IA', icon: Bot },
  { to: '/templates', label: 'Plantillas', icon: Boxes },
  { to: '/settings', label: 'Configuración', icon: Settings },
];

export function CommandPalette() {
  const { panel, closePanel, openCapture } = useUi();
  const open = panel === 'palette';
  const [term, setTerm] = React.useState('');
  const [index, setIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const search = useGlobalSearch(term);
  const recent = useNotes({ limit: 5, sort: 'updated' });
  const createNote = useNoteMutations().create;

  React.useEffect(() => {
    if (open) {
      setTerm('');
      setIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const go = React.useCallback(
    (to: string) => {
      closePanel();
      navigate(to);
    },
    [closePanel, navigate],
  );

  const rows = React.useMemo<Row[]>(() => {
    const list: Row[] = [];
    const addHit = (hit: SearchHit) => {
      const label = hit.title || 'Sin título';
      switch (hit.kind) {
        case 'note':
          list.push({ id: `note:${hit.entity_id}`, group: 'Notas', label, hint: hit.excerpt, icon: NotebookPen, run: () => go(`/notes/${hit.entity_id}`) });
          break;
        case 'project':
          list.push({ id: `project:${hit.entity_id}`, group: 'Proyectos', label, hint: hit.excerpt, icon: FolderKanban, run: () => go(`/projects/${hit.entity_id}`) });
          break;
        case 'resource':
          list.push({ id: `resource:${hit.entity_id}`, group: 'Recursos', label, hint: hit.excerpt, icon: SquareLibrary, run: () => go(`/resources?focus=${hit.entity_id}`) });
          break;
        case 'snippet':
          list.push({ id: `snippet:${hit.entity_id}`, group: 'Bóveda técnica', label, hint: hit.excerpt, icon: Terminal, run: () => go(`/vault?focus=${hit.entity_id}`) });
          break;
        case 'tag':
          list.push({ id: `tag:${hit.entity_id}`, group: 'Etiquetas', label: `#${hit.title}`, icon: Terminal, run: () => go(`/notes?tag=${encodeURIComponent(hit.title)}`) });
          break;
        case 'folder':
          list.push({ id: `folder:${hit.entity_id}`, group: 'Carpetas', label: hit.title, icon: Boxes, run: () => go(`/notes?folder=${hit.entity_id}`) });
          break;
      }
    };

    if (term.trim().length >= 2 && search.data) {
      [...search.data.notes, ...search.data.projects, ...search.data.snippets, ...search.data.resources, ...search.data.tags, ...search.data.folders].forEach(addHit);
      return list;
    }

    list.push(
      {
        id: 'action:new-note',
        group: 'Acciones',
        label: 'Crear una nota nueva',
        hint: 'Abre el panel de captura',
        icon: FilePlus2,
        run: () => {
          closePanel();
          openCapture();
        },
      },
      {
        id: 'action:capture',
        group: 'Acciones',
        label: 'Captura rápida',
        hint: 'Idea, comando, enlace, tarea…',
        icon: Zap,
        run: () => {
          closePanel();
          openCapture();
        },
      },
    );

    for (const page of PAGES) {
      list.push({
        id: `page:${page.to}`,
        group: 'Ir a',
        label: page.label,
        icon: page.icon,
        run: () => go(page.to),
      });
    }

    for (const note of recent.data ?? []) {
      list.push({
        id: `recent:${note.id}`,
        group: 'Notas recientes',
        label: note.title,
        hint: relativeTime(note.updated_at),
        icon: NotebookPen,
        run: () => go(`/notes/${note.id}`),
      });
    }

    return list;
  }, [term, search.data, recent.data, go, closePanel, openCapture]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) {
      const list = map.get(row.group) ?? [];
      list.push(row);
      map.set(row.group, list);
    }
    return [...map.entries()];
  }, [rows]);

  const flat = React.useMemo(() => grouped.flatMap(([, items]) => items), [grouped]);

  React.useEffect(() => {
    setIndex(0);
  }, [term]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIndex((current) => Math.min(current + 1, flat.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = flat[index];
      if (row) row.run();
    } else if (event.key === 'Escape') {
      closePanel();
    }
  };

  React.useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-row-index="${index}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  let cursor = -1;

  return (
    <Dialog open={open} onOpenChange={(value) => (value ? undefined : closePanel())}>
      <DialogContent
        size="lg"
        className="top-[15%] max-h-[70vh] max-w-[640px] translate-y-0 rounded-[16px] border-[var(--border-strong)] p-0"
        aria-describedby={undefined}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <Search className="size-4 text-[var(--accent)]" />
          <input
            ref={inputRef}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Busca en toda la biblioteca o escribe un comando…"
            className="h-6 w-full bg-transparent text-[14px] text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:outline-none"
            spellCheck={false}
            aria-label="Búsqueda global"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div ref={listRef} className="scroll-thin max-h-[52vh] overflow-y-auto p-2">
          {search.isFetching && term.trim().length >= 2 ? (
            <p className="px-2 py-1.5 text-[11px] text-[var(--foreground-subtle)]">Buscando…</p>
          ) : null}

          {term.trim().length >= 2 && flat.length === 0 && !search.isFetching ? (
            <div className="px-3 py-6 text-center">
              <p className="text-xs text-[var(--foreground-muted)]">
                Nada coincide con «{term.trim()}».
              </p>
              <button
                type="button"
                className="mt-2 text-xs font-medium text-[var(--accent)] hover:underline"
                onClick={() => {
                  createNote.mutate({ title: term.trim(), content: `# ${term.trim()}\n\n` }, {
                    onSuccess: (id) => {
                      closePanel();
                      navigate(`/notes/${id}`);
                    },
                    onError: (error) => toast.error(error.message),
                  });
                }}
              >
                Crear una nota titulada «{term.trim()}»
              </button>
            </div>
          ) : null}

          {grouped.map(([group, items]) => (
            <div key={group} className="mb-1">
              <p className="px-2 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.13em] text-[var(--foreground-subtle)]">
                {group}
              </p>
              {items.map((row) => {
                cursor += 1;
                const active = cursor === index;
                return (
                  <button
                    key={row.id}
                    data-row-index={cursor}
                    type="button"
                    onMouseEnter={() => setIndex(cursor)}
                    onClick={row.run}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-[7px] text-left transition-colors',
                      active ? 'bg-[var(--surface-3)]' : 'hover:bg-[var(--surface-2)]',
                    )}
                  >
                    <row.icon className="size-3.5 shrink-0 text-[var(--foreground-subtle)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] text-[var(--foreground)]">{row.label}</span>
                      {row.hint ? (
                        <span className="block truncate text-[10.5px] text-[var(--foreground-subtle)]">
                          {row.hint.replace(/<\/?mark>/g, '')}
                        </span>
                      ) : null}
                    </span>
                    {active ? <ArrowRight className="size-3 text-[var(--foreground-subtle)]" /> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-4 py-2 text-[9.5px] text-[var(--foreground-subtle)]">
          <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> mover</span>
          <span className="flex items-center gap-1"><Kbd>↵</Kbd> abrir</span>
          <span className="ml-auto">Búsqueda SQLite FTS5</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
