import { ChevronRight, Eye, Moon, Plus, Search, Sun, Zap } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useNoteMutations } from '@/hooks/useNotes';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { useUi } from '@/features/ui/UiContext';
import { useEagleVision } from '@/features/eagleVision/EagleVisionContext';
import { modifierKey } from '@/lib/utils';

const TITLES: { match: RegExp; section: string; title: string }[] = [
  { match: /^\/$/, section: 'Espacio', title: 'Inicio' },
  { match: /^\/notes\/[^/]+$/, section: 'Espacio', title: 'Nota' },
  { match: /^\/notes/, section: 'Espacio', title: 'Notas' },
  { match: /^\/vault/, section: 'Espacio', title: 'Bóveda técnica' },
  { match: /^\/projects\/[^/]+$/, section: 'Espacio', title: 'Proyecto' },
  { match: /^\/projects/, section: 'Espacio', title: 'Proyectos' },
  { match: /^\/resources/, section: 'Espacio', title: 'Recursos' },
  { match: /^\/universe/, section: 'Explorar', title: 'Universo' },
  { match: /^\/graph/, section: 'Explorar', title: 'Grafo' },
  { match: /^\/ai/, section: 'Explorar', title: 'NEXUS IA' },
  { match: /^\/templates/, section: 'Biblioteca', title: 'Plantillas' },
  { match: /^\/settings/, section: 'Sistema', title: 'Configuración' },
];

export function Topbar() {
  const { preferences, toggleTheme } = usePreferences();
  const { openPalette, openCapture } = useUi();
  const eagle = useEagleVision();
  const location = useLocation();
  const navigate = useNavigate();
  const createNote = useNoteMutations().create;
  const newNote = () =>
    createNote.mutate(
      { title: 'Nota sin título', content: '' },
      {
        onSuccess: (id) => navigate(`/notes/${id}`),
        onError: (error) => toast.error(error.message),
      },
    );
  const entry = TITLES.find((item) => item.match.test(location.pathname)) ?? {
    section: 'NEXUS',
    title: 'Espacio de trabajo',
  };
  const onNotePage = /^\/notes\/[^/]+$/.test(location.pathname);

  return (
    <header className="chrome relative z-20 flex h-[52px] shrink-0 items-center gap-3 border-b border-[var(--border)] px-4 shadow-[0_1px_0_var(--brass-line)]">
      <div className="hidden min-w-0 items-center gap-1.5 md:flex">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">
          {entry.section}
        </span>
        <ChevronRight className="size-3 text-[var(--foreground-subtle)]/60" />
        <span className="truncate text-[12px] font-medium text-[var(--foreground)]">{entry.title}</span>
      </div>

      <button
        type="button"
        onClick={openPalette}
        className="group ml-auto flex h-[30px] w-full max-w-[380px] items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)]/70 px-2.5 text-left text-[11.5px] text-[var(--foreground-subtle)] transition-[border-color,background-color,color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground-muted)] md:ml-4"
      >
        <Search className="size-3.5" />
        <span className="truncate">Buscar o ejecutar un comando</span>
        <span className="ml-auto flex items-center gap-0.5">
          <Kbd>{modifierKey()}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-0.5 md:ml-0">
        <Tooltip content={`Captura rápida · ${modifierKey()} ⇧ K`}>
          <Button variant="ghost" size="icon-sm" onClick={openCapture} aria-label="Captura rápida">
            <Zap />
          </Button>
        </Tooltip>
        <Tooltip content="Eagle Vision · percepción del Animus">
          <Button
            variant={eagle.active ? 'secondary' : 'ghost'}
            size="icon-sm"
            onClick={eagle.toggle}
            aria-label="Activar Eagle Vision"
            aria-pressed={eagle.active}
          >
            <Eye />
          </Button>
        </Tooltip>
        <Tooltip content={onNotePage ? 'Nueva nota' : 'Nueva nota'}>
          <Button variant="ghost" size="icon-sm" onClick={newNote} aria-label="Nueva nota">
            <Plus />
          </Button>
        </Tooltip>
        <div className="mx-1 h-4 w-px bg-[var(--border)]" />
        <Tooltip
          content={
            preferences.theme === 'dark' ? 'Cambiar a Biblioteca natural' : 'Cambiar a Biblioteca nocturna'
          }
        >
          <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label="Cambiar de tema">
            {preferences.theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
