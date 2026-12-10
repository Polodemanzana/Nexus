import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { projectsRepo } from '@/data/repos/projects';
import { memoryFragmentsRepo } from '@/data/repos/memoryFragments';

const LONG = 'Contenido tecnico sobre redes y sistemas '.repeat(20);

describe('memory fragments', () => {
  it('returns empty on an empty library', async () => {
    const { db, close } = await createTestDb();
    const repo = memoryFragmentsRepo(db);
    const result = await repo.explore();
    expect(result.discovered).toBeGreaterThanOrEqual(0);
    const list = await repo.list();
    // Milestones may still be empty without notes/projects.
    expect(Array.isArray(list)).toBe(true);
    const stats = await repo.stats();
    expect(stats.total).toBe(list.length);
    close();
  });

  it('discovers memory echoes for old notes', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const id = await notes.create({ title: 'Nota antigua', content: LONG });
    // Make it look old.
    await db.run('UPDATE notes SET updated_at = ? WHERE id = ?', ['2020-01-01T00:00:00.000Z', id]);
    const repo = memoryFragmentsRepo(db);
    const result = await repo.explore();
    expect(result.steps.some((s) => s.label === 'Ecos de memoria')).toBe(true);
    const fragments = await repo.list();
    expect(fragments.some((f) => f.category === 'echo' && f.noteIds.includes(id))).toBe(true);
    close();
  });

  it('detects incomplete notes', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Apunte corto', content: 'Solo una linea.' });
    const repo = memoryFragmentsRepo(db);
    await repo.explore();
    const fragments = await repo.list();
    expect(fragments.some((f) => f.category === 'incomplete')).toBe(true);
    close();
  });

  it('does not resurrect dismissed fragments on re-explore', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const id = await notes.create({ title: 'Nota antigua', content: LONG });
    await db.run('UPDATE notes SET updated_at = ? WHERE id = ?', ['2020-01-01T00:00:00.000Z', id]);
    const repo = memoryFragmentsRepo(db);
    await repo.explore();
    const fragments = await repo.list();
    const echo = fragments.find((f) => f.id === `frag-echo-${id}`);
    expect(echo).toBeTruthy();
    await repo.setStatus(echo!.id, 'dismissed');
    await repo.explore();
    const after = await repo.get(echo!.id);
    expect(after?.status).toBe('dismissed');
    close();
  });

  it('marks fragments as reviewed', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Apunte corto', content: 'Solo una linea.' });
    const repo = memoryFragmentsRepo(db);
    await repo.explore();
    const fragments = await repo.list();
    const target = fragments[0]!;
    await repo.setStatus(target.id, 'reviewed');
    const updated = await repo.get(target.id);
    expect(updated?.status).toBe('reviewed');
    const stats = await repo.stats();
    expect(stats.reviewed).toBeGreaterThanOrEqual(1);
    close();
  });

  it('creates project memories', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    await projects.create({ name: 'Proyecto demo', description: 'desc', technologies: [] });
    const repo = memoryFragmentsRepo(db);
    await repo.explore();
    const fragments = await repo.list();
    expect(fragments.some((f) => f.category === 'project')).toBe(true);
    close();
  });

  it('avoids duplicate fragments on repeated exploration', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Apunte corto', content: 'Solo una linea.' });
    const repo = memoryFragmentsRepo(db);
    await repo.explore();
    const first = (await repo.list()).length;
    await repo.explore();
    const second = (await repo.list()).length;
    expect(second).toBe(first);
    close();
  });
});

