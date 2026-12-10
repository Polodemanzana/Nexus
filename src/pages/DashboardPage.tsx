import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CalendarDays,
  FolderKanban,
  Inbox,
  NotebookPen,
  Orbit,
  PencilLine,
  Settings2,
  Sparkles,
  SquareLibrary,
  Star,
  Terminal,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton } from '@/components/ui/card';
import { Menu, MenuCheckboxItem, MenuContent, MenuLabel, MenuTrigger } from '@/components/ui/menu';
import { EmptyState, ErrorState } from '@/components/common';
import { AnimusPanel } from '@/features/animus/AnimusPanel';
import { CompanionCard } from '@/features/companion/CompanionCard';
import { useDashboard } from '@/hooks/useWorkspace';
import { useNoteMutations } from '@/hooks/useNotes';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { useUi } from '@/features/ui/UiContext';
import { cn, relativeTime, truncate } from '@/lib/utils';
import { toast } from 'sonner';

const ACTIVITY_VERBS: Record<string, string> = {
  created: 'creó',
  updated: 'actualizó',
  renamed: 'renombró',
  archived: 'archivó',
  restored: 'restauró',
  deleted: 'eliminó',
  saved: 'guardó',
  restore: 'restauró la biblioteca desde una copia de seguridad',
  export: 'exportó la biblioteca',
};

const STATUS_LABELS: Record<string, string> = {
  planning: 'Planificación',
  in_progress: 'En curso',
  on_hold: 'En pausa',
  completed: 'Completado',
  archived: 'Archivado',
};

const STATUS_DOT: Record<string, string> = {
  planning: 'bg-[var(--foreground-subtle)]',
  in_progress: 'bg-[var(--accent)]',
  on_hold: 'bg-[var(--warning)]',
  completed: 'bg-[var(--success)]',
  archived: 'bg-[var(--border-strong)]',
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return 'Trabajando hasta tarde';
  if (hour < 12) return 'Buenos días';
  if (hour < 18) return 'Buenas tardes';
  return 'Buenas noches';
}

export function DashboardPage() {
  const dashboard = useDashboard();
  const { preferences, update } = usePreferences();
  const { openCapture } = useUi();
  const navigate = useNavigate();
  const createNote = useNoteMutations().create;
  const prefs = preferences.dashboard;

  const newNote = () => {
    createNote.mutate(
      { title: 'Nota sin título', content: '' },
      {
        onSuccess: (id) => navigate(`/notes/${id}`),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  // Todos los hooks van antes de cualquier return: si el orden cambia entre
  // renders, React desmonta la interfaz entera y la ventana queda vacía.
  const today = React.useMemo(
    () =>
      new Date().toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    [],
  );

  if (dashboard.isError) {
    return (
      <div className="page">
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      </div>
    );
  }

  const data = dashboard.data;

  return (
    <div className="page page-wide">
      {/* Hero ------------------------------------------------------------- */}
      <section className="hero-wood relative overflow-hidden rounded-[14px] border border-[var(--border-strong)] shadow-[var(--elevation-1),inset_0_1px_0_var(--brass-line)]">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-30" aria-hidden="true" />
        <div className="relative grid gap-8 p-7 lg:grid-cols-[1fr_auto] lg:items-end lg:p-8">
          <div className="min-w-0">
            <p className="eyebrow">
              <CalendarDays className="size-3" />
              {today}
            </p>
            <h1 className="display mt-3 text-[33px] leading-[1.08] text-[var(--foreground)]">
              {greeting()}.
              <span className="text-[var(--foreground-muted)]"> Tu conocimiento está aquí.</span>
            </h1>
            <p className="page-lede mt-2.5 max-w-[56ch]">
              {data
                ? `${data.totals.notes} notas, ${data.totals.projects} proyectos y ${data.totals.snippets} entradas de la bóveda, guardados en local. ${data.totals.inbox > 0 ? `${data.totals.inbox} captura${data.totals.inbox === 1 ? '' : 's'} siguen en la bandeja.` : 'La bandeja está vacía.'}`
                : 'Cargando tu espacio de trabajo…'}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button onClick={newNote}>
                <PencilLine />
                Nueva nota
              </Button>
              <Button variant="secondary" onClick={openCapture}>
                <Zap />
                Captura rápida
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Personalizar Inicio">
                    <Settings2 />
                  </Button>
                </MenuTrigger>
                <MenuContent>
                  <MenuLabel>Mostrar en Inicio</MenuLabel>
                  <MenuCheckboxItem
                    checked={prefs.showRecentNotes}
                    onCheckedChange={(value) => update({ dashboard: { ...prefs, showRecentNotes: value } })}
                  >
                    Notas recientes
                  </MenuCheckboxItem>
                  <MenuCheckboxItem
                    checked={prefs.showActivity}
                    onCheckedChange={(value) => update({ dashboard: { ...prefs, showActivity: value } })}
                  >
                    Actividad reciente
                  </MenuCheckboxItem>
                  <MenuCheckboxItem
                    checked={prefs.showFavorites}
                    onCheckedChange={(value) => update({ dashboard: { ...prefs, showFavorites: value } })}
                  >
                    Favoritos
                  </MenuCheckboxItem>
                  <MenuCheckboxItem
                    checked={prefs.showProjects}
                    onCheckedChange={(value) => update({ dashboard: { ...prefs, showProjects: value } })}
                  >
                    Proyectos
                  </MenuCheckboxItem>
                  <MenuCheckboxItem
                    checked={prefs.showUnorganized}
                    onCheckedChange={(value) => update({ dashboard: { ...prefs, showUnorganized: value } })}
                  >
                    Por organizar
                  </MenuCheckboxItem>
                </MenuContent>
              </Menu>
            </div>
          </div>

          {/* The Universe is the signature screen: give it a portal here. */}
          <Link
            to="/universe"
            className="group relative hidden w-[268px] shrink-0 overflow-hidden rounded-[10px] border border-[var(--border-strong)] bg-[color-mix(in_srgb,var(--surface-2)_72%,transparent)] p-4 shadow-[inset_0_1px_0_var(--brass-line)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] lg:block"
          >
            <svg viewBox="0 0 200 90" className="mb-3 h-[86px] w-full" aria-hidden="true">
              <defs>
                <radialGradient id="portal-glow">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.5" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="100" cy="46" r="44" fill="url(#portal-glow)" />
              <g stroke="var(--accent)" strokeOpacity="0.35" strokeWidth="0.8" fill="none">
                <path d="M38 60 Q74 22 110 34" />
                <path d="M110 34 Q146 42 166 26" />
                <path d="M110 34 Q118 62 148 68" />
                <path d="M70 72 Q92 56 110 34" />
              </g>
              <g fill="var(--accent)">
                <circle cx="110" cy="34" r="4.2" />
                <circle cx="38" cy="60" r="2.6" opacity="0.85" />
                <circle cx="166" cy="26" r="3" opacity="0.8" />
                <circle cx="148" cy="68" r="2.4" opacity="0.75" />
                <circle cx="70" cy="72" r="2.2" opacity="0.7" />
                <circle cx="84" cy="18" r="1.8" opacity="0.55" />
                <circle cx="132" cy="16" r="1.6" opacity="0.5" />
              </g>
            </svg>
            <div className="flex items-center gap-1.5">
              <Orbit className="size-3.5 text-[var(--accent)]" />
              <span className="text-[12px] font-medium text-[var(--foreground)]">Universo del conocimiento</span>
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">
              Explora cada nota, proyecto y concepto como un único espacio conectado.
            </p>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
              Entrar
              <ArrowRight className="size-3 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </Link>
        </div>

        {/* Knowledge strip: one line of real numbers, not four cards. */}
        <div className="relative flex flex-wrap items-stretch divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_45%,transparent)]">
          <StripItem label="Notas" value={data?.totals.notes} icon={NotebookPen} to="/notes" />
          <StripItem label="Proyectos" value={data?.totals.projects} icon={FolderKanban} to="/projects" />
          <StripItem label="Recursos" value={data?.totals.resources} icon={SquareLibrary} to="/resources" />
          <StripItem label="Bóveda" value={data?.totals.snippets} icon={Terminal} to="/vault" />
          <StripItem label="Etiquetas" value={data?.totals.tags} icon={Sparkles} to="/notes" />
          <StripItem label="Bandeja" value={data?.totals.inbox} icon={Inbox} to="/notes" accent />
        </div>
      </section>

      {/* Animus synchronisation and the companion: both read live data. */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.45fr_1fr]">
        <AnimusPanel />
        <CompanionCard />
      </div>

      {dashboard.isPending || !data ? (
        <div className="mt-5 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Skeleton className="h-[320px]" />
          <Skeleton className="h-[320px]" />
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            {prefs.showRecentNotes ? (
              <Panel
                title="Notas recientes"
                icon={NotebookPen}
                action={
                  <Link to="/notes" className="text-[10.5px] text-[var(--foreground-subtle)] transition-colors hover:text-[var(--foreground)]">
                    Todas las notas →
                  </Link>
                }
              >
                {data.recentNotes.length === 0 ? (
                  <div className="pb-4">
                    <EmptyState
                      icon={NotebookPen}
                      title="Aún no hay notas"
                      description="Crea tu primera nota o captura una idea. Todo se queda en este equipo."
                      action={
                        <Button size="sm" onClick={newNote}>
                          Crear una nota
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <div className="-mx-1 pb-2">
                    {data.recentNotes.map((note) => (
                      <Link
                        key={note.id}
                        to={`/notes/${note.id}`}
                        className="group flex items-center gap-3 rounded-[7px] px-2 py-[7px] transition-colors hover:bg-[var(--surface-2)]"
                      >
                        <span className="grid size-7 shrink-0 place-items-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground-subtle)]">
                          {note.is_favorite ? (
                            <Star className="size-3 text-[var(--warning)]" />
                          ) : (
                            <NotebookPen className="size-3" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-medium text-[var(--foreground)]">
                            {note.title}
                          </span>
                          <span className="block truncate text-[10.5px] text-[var(--foreground-subtle)]">
                            {truncate(note.content, 96) || 'Nota vacía'}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] text-[var(--foreground-subtle)]">
                          {relativeTime(note.updated_at)}
                        </span>
                        <ArrowUpRight className="size-3 shrink-0 text-[var(--foreground-subtle)] opacity-0 transition-opacity group-hover:opacity-100" />
                      </Link>
                    ))}
                  </div>
                )}
              </Panel>
            ) : null}

            {prefs.showActivity ? (
              <Panel title="Actividad" icon={Sparkles} action={<span className="meta">Este equipo</span>}>
                {data.recentActivity.length === 0 ? (
                  <p className="pb-6 pt-2 text-[11px] text-[var(--foreground-subtle)]">
                    La actividad aparecerá aquí mientras trabajas.
                  </p>
                ) : (
                  <ol className="relative space-y-0 pb-2">
                    <span className="absolute bottom-3 left-[3px] top-2 w-px bg-[var(--border)]" aria-hidden="true" />
                    {data.recentActivity.slice(0, 9).map((entry) => (
                      <li key={entry.id} className="relative flex gap-3 py-[6px] pl-4">
                        <span className="absolute left-0 top-[13px] size-[7px] rounded-full border border-[var(--surface)] bg-[var(--border-strong)]" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11.5px] leading-snug text-[var(--foreground-muted)]">
                            <Link
                              to={
                                entry.entity_type === 'note'
                                  ? `/notes/${entry.entity_id}`
                                  : entry.entity_type === 'project'
                                    ? `/projects/${entry.entity_id}`
                                    : entry.entity_type === 'resource'
                                      ? '/resources'
                                      : entry.entity_type === 'snippet'
                                        ? '/vault'
                                        : '/notes'
                              }
                              className="font-medium text-[var(--foreground)] hover:text-[var(--accent)]"
                            >
                              {entry.title}
                            </Link>{' '}
                            {ACTIVITY_VERBS[entry.action] ?? entry.action}
                          </p>
                          <p className="text-[9.5px] text-[var(--foreground-subtle)]">
                            {relativeTime(entry.created_at)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            ) : null}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {prefs.showUnorganized ? (
              <Panel
                title="Por organizar"
                icon={Inbox}
                count={data.unorganized.length}
                action={
                  <Link to="/notes" className="text-[10.5px] text-[var(--foreground-subtle)] hover:text-[var(--foreground)]">
                    Organizar →
                  </Link>
                }
              >
                {data.unorganized.length === 0 ? (
                  <p className="pb-6 pt-1 text-[11px] text-[var(--foreground-subtle)]">
                    Todas las notas tienen carpeta o etiqueta.
                  </p>
                ) : (
                  <ul className="-mx-1 space-y-px pb-2">
                    {data.unorganized.slice(0, 6).map((note) => (
                      <li key={note.id}>
                        <Link
                          to={`/notes/${note.id}`}
                          className="flex items-center gap-2 rounded-[6px] px-2 py-[6px] text-[11.5px] text-[var(--foreground)] transition-colors hover:bg-[var(--surface-2)]"
                        >
                          <span className="size-1.5 shrink-0 rounded-full bg-[var(--warning)]" />
                          <span className="truncate">{note.title}</span>
                          <span className="ml-auto shrink-0 text-[9.5px] text-[var(--foreground-subtle)]">
                            {relativeTime(note.updated_at)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}

            {prefs.showProjects ? (
              <Panel
                title="Proyectos activos"
                icon={FolderKanban}
                action={
                  <Link to="/projects" className="text-[10.5px] text-[var(--foreground-subtle)] hover:text-[var(--foreground)]">
                    Todos →
                  </Link>
                }
              >
                {data.recentProjects.length === 0 ? (
                  <p className="pb-6 pt-1 text-[11px] text-[var(--foreground-subtle)]">
                    Aún no hay proyectos. Crea uno para documentar tu trabajo.
                  </p>
                ) : (
                  <ul className="-mx-1 space-y-px pb-2">
                    {data.recentProjects.slice(0, 6).map((project) => (
                      <li key={project.id}>
                        <Link
                          to={`/projects/${project.id}`}
                          className="group flex items-center gap-2 rounded-[6px] px-2 py-[6px] transition-colors hover:bg-[var(--surface-2)]"
                        >
                          <span className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[project.status])} />
                          <span className="truncate text-[11.5px] text-[var(--foreground)]">{project.name}</span>
                          <span className="ml-auto shrink-0 text-[9.5px] text-[var(--foreground-subtle)]">
                            {STATUS_LABELS[project.status]}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}

            {prefs.showFavorites ? (
              <Panel
                title="Favoritos"
                icon={Star}
                count={data.totals.favorites}
                action={<span className="meta">Fijados</span>}
              >
                {data.favorites.length === 0 ? (
                  <p className="pb-6 pt-1 text-[11px] text-[var(--foreground-subtle)]">
                    Marca una nota con una estrella para tenerla a mano.
                  </p>
                ) : (
                  <ul className="-mx-1 space-y-px pb-2">
                    {data.favorites.slice(0, 6).map((note) => (
                      <li key={note.id}>
                        <Link
                          to={`/notes/${note.id}`}
                          className="flex items-center gap-2 rounded-[6px] px-2 py-[6px] text-[11.5px] text-[var(--foreground)] transition-colors hover:bg-[var(--surface-2)]"
                        >
                          <Star className="size-3 shrink-0 text-[var(--warning)]" />
                          <span className="truncate">{note.title}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}
          </div>

          {/* Shortcuts, in the shape of command rows. */}
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Shortcut icon={Zap} label="Captura rápida" hint="Idea, comando, enlace" onClick={openCapture} />
            <Shortcut icon={FolderKanban} label="Iniciar un proyecto" hint="Alcance, stack, decisiones" onClick={() => navigate('/projects?new=1')} />
            <Shortcut icon={Bot} label="Preguntar a NEXUS IA" hint="Respuestas de tus notas" onClick={() => navigate('/ai')} />
            <Shortcut icon={Orbit} label="Abrir el Universo" hint="Tu conocimiento como mapa" onClick={() => navigate('/universe')} />
          </div>
        </>
      )}
    </div>
  );
}

function Panel({
  title,
  icon: Icon,
  action,
  count,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Card className="flex min-h-0 flex-col px-3.5 pb-1 pt-3">
      <div className="mb-1 flex items-center gap-2">
        <Icon className="size-3.5 text-[var(--foreground-subtle)]" />
        <h2 className="text-[11.5px] font-medium tracking-[-0.005em] text-[var(--foreground)]">{title}</h2>
        {typeof count === 'number' && count > 0 ? (
          <Badge variant="default" className="px-1.5">
            {count}
          </Badge>
        ) : null}
        <div className="ml-auto">{action}</div>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </Card>
  );
}

function StripItem({
  label,
  value,
  icon: Icon,
  to,
  accent,
}: {
  label: string;
  value?: number;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
  accent?: boolean;
}) {
  return (
    <Link
      to={to}
      className="group flex min-w-[132px] flex-1 items-center gap-2.5 px-4 py-3 transition-colors hover:bg-[color-mix(in_srgb,var(--surface-2)_70%,transparent)]"
    >
      <Icon
        className={cn(
          'size-3.5 shrink-0 transition-colors',
          accent && (value ?? 0) > 0 ? 'text-[var(--warning)]' : 'text-[var(--foreground-subtle)]',
        )}
      />
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-none tabular-nums tracking-[-0.02em] text-[var(--foreground)]">
          {value ?? '—'}
        </p>
        <p className="mt-1 truncate text-[9.5px] uppercase tracking-[0.09em] text-[var(--foreground-subtle)]">
          {label}
        </p>
      </div>
    </Link>
  );
}

function Shortcut({
  icon: Icon,
  label,
  hint,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_70%,transparent)] px-3 py-2.5 text-left transition-[border-color,background-color] hover:border-[var(--border-strong)] hover:bg-[var(--surface)]"
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground-muted)] transition-colors group-hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] group-hover:text-[var(--accent)]">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[11.5px] font-medium text-[var(--foreground)]">{label}</span>
        <span className="block truncate text-[10px] text-[var(--foreground-subtle)]">{hint}</span>
      </span>
      <ArrowRight className="ml-auto size-3 shrink-0 text-[var(--foreground-subtle)] opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}
