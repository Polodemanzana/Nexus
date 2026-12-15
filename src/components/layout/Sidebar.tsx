import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  Bot,
  Brain,
  Boxes,
  ChevronsLeft,
  ChevronsRight,
  FolderKanban,
  LayoutDashboard,
  Network,
  NotebookPen,
  Orbit,
  Server,
  Settings,
  SquareLibrary,
  Terminal,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { useAiStatus } from '@/hooks/useAi';
import { Tooltip } from '@/components/ui/tooltip';

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean };

const SECTIONS: { label: string; items: Item[] }[] = [
  {
    label: 'Espacio de trabajo',
    items: [
      { to: '/', label: 'Inicio', icon: LayoutDashboard, end: true },
      { to: '/notes', label: 'Notas', icon: NotebookPen },
      { to: '/projects', label: 'Proyectos', icon: FolderKanban },
      { to: '/vault', label: 'Bóveda técnica', icon: Terminal },
      { to: '/resources', label: 'Recursos', icon: SquareLibrary },
    ],
  },
  {
    label: 'Explorar',
    items: [
      { to: '/animus', label: 'Animus', icon: Activity },
      { to: '/infra', label: 'Infraestructura', icon: Server },
      { to: '/universe', label: 'Universo', icon: Orbit },
      { to: '/graph', label: 'Grafo', icon: Network },
      { to: '/memory', label: 'Memory Fragments', icon: Brain },
      { to: '/ai', label: 'NEXUS IA', icon: Bot },
    ],
  },
  {
    label: 'Biblioteca',
    items: [{ to: '/templates', label: 'Plantillas', icon: Boxes }],
  },
];

export function Sidebar() {
  const { preferences, update } = usePreferences();
  const collapsed = preferences.sidebarCollapsed;
  const location = useLocation();
  const ai = useAiStatus();

  const isActive = (item: Item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);

  const aiOnline = ai.data?.enabled && ai.data.provider !== 'none' && ai.data.providerReachable !== false;
  const aiLabel = !ai.data
    ? 'IA sin configurar'
    : !ai.data.enabled || ai.data.provider === 'none'
      ? 'IA desactivada'
      : ai.data.providerReachable === false
        ? 'Servidor de IA no disponible'
        : 'IA lista';

  return (
    <aside
      className={cn(
        'chrome sidebar-wood relative flex h-full shrink-0 flex-col border-r border-[var(--border)] transition-[width] duration-200',
        collapsed ? 'w-[60px]' : 'w-[232px]',
      )}
    >
      <div className="flex h-[52px] shrink-0 items-center gap-2.5 px-3.5">
        <div className="relative grid size-[27px] shrink-0 place-items-center rounded-[6px] border border-[color-mix(in_srgb,var(--accent)_80%,transparent)] bg-[image:linear-gradient(160deg,color-mix(in_srgb,var(--accent)_82%,white),var(--accent-strong))] shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_8px_18px_-10px_color-mix(in_srgb,var(--accent)_80%,transparent)]">
          <span className="font-[family-name:var(--font-display)] text-[15px] font-semibold leading-none text-[var(--accent-foreground)]">
            N
          </span>
        </div>
        {!collapsed ? (
          <div className="min-w-0 leading-none">
            <p className="font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.1em] text-[var(--foreground)]">
              NEXUS
            </p>
            <p className="mt-1 text-[8.5px] uppercase tracking-[0.18em] text-[var(--foreground-subtle)]">
              Biblioteca de conocimiento
            </p>
          </div>
        ) : null}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Navegación principal">
        {SECTIONS.map((section) => (
          <div key={section.label} className="mt-4 first:mt-1">
            {!collapsed ? (
              <p className="mb-1.5 px-2 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--foreground-subtle)]">
                {section.label}
              </p>
            ) : (
              <div className="mx-auto mb-2 h-px w-5 bg-[var(--border)]" />
            )}
            <div className="space-y-[2px]">
              {section.items.map((item) => {
                const active = isActive(item);
                const link = (
                  <NavLink
                    to={item.to}
                    data-active={active}
                    className={cn('nav-item', collapsed && 'justify-center px-0')}
                  >
                    {active ? (
                      <span className="absolute left-0 top-1/2 h-3.5 w-[2px] -translate-y-1/2 rounded-full bg-[var(--accent)]" />
                    ) : null}
                    <item.icon className="size-[15px] shrink-0" />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    {!collapsed && item.to === '/ai' ? (
                      <span
                        className={cn('ml-auto size-1.5 rounded-full', aiOnline ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]')}
                        aria-label={aiLabel}
                        title={aiLabel}
                      />
                    ) : null}
                  </NavLink>
                );
                return collapsed ? (
                  <Tooltip key={item.to} content={item.label} side="right">
                    <div>{link}</div>
                  </Tooltip>
                ) : (
                  <div key={item.to}>{link}</div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-[2px] border-t border-[var(--border)] px-2 py-2.5">
        <NavLink
          to="/settings"
          data-active={location.pathname.startsWith('/settings')}
          className={cn('nav-item', collapsed && 'justify-center px-0')}
        >
          <Settings className="size-[15px] shrink-0" />
          {!collapsed ? 'Configuración' : null}
        </NavLink>
        <button
          type="button"
          onClick={() => update({ sidebarCollapsed: !collapsed })}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-[6px] px-2 py-[6px] text-[11px] text-[var(--foreground-subtle)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--foreground-muted)]',
            collapsed && 'justify-center px-0',
          )}
          aria-label={collapsed ? 'Expandir la barra lateral' : 'Contraer la barra lateral'}
        >
          {collapsed ? <ChevronsRight className="size-3.5" /> : <ChevronsLeft className="size-3.5" />}
          {!collapsed ? 'Contraer' : null}
        </button>
        {!collapsed ? (
          <div className="mt-1 flex items-center gap-1.5 px-2 pt-2">
            <span className="size-1.5 rounded-full bg-[var(--success)]" />
            <p className="text-[9.5px] tracking-[0.02em] text-[var(--foreground-subtle)]">
              Local · datos en este equipo
            </p>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
