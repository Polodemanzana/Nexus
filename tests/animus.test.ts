import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { universeRepo } from '@/data/repos/universe';
import { ANIMUS_WEIGHTS, animusRepo, DEFAULT_ANIMUS_GOALS } from '@/data/repos/animus';

/** Long enough to be substantive and, later, masterable. */
const LONG = 'Contenido tecnico sobre redes y sistemas '.repeat(20);

describe('animus percentage', () => {
  it('starts at zero and ignores empty notes', async () => {
    const { db, close } = await createTestDb();
    const repo = animusRepo(db);
    const before = await repo.snapshot();
    expect(before.percent).toBe(0);
    expect(before.computed).toBe(0);
    expect(before.categories.every((category) => category.value === 0)).toBe(true);

    const notes = notesRepo(db);
    await notes.create({ title: 'Nota sin título', content: '' });
    await notes.create({ title: 'Vacía', content: '   ' });
    await notes.create({ title: 'Corta', content: 'Hola.' });

    const after = await repo.snapshot();
    expect(after.totals.substantiveNotes).toBe(0);
    expect(after.percent).toBe(0);
    close();
  });

  it('computes a weighted percentage from real rows', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const a = await notes.create({ title: 'Nginx reverse proxy', content: LONG, tags: ['nginx', 'redes'] });
    const b = await notes.create({ title: 'Certificados TLS', content: LONG, tags: ['tls'] });
    await universe.linkNotes(a, b);
    await universe.linkNotes(b, a);
    await universe.createConcept({ name: 'Zero trust', region: 'cybersecurity' });
    await db.run(
      `INSERT INTO projects(id, name, description, status, technologies, objectives, documentation, created_at, updated_at)
       VALUES ('p1', 'Migración', 'desc', 'completed', '[]', 'obj', ?, ?, ?)`,
      ['Documentación completa del proyecto con decisiones y resultados. '.repeat(8), new Date().toISOString(), new Date().toISOString()],
    );

    const repo = animusRepo(db);
    const snapshot = await repo.snapshot();
    const category = (id: string) => snapshot.categories.find((item) => item.id === id)!;

    expect(category('knowledge').value).toBe(2);
    expect(category('exploration').value).toBe(4); // three tags plus one concept
    expect(category('connections').value).toBe(1); // one undirected pair, not two
    expect(category('projects').value).toBe(1);

    const weights = snapshot.categories.reduce((sum, item) => sum + item.weight, 0);
    expect(weights).toBeCloseTo(1, 5);
    const expected = Math.round(
      snapshot.categories.reduce((sum, item) => sum + item.progress * ANIMUS_WEIGHTS[item.id], 0) * 100,
    );
    expect(snapshot.percent).toBe(expected);
    expect(snapshot.computed).toBe(expected);
    expect(snapshot.percent).toBeGreaterThan(0);
    expect(snapshot.categories.every((item) => item.progress >= 0 && item.progress <= 1)).toBe(true);
    close();
  });

  it('uses configurable goals and clamps them to a safe range', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);
    await notes.create({ title: 'Una', content: LONG });
    await notes.create({ title: 'Dos', content: LONG });

    expect((await repo.goals()).knowledge).toBe(DEFAULT_ANIMUS_GOALS.knowledge);

    await repo.setGoals({ knowledge: 2 });
    const full = await repo.snapshot();
    expect(full.goals.knowledge).toBe(2);
    expect(full.categories.find((item) => item.id === 'knowledge')?.progress).toBe(1);

    await repo.setGoals({ knowledge: 0, exploration: 9999 });
    const clamped = await repo.goals();
    expect(clamped.knowledge).toBe(1);
    expect(clamped.exploration).toBe(500);
    close();
  });

  it('drops the percentage when content is deleted', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);

    for (let index = 0; index < DEFAULT_ANIMUS_GOALS.knowledge; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG });
    }

    const high = await repo.snapshot();
    expect(high.categories.find((item) => item.id === 'knowledge')?.progress).toBe(1);
    expect(high.percent).toBeGreaterThanOrEqual(25);

    await db.run('DELETE FROM notes');
    const after = await repo.snapshot();
    expect(after.computed).toBe(0);
    expect(after.percent).toBe(0);
    // The milestone remains a historical fact, but it no longer props up the
    // percentage that describes the current library.
    expect(high.percent).toBeGreaterThan(0);
    expect(after.milestones.filter((milestone) => milestone.unlockedAt).length).toBeGreaterThan(0);
    close();
  });
});

describe('animus milestones', () => {
  it('unlocks each threshold once and records the acknowledgement', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = animusRepo(db);
    for (let index = 0; index < DEFAULT_ANIMUS_GOALS.knowledge; index += 1) {
      await notes.create({ title: `Nota ${index}`, content: LONG });
    }

    const first = await repo.snapshot();
    const unlocked = first.milestones.filter((milestone) => milestone.unlockedAt).map((milestone) => milestone.key);
    expect(unlocked).toEqual(['first-contact', 'explorer']);
    expect(first.lastMilestone?.key).toBe('explorer');
    expect(first.nextMilestone?.key).toBe('stable-sync');
    expect(first.milestones.filter((milestone) => milestone.unlockedAt && !milestone.notified)).toHaveLength(2);

    await repo.acknowledgeMilestones(['first-contact', 'explorer', 'full-sync']);
    const second = await repo.snapshot();
    expect(second.milestones.filter((milestone) => milestone.notified)).toHaveLength(2);
    expect(second.milestones.filter((milestone) => milestone.unlockedAt && !milestone.notified)).toHaveLength(0);
    // Unknown keys and a repeated pass change nothing.
    await repo.acknowledgeMilestones(['nope']);
    const third = await repo.snapshot();
    expect(third.lastMilestone?.key).toBe('explorer');
    expect(third.milestones.every((milestone) => milestone.key !== 'full-sync' || !milestone.unlockedAt)).toBe(true);
    close();
  });

  it('counts a note as mastered only when it is long, revised and connected', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const repo = animusRepo(db);

    const target = await notes.create({ title: 'Proxy inverso', content: LONG });
    const unrelated = await notes.create({ title: 'Suelta', content: LONG });
    await universe.linkNotes(target, unrelated);
    // A revision after creation, which is what "revisado" means here.
    await db.run('UPDATE notes SET updated_at = ? WHERE id = ?', [
      new Date(Date.now() + 5_000).toISOString(),
      target,
    ]);

    const snapshot = await repo.snapshot();
    expect(snapshot.categories.find((item) => item.id === 'mastery')?.value).toBe(1);
    expect(snapshot.totals.masteredNotes).toBe(1);
    close();
  });
});
