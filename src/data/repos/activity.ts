import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type { ActivityEntry, EntityKind } from '@/types';

export interface ActivityInput {
  entity_type: EntityKind;
  entity_id: string;
  action: string;
  title: string;
}

export async function logActivity(db: DbClient, entry: ActivityInput): Promise<void> {
  await db.run(
    'INSERT INTO activity_log(id, entity_type, entity_id, action, title, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [uuid(), entry.entity_type, entry.entity_id, entry.action, entry.title, nowIso()],
  );
  // Keep the log bounded: it is a feed, not an audit archive.
  await db.run(
    `DELETE FROM activity_log WHERE id NOT IN (
       SELECT id FROM activity_log ORDER BY created_at DESC LIMIT 500)`,
  );
}

export function activityRepo(db: DbClient) {
  return {
    async recent(limit = 12): Promise<ActivityEntry[]> {
      return db.all<ActivityEntry>(
        'SELECT * FROM activity_log ORDER BY created_at DESC LIMIT ?',
        [Math.min(Math.max(limit, 1), 200)],
      );
    },
    async clear(): Promise<void> {
      await db.run('DELETE FROM activity_log');
    },
  };
}

export type ActivityRepo = ReturnType<typeof activityRepo>;
