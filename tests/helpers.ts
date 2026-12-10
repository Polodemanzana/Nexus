import { DatabaseSync, type DatabaseSyncInstance } from '@/../server/sqlite';
import { NodeDbClient, type DatabaseHandle } from '@/../server/nodeDb';
import { runMigrations } from '@/data/db/migrate';
import { seedDefaults } from '@/data/db/seed';

/**
 * Tests run against the real SQLite engine and the real SQL, in memory.
 * Nothing is mocked: the same repositories the app uses are exercised.
 */
export async function createTestDb(): Promise<{
  db: NodeDbClient;
  raw: DatabaseSyncInstance;
  handle: DatabaseHandle;
  close: () => void;
}> {
  const raw = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  raw.exec('PRAGMA foreign_keys = ON');
  const db = new NodeDbClient(raw);
  await runMigrations(db);
  await seedDefaults(db);
  const handle: DatabaseHandle = {
    client: db,
    close: () => raw.close(),
    replaceWith: async () => {
      throw new Error('Not supported in tests');
    },
  };
  return { db, raw, handle, close: () => raw.close() };
}
