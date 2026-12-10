import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type DatabaseSyncInstance } from './sqlite';
import type { DbClient, RunResult, SqlParams, SqlStatement } from '@/data/db/driver';
import { runMigrations } from '@/data/db/migrate';
import { seedDefaults } from '@/data/db/seed';

/**
 * SQLite adapter for Node 22+ (`node:sqlite`, SQLite 3.5x with FTS5).
 * WAL keeps reads fast during autosave; foreign keys are enforced.
 */
export class NodeDbClient implements DbClient {
  constructor(public readonly raw: DatabaseSyncInstance) {}

  async all<T = Record<string, unknown>>(sql: string, params: SqlParams = []): Promise<T[]> {
    const statement = this.raw.prepare(sql);
    const rows = statement.all(...params) as Record<string, unknown>[];
    return rows.map((row) => ({ ...row })) as T[];
  }

  async run(sql: string, params: SqlParams = []): Promise<RunResult> {
    const statement = this.raw.prepare(sql);
    const result = statement.run(...params);
    return {
      changes: Number(result.changes ?? 0),
      lastInsertRowid: Number(result.lastInsertRowid ?? 0),
    };
  }

  async batch(statements: SqlStatement[]): Promise<void> {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      for (const statement of statements) {
        this.raw.prepare(statement.sql).run(...(statement.params ?? []));
      }
      this.raw.exec('COMMIT');
    } catch (error) {
      try {
        this.raw.exec('ROLLBACK');
      } catch {
        /* the transaction was already closed */
      }
      throw error;
    }
  }

  async maintenance(): Promise<void> {
    this.raw.exec('PRAGMA optimize');
    this.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  }
}

export interface DatabaseHandle {
  readonly client: NodeDbClient;
  close: () => void;
  replaceWith: (file: string) => Promise<void>;
}

function open(file: string): DatabaseSyncInstance {
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: true });
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export async function openDatabase(file: string): Promise<DatabaseHandle> {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let raw = open(file);
  let client = new NodeDbClient(raw);

  await runMigrations(client);
  await seedDefaults(client);

  return {
    get client() {
      return client;
    },
    close: () => {
      try {
        raw.close();
      } catch {
        /* already closed */
      }
    },
    async replaceWith(newFile: string) {
      // The new database is copied next to the live one and checked before it
      // replaces anything. A failed copy or a corrupt file leaves the current
      // library untouched.
      const incoming = `${file}.incoming`;
      fs.rmSync(incoming, { force: true });
      fs.copyFileSync(newFile, incoming);
      try {
        const check = new DatabaseSync(incoming, { readOnly: true });
        const row = check.prepare('PRAGMA integrity_check').get() as { integrity_check?: string };
        check.close();
        if (row?.integrity_check !== 'ok') {
          throw new Error('La base de datos restaurada no pasó la comprobación de integridad.');
        }
      } catch (error) {
        fs.rmSync(incoming, { force: true });
        throw error;
      }

      try {
        raw.close();
      } catch {
        /* ignore */
      }
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${file}${suffix}`;
        if (fs.existsSync(sidecar)) fs.rmSync(sidecar, { force: true });
      }
      fs.renameSync(incoming, file);
      raw = open(file);
      client = new NodeDbClient(raw);
      await runMigrations(client);
      await seedDefaults(client);
    },
  };
}
