import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { projectsRepo } from '@/data/repos/projects';
import { universeRepo } from '@/data/repos/universe';
import { memoryFragmentsRepo } from '@/data/repos/memoryFragments';
import { computeEagleVision } from '@/features/eagleVision/perception';

describe('Eagle Vision perception', () => {
  it('returns all five modes for an empty library', async () => {
    const { db, close } = await createTestDb();
    const universe = universeRepo(db);
    const data = await universe.load();
    const notes = await notesRepo(db).list({});
    const projects = await projectsRepo(db).list({});
    const fragments = await memoryFragmentsRepo(db).list();
    const result = computeEagleVision({
      universe: data,
      notes: notes.map((n) => ({ id: n.id, title: n.title, content: n.content, word_count: n.word_count })),
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        status: p.status,
        technologies: p.technologies,
        objectives: p.objectives,
        documentation: p.documentation,
      })),
      memoryFragments: fragments,
      animus: null,
    });
    for (const mode of ['connections', 'discoveries', 'anomalies', 'memories', 'objectives'] as const) {
      expect(Array.isArray(result[mode])).toBe(true);
    }
    close();
  });

  it('CONNECTIONS only lists real relations', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const a = await notes.create({ title: 'Note A', content: 'hello' });
    const b = await notes.create({ title: 'Note B', content: 'world' });
    await universe.linkNotes(a, b);

    const data = await universe.load();
    const noteList = await notes.list({});
    const projects = await projectsRepo(db).list({});
    const fragments = await memoryFragmentsRepo(db).list();
    const result = computeEagleVision({
      universe: data,
      notes: noteList.map((n) => ({ id: n.id, title: n.title, content: n.content, word_count: n.word_count })),
      projects: projects.map((p) => ({
        id: p.id, name: p.name, description: p.description, status: p.status,
        technologies: p.technologies, objectives: p.objectives, documentation: p.documentation,
      })),
      memoryFragments: fragments,
      animus: null,
    });

    const edgePairs = new Set(data.edges.filter((e) => e.kind !== 'suggestion').map((e) => [e.source, e.target].sort().join('|')));
    // Verify each connection item references an existing node with edges.
    const nodeIds = new Set(data.nodes.map((n) => n.id));
    for (const item of result.connections) {
      const nodeId = item.id.replace(/^conn:/, '');
      expect(nodeIds.has(nodeId)).toBe(true);
      for (const c of item.connections) {
        expect(nodeIds.has(c)).toBe(true);
        expect(edgePairs.has([nodeId, c].sort().join('|'))).toBe(true);
      }
    }
    expect(result.connections.length).toBeGreaterThan(0);
    close();
  });

  it('ANOMALIES detects empty notes', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Empty note', content: '' });
    const universe = universeRepo(db);
    const data = await universe.load();
    const noteList = await notes.list({});
    const projects = await projectsRepo(db).list({});
    const fragments = await memoryFragmentsRepo(db).list();
    const result = computeEagleVision({
      universe: data,
      notes: noteList.map((n) => ({ id: n.id, title: n.title, content: n.content, word_count: n.word_count })),
      projects: projects.map((p) => ({
        id: p.id, name: p.name, description: p.description, status: p.status,
        technologies: p.technologies, objectives: p.objectives, documentation: p.documentation,
      })),
      memoryFragments: fragments,
      animus: null,
    });
    expect(result.anomalies.some((a) => a.kind === 'note' && a.severity === 'high')).toBe(true);
    close();
  });

  it('MEMORIES reflects saved fragments', async () => {
    const { db, close } = await createTestDb();
    const repo = memoryFragmentsRepo(db);
    await repo.create({
      category: 'discovery',
      title: 'Eagle finding',
      description: 'desc',
      reason: 'reason',
      noteIds: [],
      projectIds: [],
      tags: [],
      status: 'new',
    });
    const fragments = await repo.list();
    const universe = universeRepo(db);
    const data = await universe.load();
    const notes = await notesRepo(db).list({});
    const projects = await projectsRepo(db).list({});
    const result = computeEagleVision({
      universe: data,
      notes: notes.map((n) => ({ id: n.id, title: n.title, content: n.content, word_count: n.word_count })),
      projects: projects.map((p) => ({
        id: p.id, name: p.name, description: p.description, status: p.status,
        technologies: p.technologies, objectives: p.objectives, documentation: p.documentation,
      })),
      memoryFragments: fragments,
      animus: null,
    });
    expect(result.memories.length).toBe(1);
    expect(result.memories[0]!.title).toBe('Eagle finding');
    close();
  });

  it('OBJECTIVES includes project objectives', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    await projects.create({
      name: 'P1',
      description: 'd',
      status: 'in_progress',
      objectives: 'Finish the thing',
      documentation: '',
    });
    const projectList = await projects.list({ status: 'all' });
    const universe = universeRepo(db);
    const data = await universe.load();
    const notes = await notesRepo(db).list({});
    const fragments = await memoryFragmentsRepo(db).list();
    const result = computeEagleVision({
      universe: data,
      notes: notes.map((n) => ({ id: n.id, title: n.title, content: n.content, word_count: n.word_count })),
      projects: projectList.map((p) => ({
        id: p.id, name: p.name, description: p.description, status: p.status,
        technologies: p.technologies, objectives: p.objectives, documentation: p.documentation,
      })),
      memoryFragments: fragments,
      animus: null,
    });
    expect(result.objectives.some((o) => o.kind === 'project')).toBe(true);
    close();
  });

  it('DISCOVERIES finds isolated nodes', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Lone note', content: 'alone' });
    const universe = universeRepo(db);
    const data = await universe.load();
    const noteList = await notes.list({});
    const projects = await projectsRepo(db).list({});
    const fragments = await memoryFragmentsRepo(db).list();
    const result = computeEagleVision({
      universe: data,
      notes: noteList.map((n) => ({ id: n.id, title: n.title, content: n.content, word_count: n.word_count })),
      projects: projects.map((p) => ({
        id: p.id, name: p.name, description: p.description, status: p.status,
        technologies: p.technologies, objectives: p.objectives, documentation: p.documentation,
      })),
      memoryFragments: fragments,
      animus: null,
    });
    expect(result.discoveries.some((d) => d.kind === 'note' && d.subtitle?.includes('aislado'))).toBe(true);
    close();
  });
});