import * as React from 'react';

type Panel = 'palette' | 'capture' | null;

interface UiContextValue {
  panel: Panel;
  openPalette: () => void;
  openCapture: () => void;
  closePanel: () => void;
}

const UiContext = React.createContext<UiContextValue | null>(null);

export function UiProvider({ children }: { children: React.ReactNode }) {
  const [panel, setPanel] = React.useState<Panel>(null);

  const openPalette = React.useCallback(() => setPanel('palette'), []);
  const openCapture = React.useCallback(() => setPanel('capture'), []);
  const closePanel = React.useCallback(() => setPanel(null), []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.ctrlKey || event.metaKey;
      if (meta && event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPanel('capture');
        return;
      }
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPanel('palette');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = React.useMemo(
    () => ({ panel, openPalette, openCapture, closePanel }),
    [panel, openPalette, openCapture, closePanel],
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi(): UiContextValue {
  const context = React.useContext(UiContext);
  if (!context) throw new Error('useUi must be used inside UiProvider.');
  return context;
}
