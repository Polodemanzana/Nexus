import * as React from 'react';
import { usePreferences } from '@/features/preferences/PreferencesContext';

export type EaglePhase = 'idle' | 'activating' | 'active' | 'deactivating';

export type EagleVisionModeLocal = 'connections' | 'discoveries' | 'anomalies' | 'memories' | 'objectives';

interface EagleVisionContextValue {
  active: boolean;
  phase: EaglePhase;
  mode: EagleVisionModeLocal;
  setMode: (mode: EagleVisionModeLocal) => void;
  toggle: () => void;
  activate: () => void;
  deactivate: () => void;
  reducedMotion: boolean;
  selectedItem: string | null;
  setSelectedItem: (id: string | null) => void;
}

const EagleVisionContext = React.createContext<EagleVisionContextValue | null>(null);

const DEFAULT_SHORTCUT = 'mod+shift+e';

function parseShortcut(shortcut: string): { mod: boolean; shift: boolean; key: string } {
  const parts = shortcut.toLowerCase().split('+').map((p) => p.trim());
  return {
    mod: parts.includes('mod') || parts.includes('ctrl') || parts.includes('meta'),
    shift: parts.includes('shift'),
    key: parts.filter((p) => !['mod', 'ctrl', 'meta', 'shift'].includes(p))[0] ?? 'e',
  };
}

export function EagleVisionProvider({ children }: { children: React.ReactNode }) {
  const { preferences } = usePreferences();
  const [active, setActive] = React.useState(false);
  const [phase, setPhase] = React.useState<EaglePhase>('idle');
  const [mode, setMode] = React.useState<EagleVisionModeLocal>('connections');
  const [selectedItem, setSelectedItem] = React.useState<string | null>(null);
  const timers = React.useRef<number[]>([]);

  const reducedMotion = React.useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }, []);

  const clearTimers = React.useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  }, []);

  const activate = React.useCallback(() => {
    clearTimers();
    setActive(true);
    setPhase('activating');
    if (reducedMotion) {
      const t = window.setTimeout(() => setPhase('active'), 120);
      timers.current.push(t);
      return;
    }
    // Cinematic sequence ~1.8s total.
    const t1 = window.setTimeout(() => setPhase('active'), 1800);
    timers.current.push(t1);
  }, [clearTimers, reducedMotion]);

  const deactivate = React.useCallback(() => {
    clearTimers();
    setPhase('deactivating');
    const delay = reducedMotion ? 120 : 900;
    const t = window.setTimeout(() => {
      setActive(false);
      setPhase('idle');
      setSelectedItem(null);
    }, delay);
    timers.current.push(t);
  }, [clearTimers, reducedMotion]);

  const toggle = React.useCallback(() => {
    if (phase === 'activating' || phase === 'deactivating') {
      // Allow interrupt: cancel and flip.
      clearTimers();
      if (active) {
        setActive(false);
        setPhase('idle');
        setSelectedItem(null);
      } else {
        setActive(true);
        setPhase('active');
      }
      return;
    }
    if (active) deactivate();
    else activate();
  }, [active, phase, activate, deactivate, clearTimers]);

  // Keyboard shortcut (configurable via preferences.eagleVisionShortcut if present).
  const shortcut = (preferences as { eagleVisionShortcut?: string }).eagleVisionShortcut ?? DEFAULT_SHORTCUT;
  React.useEffect(() => {
    const parsed = parseShortcut(shortcut);
    const handler = (event: KeyboardEvent) => {
      const modOk = parsed.mod ? event.ctrlKey || event.metaKey : true;
      const shiftOk = parsed.shift ? event.shiftKey : !event.shiftKey;
      if (!modOk || !shiftOk) return;
      if (event.key.toLowerCase() !== parsed.key) return;
      // Avoid hijacking inputs.
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [shortcut, toggle]);

  const value = React.useMemo<EagleVisionContextValue>(
    () => ({
      active,
      phase,
      mode,
      setMode,
      toggle,
      activate,
      deactivate,
      reducedMotion,
      selectedItem,
      setSelectedItem,
    }),
    [active, phase, mode, toggle, activate, deactivate, reducedMotion, selectedItem],
  );

  return <EagleVisionContext.Provider value={value}>{children}</EagleVisionContext.Provider>;
}

export function useEagleVision(): EagleVisionContextValue {
  const context = React.useContext(EagleVisionContext);
  if (!context) throw new Error('useEagleVision must be used inside EagleVisionProvider.');
  return context;
}
