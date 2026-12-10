import { createRequire } from 'node:module';

/**
 * Single place where the Node SQLite built-in is loaded. `createRequire` keeps
 * bundlers and test runners from rewriting the `node:` specifier: the module is
 * always resolved by Node itself at runtime.
 */
const require = createRequire(import.meta.url);

type SqliteModule = typeof import('node:sqlite');

const sqlite = require('node:sqlite') as SqliteModule;

export const DatabaseSync = sqlite.DatabaseSync;
export type DatabaseSyncInstance = InstanceType<SqliteModule['DatabaseSync']>;
export type { SqliteModule };
