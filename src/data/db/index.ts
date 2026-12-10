import type { DbClient } from './driver';
import { HttpDbClient } from './httpClient';
import { API_BASE } from '@/services/api';

let client: DbClient | null = null;

/**
 * The app has a single data path: the local NEXUS API on loopback.
 * In the browser the page and the API share an origin. In the desktop window
 * the page comes from the Tauri scheme, so the shell-injected base is required:
 * a relative `/api` would hit the Tauri asset protocol and never reach SQLite.
 */
export function getDb(): DbClient {
  if (!client) client = new HttpDbClient(`${API_BASE}/api`);
  return client;
}

export * from './driver';
export { migrations } from './migrations';
