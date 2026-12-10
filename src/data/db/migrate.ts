import { migrations } from './migrations';
import type { DbClient } from './driver';

/**
 * Forward-only migration runner. Each migration is applied in one atomic batch
 * and recorded in `schema_migrations`. Safe to run on every boot.
 */
export async function runMigrations(db: DbClient): Promise<number[]> {
  await db.run(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);

  const rows = await db.all<{ id: number }>('SELECT id FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.id));
  const executed: number[] = [];

  for (const migration of migrations) {
    if (applied.has(migration.id)) continue;
    const now = new Date().toISOString();
    await db.batch(migration.statements.map((sql) => ({ sql })));
    await db.run(
      'INSERT INTO schema_migrations(id, name, applied_at) VALUES (?, ?, ?)',
      [migration.id, migration.name, now],
    );
    executed.push(migration.id);
  }

  return executed;
}

export async function schemaVersion(db: DbClient): Promise<number> {
  const rows = await db.all<{ version: number | null }>(
    'SELECT MAX(id) AS version FROM schema_migrations',
  );
  return rows[0]?.version ?? 0;
}
