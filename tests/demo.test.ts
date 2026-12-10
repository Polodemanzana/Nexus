import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoStatus, loadDemoLibrary, removeDemoLibrary, seedDemoOnFirstRun } from '@/data/db/demo';
import { notesRepo } from '@/data/repos/notes';
import { searchRepo } from '@/data/repos/search';
import { universeRepo } from '@/data/repos/universe';
import { openDatabase } from '@/../server/nodeDb';
import { ensureDirs, paths } from '@/../server/paths';
import { createTestDb } from './helpers';

describe('demo library', () => {
  it('loads realistic content once and is idempotent', async () => {
    const { handle } = await createTestDb();
    const first = await loadDemoLibrary(handle.client);
    expect(first.notes).toBeGreaterThanOrEqual(10);
    expect(first.projects).toBeGreaterThanOrEqual(3);
    expect(first.snippets).toBeGreaterThanOrEqual(5);
    expect(first.resources).toBeGreaterThanOrEqual(3);
    expect(first.concepts).toBeGreaterThanOrEqual(3);

    // A second load must not duplicate rows.
    await loadDemoLibrary(handle.client);
    const status = await demoStatus(handle.client);
    expect(status.loaded).toBe(true);
    expect(status.notes).toBe(first.notes);
    expect(status.totalNotes).toBe(first.notes);

    handle.close();
  });

  it('produces wiki links, folders, tags and a populated universe', async () => {
    const { handle } = await createTestDb();
    const loaded = await loadDemoLibrary(handle.client);

    const notes = notesRepo(handle.client);
    const guide = await notes.get('demo-note-laboratorio');
    expect(guide?.outgoing.length).toBeGreaterThan(0);
    expect(guide?.tags.length).toBeGreaterThan(0);
    expect(guide?.folder_name).toBe('Laboratorio doméstico');

    const universe = await universeRepo(handle.client).load();
    expect(universe.nodes.length).toBe(
      loaded.notes + loaded.projects + loaded.snippets + loaded.resources + loaded.concepts,
    );
    expect(universe.edges.filter((edge) => edge.kind !== 'suggestion').length).toBeGreaterThan(5);
    expect(universe.regions.some((region) => region.id === 'systems' && region.count > 0)).toBe(true);
    expect(universe.totals.concepts).toBe(loaded.concepts);

    // The FTS index is maintained by triggers, so demo text is searchable.
    const hits = await searchRepo(handle.client).query('nginx proxy inverso');
    expect(hits.notes.length).toBeGreaterThan(0);

    handle.close();
  });

  it('removes only demo rows and keeps user content', async () => {
    const { handle } = await createTestDb();
    const notes = notesRepo(handle.client);
    const userNote = await notes.create({ title: 'Mi nota real', content: 'contenido propio', tags: ['propia'] });
    await loadDemoLibrary(handle.client);

    const result = await removeDemoLibrary(handle.client);
    expect(result.removed).toBeGreaterThan(0);

    const status = await demoStatus(handle.client);
    expect(status.loaded).toBe(false);
    expect(status.totalNotes).toBe(1);
    expect(await notes.get(userNote)).not.toBeNull();

    const remaining = await handle.client.all<{ name: string }>('SELECT name FROM tags');
    expect(remaining.map((tag) => tag.name)).toEqual(['propia']);

    handle.close();
  });

  it('seeds automatically on an empty library and not on a used one', async () => {
    const { handle } = await createTestDb();
    expect(await seedDemoOnFirstRun(handle.client)).toBe(true);
    expect(await seedDemoOnFirstRun(handle.client)).toBe(false);
    expect((await demoStatus(handle.client)).notes).toBeGreaterThan(0);

    await removeDemoLibrary(handle.client);
    await notesRepo(handle.client).create({ title: 'Contenido propio' });
    expect(await seedDemoOnFirstRun(handle.client)).toBe(false);
    expect((await demoStatus(handle.client)).loaded).toBe(false);

    handle.close();
  });
});

describe('clean install', () => {
  it('creates the data folder, runs every migration and seeds the demo', async () => {
    ensureDirs();
    const file = path.join(paths.data, 'clean-install-test.db');
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(`${file}${suffix}`, { force: true });

    const handle = await openDatabase(file);
    const migrations = await handle.client.all<{ id: number }>('SELECT id FROM schema_migrations ORDER BY id');
    expect(migrations.length).toBeGreaterThanOrEqual(6);

    const folders = await handle.client.all<{ name: string }>('SELECT name FROM folders ORDER BY position');
    expect(folders.map((folder) => folder.name)).toContain('Bandeja de entrada');

    const templates = await handle.client.all<{ total: number }>('SELECT COUNT(*) AS total FROM templates');
    expect(templates[0]?.total).toBeGreaterThanOrEqual(10);

    const loaded = await seedDemoOnFirstRun(handle.client);
    expect(loaded).toBe(true);
    const note = await notesRepo(handle.client).get('demo-note-nginx');
    expect(note?.title).toBe('Nginx: proxy inverso en Ubuntu');

    handle.close();
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(`${file}${suffix}`, { force: true });
  });
});
