import type { DbClient } from './driver';
import { HttpDbClient } from './httpClient';

let client: DbClient | null = null;

/**
 * The app has a single data path: the local NEXUS API on loopback.
 * The desktop shell loads the same origin, so nothing changes at runtime.
 */
export function getDb(): DbClient {
  if (!client) client = new HttpDbClient('/api');
  return client;
}

export * from './driver';
export { migrations } from './migrations';
