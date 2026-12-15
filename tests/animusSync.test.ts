import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { projectsRepo } from '@/data/repos/projects';
import { animusRepo } from '@/data/repos/animus';
import { memorySequencesRepo } from '@/data/repos/memorySequences';
import { openDatabase } from '@/../server/nodeDb';
import { ensureDirs, paths } from '@/../server/paths';

const LONG = 'Contenido técnico real sobre redes, sistemas y documentación. '.repeat(8);

describe('animus synchronisation', () => {
  it('starts empty and follows the real growth of the library', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);

    const empty = await repo.runSync();
    expect(empty.run.currentPercent).toBe(0);
    expect(empty.run.notesAnalyzed).toBe(0);
    expect(empty.run.previousPercent).toBe(0);
    expect((await repo.history()).length).toBe(1);

    for (let index = 0; index < 10; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG, tags: ['redes'] });
    }
    const beforeTen = await repo.snapshot();
    const ten = await repo.runSync();
    expect(ten.run.notesAnalyzed).toBe(10);
    expect(ten.run.currentPercent).toBeGreaterThan(0);
    // "Antes" is the live percentage measured at the start of this run, not an
    // older stored value.
    expect(ten.run.previousPercent).toBe(beforeTen.percent);
    expect(ten.run.newElements).toBeGreaterThan(0);

    for (let index = 10; index < 50; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG, tags: ['redes'] });
    }
    const fifty = await repo.runSync();
    expect(fifty.run.notesAnalyzed).toBe(50);
    expect(fifty.run.currentPercent).toBeGreaterThan(ten.run.currentPercent);

    await db.run('DELETE FROM notes');
    const afterDelete = await repo.runSync();
    expect(afterDelete.run.currentPercent).toBeLessThan(fifty.run.currentPercent);
    expect(afterDelete.run.removedElements).toBeGreaterThan(0);

    const repeated = await repo.runSync();
    expect(repeated.run.currentPercent).toBe(afterDelete.run.currentPercent);
    expect(repeated.run.newElements).toBe(0);
    expect(repeated.run.modifiedElements).toBe(0);
    close();
  });

  it('records project changes and keeps history independent of the percentage', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    const repo = animusRepo(db);

    const projectId = await projects.create({ name: 'Proyecto real', description: 'Documentación inicial' });
    const first = await repo.runSync();
    await projects.update(projectId, { status: 'completed', documentation: LONG });
    const second = await repo.runSync();

    expect(second.run.projectsAnalyzed).toBe(1);
    expect(second.run.modifiedElements).toBeGreaterThan(0);
    const history = await repo.history();
    expect(history.length).toBe(2);
    expect(history[0]!.id).not.toBe(history[1]!.id);
    expect(history[0]!.currentPercent).toBe(second.run.currentPercent);
    expect(history[1]!.currentPercent).toBe(first.run.currentPercent);
    close();
  });

  it('does not fill the sequences category with the timestamps it imports', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);
    const sequences = memorySequencesRepo(db);

    for (let index = 0; index < 10; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG, tags: ['redes'] });
    }
    const imported = await repo.runSync();
    const sequencesValue = async () =>
      (await repo.snapshot()).categories.find((category) => category.id === 'sequences')!.value;

    // Ten note events exist, but the user created no sequence.
    expect(imported.snapshot.totals.memoryEvents).toBeGreaterThanOrEqual(10);
    expect(await sequencesValue()).toBe(0);

    const id = await sequences.create({ name: 'Secuencia real', category: 'learning' });
    await sequences.addMilestone({ sequenceId: id, title: 'Hito real' });
    const withWork = await repo.snapshot();
    const category = withWork.categories.find((item) => item.id === 'sequences')!;
    expect(category.value).toBe(2);
    expect(category.progress).toBeLessThan(1);
    expect(withWork.percent).toBeGreaterThan(imported.snapshot.percent);

    await sequences.archive(id);
    expect(await sequencesValue()).toBe(0);
    close();
  });

  it('does not compare counters with a run from an older metric definition', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);

    for (let index = 0; index < 5; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG });
    }
    // A row written before the definition of a category changed.
    await db.run(
      `INSERT INTO animus_sync_runs(id, started_at, finished_at, previous_percent, current_percent,
         notes_analyzed, projects_analyzed, new_elements, modified_elements, removed_elements, issues, phases, metrics)
       VALUES ('sync-old', ?, ?, 0, 64, 5, 0, 0, 0, 0, '[]', '[]', '{}')`,
      ['2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z'],
    );

    const run = await repo.runSync();
    expect(run.run.newElements).toBe(0);
    expect(run.run.removedElements).toBe(0);
    expect(run.run.issues.join(' ')).toContain('definición de una categoría cambió');
    close();
  });

  it('reports the live percentage before each run, not the last stored one', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);

    for (let index = 0; index < 20; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG, tags: ['redes'] });
    }
    const first = await repo.runSync();

    // Delete content without syncing: the stored run still says the old value.
    await db.run("DELETE FROM notes WHERE id IN (SELECT id FROM notes ORDER BY title LIMIT 10)");
    const live = await repo.snapshot();
    expect(live.percent).toBeLessThan(first.run.currentPercent);

    const second = await repo.runSync();
    expect(second.run.previousPercent).toBe(live.percent);
    expect(second.run.previousPercent).toBeLessThan(first.run.currentPercent);
    expect(second.run.removedElements).toBeGreaterThan(0);
    close();
  });

  it('persists the percentage and the run history after reopening the database', async () => {
    ensureDirs();
    const file = path.join(paths.data, 'animus-sync-test.db');
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(`${file}${suffix}`, { force: true });

    try {
      const first = await openDatabase(file);
      await notesRepo(first.client).create({ title: 'Persistente', content: LONG, tags: ['local'] });
      const firstSync = await animusRepo(first.client).runSync();
      first.close();

      const second = await openDatabase(file);
      const repo = animusRepo(second.client);
      const snapshot = await repo.snapshot();
      const history = await repo.history();
      expect(snapshot.percent).toBe(firstSync.run.currentPercent);
      expect(snapshot.lastSync?.id).toBe(firstSync.run.id);
      expect(history[0]!.id).toBe(firstSync.run.id);
      second.close();
    } finally {
      for (const suffix of ['', '-wal', '-shm']) fs.rmSync(`${file}${suffix}`, { force: true });
    }
  });
});
