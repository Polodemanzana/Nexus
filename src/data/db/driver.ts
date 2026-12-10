/**
 * Database port. Every SQL statement in NEXUS goes through this interface, so
 * the same repository code runs in the browser (HTTP to the local API) and in
 * the Tauri shell (IPC to the same local API). No SQL is built by string
 * concatenation of user input: all values are bound parameters.
 */

export type SqlValue = string | number | null;
export type SqlParams = SqlValue[];

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface SqlStatement {
  sql: string;
  params?: SqlParams;
}

export interface DbClient {
  /** SELECT returning rows. */
  all<T = Record<string, unknown>>(sql: string, params?: SqlParams): Promise<T[]>;
  /** INSERT / UPDATE / DELETE / DDL. */
  run(sql: string, params?: SqlParams): Promise<RunResult>;
  /** Array of statements, executed atomically when the driver supports it. */
  batch(statements: SqlStatement[]): Promise<void>;
  /** Optimise / maintenance helper. */
  maintenance?(): Promise<void>;
}

export class DbError extends Error {
  readonly code: string;
  constructor(message: string, code = 'DB_ERROR') {
    super(message);
    this.name = 'DbError';
    this.code = code;
  }
}

/** Utility: normalise driver rows to plain objects. */
export function plain<T>(row: unknown): T {
  return { ...(row as Record<string, unknown>) } as T;
}
