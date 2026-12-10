import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { projectsRepo } from '@/data/repos/projects';
import { resourcesRepo } from '@/data/repos/resources';
import { snippetsRepo } from '@/data/repos/snippets';
import { graphRepo } from '@/data/repos/graph';

describe('graph data', () => {
  it('returns an empty graph on an empty database', async () => {
    const { db, close } = await createTestDb();
    const data = await graphRepo(db).load();
    expect(data.nodes).toEqual([]);
    expect(data.edges).toEqual([]);
    close();
  });

  it('returns only nodes that have a stored relation', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const a = await notes.create({ title: 'Note A', content: 'plain', tags: ['net'] });
    await notes.create({ title: 'Note B', content: 'other' });

    const data = await graphRepo(db).load();
    const ids = data.nodes.map((node) => node.id);
    expect(ids).toContain(a);
    expect(data.edges.some((edge) => edge.kind === 'tag' && edge.source === a)).toBe(true);
    close();
  });

  it('builds manual, project, resource and snippet edges from stored rows', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const projects = projectsRepo(db);
    const resources = resourcesRepo(db);
    const snippets = snippetsRepo(db);

    const note = await notes.create({ title: 'N', content: 'x' });
    const project = await projects.create({ name: 'P', description: '' });
    const resource = await resources.create({ title: 'R', url: 'https://example.com', description: '' });
    const snippet = await snippets.create({ name: 'S', code: 'echo' });
    await projects.linkNote(project, note);
    await resources.linkNote(resource, note);
    await snippets.linkNote(snippet, note);

    const data = await graphRepo(db).load();
    expect(data.edges.some((edge) => edge.kind === 'project' && edge.source === project && edge.target === note)).toBe(true);
    expect(data.edges.some((edge) => edge.kind === 'resource' && edge.source === resource && edge.target === note)).toBe(true);
    expect(data.edges.some((edge) => edge.kind === 'snippet' && edge.source === note && edge.target === snippet)).toBe(true);
    close();
  });
});
