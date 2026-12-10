import * as React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { CommandPalette } from '@/components/CommandPalette';
import { QuickCapture } from '@/components/QuickCapture';
import { EagleVisionOverlay } from '@/features/eagleVision/EagleVisionOverlay';
import { useUi } from '@/features/ui/UiContext';
import { listenQuickCapture } from '@/services/desktop';

export function AppShell() {
  const { openCapture } = useUi();
  const location = useLocation();

  React.useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listenQuickCapture(openCapture).then((stop) => {
      unlisten = stop;
    });
    return () => unlisten?.();
  }, [openCapture]);

  return (
    <div className="app-bg flex h-screen w-full overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div key={location.pathname} className="page-enter h-full min-h-0">
            <Outlet />
          </div>
        </main>
      </div>
      <CommandPalette />
      <QuickCapture />
      <EagleVisionOverlay />
    </div>
  );
}
