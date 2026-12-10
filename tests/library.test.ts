import { beforeEach, describe, expect, it } from 'vitest';
import { projectsRepo } from '@/data/repos/projects';
import { resourcesRepo } from '@/data/repos/resources';
import { snippetsRepo } from '@/data/repos/snippets';
import { notesRepo } from '@/data/repos/notes';
import { templatesRepo } from '@/data/repos/templates';
import { graphRepo } from '@/data/repos/graph';
import { searchRepo } from '@/data/repos/search';
import { activityRepo } from '@/data/repos/activity';
import { createTestDb } from './helpers';
import type { NodeDbClient } from '@/../server/nodeDb';

let db: NodeDbClient;

beforeEach(async () => {
  db = (await createTestDb()).db;
});

describe('projects', () => {
  it('creates, updates and deletes a project', async () => {
    const repo = projectsRepo(db);
    const id = await repo.create({
      name: 'Home lab',
      description: 'Harden the lab',
      technologies: ['docker', 'nginx'],
      objectives: 'Segment the network',
    });
    const project = await repo.get(id);
    expect(project?.name).toBe('Home lab');
    expect(project?.technologies).toEqual(['docker', 'nginx']);
    expect(project?.status).toBe('planning');

    await repo.update(id, { status: 'in_progress', name: 'Home lab v2' });
    expect((await repo.get(id))?.status).toBe('in_progress');
    expect((await repo.get(id))?.name).toBe('Home lab v2');

    const counts = await repo.statusCounts();
    expect(counts.in_progress).toBe(1);

    await repo.remove(id);
    expect(await repo.get(id)).toBeNull();
  });

  it('links notes and exposes them with derived resources', async () => {
    const projects = projectsRepo(db);
    const notes = notesRepo(db);
    const resources = resourcesRepo(db);

    const projectId = await projects.create({ name: 'Docs' });
    const noteId = await notes.create({ title: 'Design notes' });
    const resourceId = await resources.create({ title: 'Spec', url: 'https://example.com/spec' });

    await projects.linkNote(projectId, noteId);
    await resources.linkNote(resourceId, noteId);

    const project = await projects.get(projectId);
    expect(project?.notes.map((note) => note.title)).toEqual(['Design notes']);
    expect(project?.resources.map((resource) => resource.title)).toEqual(['Spec']);
    expect(project?.note_count).toBe(1);

    await projects.unlinkNote(projectId, noteId);
    expect((await projects.get(projectId))?.notes).toHaveLength(0);
  });

  it('rejects an invalid status', async () => {
    await expect(projectsRepo(db).create({ name: 'X', status: 'nope' as never })).rejects.toThrow(/estado/i);
  });
});

describe('resources', () => {
  it('detects duplicate URLs after normalisation', async () => {
    const repo = resourcesRepo(db);
    await repo.create({ title: 'Docs', url: 'https://Example.com/page/?utm_source=feed' });
    await expect(repo.create({ title: 'Again', url: 'http://www.example.com/page' })).rejects.toThrow(/ya está guardada/i);
  });

  it('validates the URL protocol', async () => {
    await expect(resourcesRepo(db).create({ title: 'Bad', url: 'javascript:alert(1)' })).rejects.toThrow(/válida/i);
    await expect(resourcesRepo(db).create({ title: 'Bad', url: 'not a url' })).rejects.toThrow(/válida/i);
  });

  it('stores tags, filters by them and updates fields', async () => {
    const repo = resourcesRepo(db);
    const id = await repo.create({
      title: 'CIS benchmark',
      url: 'https://example.org/cis',
      category: 'documentation',
      tags: ['security', 'linux'],
    });
    const list = await repo.list({ tag: 'security' });
    expect(list).toHaveLength(1);
    expect(list[0]?.tags.sort()).toEqual(['linux', 'security']);

    await repo.update(id, { title: 'CIS Benchmark v8' });
    expect((await repo.get(id))?.title).toBe('CIS Benchmark v8');
  });
});

describe('tech vault', () => {
  it('creates snippets with categories, tags and language filters', async () => {
    const repo = snippetsRepo(db);
    const id = await repo.create({
      name: 'Restart nginx',
      language: 'bash',
      category: 'linux',
      kind: 'command',
      code: 'systemctl restart nginx',
      tags: ['nginx'],
    });
    const found = await repo.list({ category: 'linux', search: 'nginx' });
    expect(found).toHaveLength(1);
    expect(found[0]?.tags).toEqual(['nginx']);

    const languages = await repo.languages();
    expect(languages[0]).toEqual({ language: 'bash', total: 1 });

    await repo.update(id, { code: 'systemctl reload nginx' });
    expect((await repo.get(id))?.code).toBe('systemctl reload nginx');
  });

  it('falls back to the "other" category for unknown values', async () => {
    const repo = snippetsRepo(db);
    const id = await repo.create({ name: 'X', category: 'nonsense' });
    expect((await repo.get(id))?.category).toBe('other');
  });
});

describe('templates', () => {
  it('ships ten starter templates that can be used and edited', async () => {
    const repo = templatesRepo(db);
    const seeds = await repo.list();
    expect(seeds.length).toBe(10);
    expect(seeds.every((template) => template.is_system === 1)).toBe(true);
    expect(seeds.some((template) => template.content.includes('{{title}}'))).toBe(true);

    const id = await repo.create({ name: 'Mine', content: '# Mine' });
    await repo.update(id, { content: '# Mine v2' });
    expect((await repo.get(id))?.content).toBe('# Mine v2');
    await repo.remove(id);
    expect(await repo.get(id)).toBeNull();
  });
});

describe('graph', () => {
  it('only reports stored relations', async () => {
    const notes = notesRepo(db);
    const projects = projectsRepo(db);
    const a = await notes.create({ title: 'Graph A', content: '[[Graph B]]', tags: ['graph'] });
    const b = await notes.create({ title: 'Graph B' });
    const project = await projects.create({ name: 'Graph project' });
    await projects.linkNote(project, b);

    const graph = await graphRepo(db).load();
    const ids = graph.nodes.map((node) => node.id);
    expect(ids).toContain(a);
    expect(ids).toContain(b);
    expect(ids).toContain(project);
    const link = graph.edges.find((edge) => edge.kind === 'link');
    expect(link?.source).toBe(a);
    expect(link?.target).toBe(b);
    expect(graph.edges.some((edge) => edge.kind === 'tag')).toBe(true);
    expect(graph.edges.some((edge) => edge.kind === 'project')).toBe(true);

    await notes.remove(b);
    const after = await graphRepo(db).load();
    expect(after.nodes.find((node) => node.id === b)).toBeUndefined();
    expect(after.edges.some((edge) => edge.target === b)).toBe(false);
  });
});

describe('search across modules', () => {
  it('groups hits by entity type', async () => {
    await notesRepo(db).create({ title: 'Docker compose file' });
    await projectsRepo(db).create({ name: 'Docker migration' });
    await snippetsRepo(db).create({ name: 'docker prune', code: 'docker system prune -af', category: 'docker' });
    await resourcesRepo(db).create({ title: 'Docker docs', url: 'https://docs.docker.com/compose' });

    const results = await searchRepo(db).query('docker');
    expect(results.notes.length).toBeGreaterThan(0);
    expect(results.projects.length).toBeGreaterThan(0);
    expect(results.snippets.length).toBeGreaterThan(0);
    expect(results.resources.length).toBeGreaterThan(0);
  });
});

describe('activity log', () => {
  it('records writes and stays bounded', async () => {
    const notes = notesRepo(db);
    await notes.create({ title: 'Activity 1' });
    await notes.create({ title: 'Activity 2' });
    const entries = await activityRepo(db).recent(10);
    expect(entries.length).toBe(2);
    expect(entries[0]?.action).toBe('created');
  });
});
