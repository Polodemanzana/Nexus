/**
 * Desktop integration. In the browser these helpers do nothing, so the same
 * build runs in both places. In the Tauri shell the window is served by the
 * local NEXUS service, so data access still goes through one HTTP API.
 */

export function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * The desktop shell registers a global shortcut that focuses the window and
 * emits `nexus-capture`. The listener opens the quick capture panel.
 */
export async function listenQuickCapture(handler: () => void): Promise<() => void> {
  if (!isDesktop()) return () => undefined;
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen('nexus-capture', () => handler());
    return () => unlisten();
  } catch {
    return () => undefined;
  }
}

/** Version string reported by the shell, when running inside Tauri. */
export async function desktopVersion(): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return null;
  }
}
