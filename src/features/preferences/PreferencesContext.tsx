import * as React from 'react';

export interface Preferences {
  theme: 'dark' | 'light' | 'system';
  density: 'comfortable' | 'compact';
  editorMode: 'edit' | 'split' | 'preview';
  sidebarCollapsed: boolean;
  notesSort: 'updated' | 'created' | 'title' | 'words';
  eagleVisionShortcut: string;
  dashboard: {
    showRecentNotes: boolean;
    showActivity: boolean;
    showFavorites: boolean;
    showProjects: boolean;
    showUnorganized: boolean;
    compact: boolean;
  };
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  density: 'comfortable',
  editorMode: 'split',
  sidebarCollapsed: false,
  notesSort: 'updated',
  eagleVisionShortcut: 'mod+shift+e',
  dashboard: {
    showRecentNotes: true,
    showActivity: true,
    showFavorites: true,
    showProjects: true,
    showUnorganized: true,
    compact: false,
  },
};

const STORAGE_KEY = 'nexus.preferences.v1';

function read(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      dashboard: { ...DEFAULT_PREFERENCES.dashboard, ...(parsed.dashboard ?? {}) },
      eagleVisionShortcut: parsed.eagleVisionShortcut ?? DEFAULT_PREFERENCES.eagleVisionShortcut,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function applyTheme(theme: Preferences['theme']): void {
  const root = document.documentElement;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  const dark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
}

interface PreferencesContextValue {
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
  toggleTheme: () => void;
}

const PreferencesContext = React.createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = React.useState<Preferences>(() => read());

  React.useEffect(() => {
    applyTheme(preferences.theme);
  }, [preferences.theme]);

  const update = React.useCallback((patch: Partial<Preferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...patch, dashboard: { ...current.dashboard, ...(patch.dashboard ?? {}) } };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage may be disabled: preferences stay in memory */
      }
      return next;
    });
  }, []);

  const toggleTheme = React.useCallback(() => {
    setPreferences((current) => {
      const next: Preferences = { ...current, theme: current.theme === 'dark' ? 'light' : 'dark' };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const value = React.useMemo(() => ({ preferences, update, toggleTheme }), [preferences, update, toggleTheme]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = React.useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider.');
  return context;
}
