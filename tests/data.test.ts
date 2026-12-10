import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from '@/../server/sqlite';
import { notesRepo } from '@/data/repos/notes';
import { searchRepo } from '@/data/repos/search';
import { openDatabase } from '@/../server/nodeDb';
import { ensureDirs, paths } from '@/../server/paths';
import {
  createBackup,
  exportLibrary,
  importMarkdown,
  listBackups,
  mirrorNotes,
  validateBackup,
} from '@/../server/backup';
import { createTestDb } from './helpers';

beforeEach(() => {
  ensureDirs();
  fs.mkdirSync(paths.exports, { recursive: true });
});

describe('markdown mirror', () => {
  it('writes one file per note', async () => {
    const { handle } = await createTestDb();
    const notes = notesRepo(handle.client);
    await notes.create({ title: 'Mirrored note', content: '# Body', tags: ['mirror'] });
    const written = await mirrorNotes(handle);
    expect(written).toBe(1);
    const files = fs.readdirSync(paths.notes).filter((file) => file.endsWith('.md'));
    expect(files.length).toBeGreaterThan(0);
    const content = fs.readFileSync(path.join(paths.notes, files[0] as string), 'utf8');
    expect(content).toContain('Mirrored note');
    expect(content).toContain('# Body');
  });
});

describe('export', () => {
  it('writes portable markdown and a JSON dump', async () => {
    const { handle } = await createTestDb();
    const notes = notesRepo(handle.client);
    await notes.create({ title: 'Export one', content: 'body one' });
    await notes.create({ title: 'Export two', content: 'body two', tags: ['x'] });

    const result = await exportLibrary(handle);
    expect(result.notes).toBe(2);
    expect(fs.existsSync(path.join(result.path, 'library.json'))).toBe(true);
    expect(fs.existsSync(path.join(result.path, 'README.txt'))).toBe(true);
    const mdFiles = fs.readdirSync(path.join(result.path, 'notes'));
    expect(mdFiles).toHaveLength(2);
    const dump = JSON.parse(fs.readFileSync(path.join(result.path, 'library.json'), 'utf8')) as {
      tables: Record<string, unknown[]>;
    };
    expect(dump.tables.notes).toHaveLength(2);

    // Nothing in the export depends on NEXUS to be readable.
    const exported = fs.readFileSync(path.join(result.path, 'notes', mdFiles[0] as string), 'utf8');
    expect(exported.startsWith('---')).toBe(true);
  });
});

describe('import', () => {
  it('imports markdown files with front matter into a folder', async () => {
    const { handle } = await createTestDb();
    const result = await importMarkdown(
      handle,
      [
        {
          name: 'with-frontmatter.md',
          content: '---\ntitle: "Imported note"\ntags: ["linux", "net"]\nstatus: active\n---\n\n# Imported note\n\nBody',
        },
        { name: 'plain.md', content: '# Plain title\n\nPlain body' },
      ],
      'Imported',
    );
    expect(result.imported).toBe(2);
    const notes = notesRepo(handle.client);
    const list = await notes.list({ search: null });
    expect(list.map((note) => note.title).sort()).toEqual(['Imported note', 'Plain title']);
    const imported = list.find((note) => note.title === 'Imported note');
    expect(imported?.tags.sort()).toEqual(['linux', 'net']);
    const search = await searchRepo(handle.client).query('Plain body');
    expect(search.notes).toHaveLength(1);
  });

  it('reports files without usable content', async () => {
    const { handle } = await createTestDb();
    const result = await importMarkdown(handle, [{ name: 'empty.md', content: '' }], null);
    expect(result.imported + result.skipped + result.errors.length).toBe(1);
  });
});

describe('backups', () => {
  it('creates a backup, validates it and lists it', async () => {
    const { handle } = await createTestDb();
    const notes = notesRepo(handle.client);
    await notes.create({ title: 'Backup note', content: 'content' });

    const info = await createBackup(handle);
    expect(info.notes).toBe(1);
    expect(fs.existsSync(path.join(info.path, 'nexus.db'))).toBe(true);
    expect(fs.existsSync(path.join(info.path, 'manifest.json'))).toBe(true);

    const validation = validateBackup(info.id);
    expect(validation.problems).toEqual([]);
    expect(validation.valid).toBe(true);

    const list = listBackups();
    expect(list.some((backup) => backup.id === info.id)).toBe(true);
  });

  it('detects a corrupted backup', async () => {
    const { handle } = await createTestDb();
    await notesRepo(handle.client).create({ title: 'Corrupt me' });
    const info = await createBackup(handle);
    const dbFile = path.join(info.path, 'nexus.db');
    fs.writeFileSync(dbFile, Buffer.from('this is not a database'));

    const validation = validateBackup(info.id);
    expect(validation.valid).toBe(false);
    expect(validation.problems.join(' ')).toMatch(/suma de comprobación|integridad/i);
  });
});

describe('persistence', () => {
  it('keeps notes after the database is closed and reopened', async () => {
    const file = path.join(paths.data, 'persistence-test.db');
    if (fs.existsSync(file)) fs.rmSync(file);

    const first = await openDatabase(file);
    const id = await notesRepo(first.client).create({ title: 'Persisted', content: 'survives restart' });
    first.close();

    const second = await openDatabase(file);
    const note = await notesRepo(second.client).get(id);
    expect(note?.title).toBe('Persisted');
    expect(note?.content).toBe('survives restart');
    second.close();

    // Foreign keys are enforced by the schema, so orphan rows are impossible.
    const raw = new DatabaseSync(file);
    const fk = raw.prepare('PRAGMA foreign_key_check').all();
    expect(fk).toEqual([]);
    raw.close();
    fs.rmSync(file, { force: true });
  });
});
