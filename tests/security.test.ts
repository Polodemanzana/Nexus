import { describe, expect, it } from 'vitest';
import { assertSafeParams, assertSafeStatement, SqlRejected } from '../server/sqlGuard';
import { safeJoin, sanitizeFilename, extensionOf } from '../server/paths';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';

describe('sql guard', () => {
  it('accepts the data statements the app uses', () => {
    for (const sql of [
      'SELECT * FROM notes WHERE id = ?',
      'WITH RECURSIVE tree(id) AS (SELECT id FROM folders) SELECT id FROM tree',
      'INSERT OR IGNORE INTO note_links(source_id, target_id, created_at) VALUES (?, ?, ?)',
      'UPDATE notes SET title = ? WHERE id = ?',
      'DELETE FROM note_tags WHERE note_id = ?',
    ]) {
      expect(() => assertSafeStatement(sql)).not.toThrow();
    }
  });

  it('rejects schema changes and pragmas', () => {
    for (const sql of [
      'DROP TABLE notes',
      'CREATE TABLE x(id)',
      'ALTER TABLE notes ADD COLUMN x TEXT',
      'PRAGMA writable_schema = ON',
      'VACUUM INTO "/tmp/x.db"',
      "ATTACH DATABASE '/tmp/x.db' AS x",
      'SELECT 1; DELETE FROM notes',
    ]) {
      expect(() => assertSafeStatement(sql), sql).toThrow(SqlRejected);
    }
  });

  it('rejects statements that hide behind comments', () => {
    expect(() => assertSafeStatement('/* hi */ PRAGMA journal_mode = DELETE')).toThrow(SqlRejected);
  });

  it('accepts only scalar bound parameters', () => {
    expect(assertSafeParams(['a', 1, null])).toBe(true);
    expect(assertSafeParams([{ evil: true }])).toBe(false);
    expect(assertSafeParams([Number.NaN])).toBe(false);
  });
});

describe('file paths', () => {
  const root = path.join(os.tmpdir(), 'nexus-test-root');

  it('keeps joined paths inside the root', () => {
    expect(safeJoin(root, 'file.txt')).toBe(path.join(root, 'file.txt'));
    expect(() => safeJoin(root, '../escape.txt')).toThrow();
    expect(() => safeJoin(root, '/etc/passwd')).toThrow();
  });

  it('strips traversal and separators from uploaded names', () => {
    expect(sanitizeFilename('../../pwn.md')).toBe('pwn.md');
    expect(sanitizeFilename('..\\..\\windows\\evil.exe')).toBe('evil.exe');
    expect(sanitizeFilename('\u0000\u0001weird.html')).toBe('weird.html');
    expect(sanitizeFilename('')).toBe('file');
  });

  it('only keeps short, safe extensions', () => {
    expect(extensionOf('a.PNG')).toBe('.png');
    expect(extensionOf('a.exe?x')).toBe('');
    expect(extensionOf('a.tar.gz')).toBe('.gz');
  });

  it('never writes outside the directory it was given', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'nexus-test-root-'));
    try {
      const target = safeJoin(dir, sanitizeFilename('../../x.txt'));
      fs.writeFileSync(target, 'ok');
      expect(fs.existsSync(target)).toBe(true);
      expect(fs.existsSync(path.join(dir, '..', 'x.txt'))).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
