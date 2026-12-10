import type { DbClient } from '../db/driver';
import { nowIso } from '@/lib/utils';

/**
 * Key/value store for preferences. Values are JSON. Secrets (API keys) are
 * stored by the API in this table and are never returned to the browser.
 */
export function settingsRepo(db: DbClient) {
  return {
    async get<T>(key: string, fallback: T): Promise<T> {
      const rows = await db.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
      const row = rows[0];
      if (!row) return fallback;
      try {
        return JSON.parse(row.value) as T;
      } catch {
        return fallback;
      }
    },

    async set(key: string, value: unknown): Promise<void> {
      await db.run(
        `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, JSON.stringify(value), nowIso()],
      );
    },

    async remove(key: string): Promise<void> {
      await db.run('DELETE FROM settings WHERE key = ?', [key]);
    },
  };
}

export type SettingsRepo = ReturnType<typeof settingsRepo>;

export interface DashboardPreferences {
  showRecentNotes: boolean;
  showActivity: boolean;
  showFavorites: boolean;
  showProjects: boolean;
  showUnorganized: boolean;
  compact: boolean;
}

export const DEFAULT_DASHBOARD_PREFS: DashboardPreferences = {
  showRecentNotes: true,
  showActivity: true,
  showFavorites: true,
  showProjects: true,
  showUnorganized: true,
  compact: false,
};

export interface UiPreferences {
  theme: 'dark' | 'light' | 'system';
  editorMode: 'edit' | 'split' | 'preview';
  sidebarCollapsed: boolean;
  density: 'comfortable' | 'compact';
}

export const DEFAULT_UI_PREFS: UiPreferences = {
  theme: 'dark',
  editorMode: 'split',
  sidebarCollapsed: false,
  density: 'comfortable',
};
