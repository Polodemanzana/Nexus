import { beforeEach, describe, expect, it } from 'vitest';
import { notesRepo } from '@/data/repos/notes';
import { foldersRepo } from '@/data/repos/folders';
import { tagsRepo } from '@/data/repos/tags';
import { searchRepo } from '@/data/repos/search';
import { createTestDb } from './helpers';
import type { NodeDbClient } from '@/../server/nodeDb';

let db: NodeDbClient;
let notes: ReturnType<typeof notesRepo>;
let folders: ReturnType<typeof foldersRepo>;

beforeEach(async () => {
  const context = await createTestDb();
  db = context.db;
  notes = notesRepo(db);
  folders = foldersRepo(db);
});

describe('notes CRUD', () => {
  it('creates, reads and updates a note', async () => {
    const id = await notes.create({ title: 'First note', content: '# Hello\n\nSome **markdown**.' });
    const note = await notes.get(id);
    expect(note).not.toBeNull();
    expect(note?.title).toBe('First note');
    expect(note?.word_count).toBeGreaterThan(0);
    expect(note?.tags).toEqual([]);

    await notes.update(id, { title: 'Renamed', content: 'Changed body' });
    const updated = await notes.get(id);
    expect(updated?.title).toBe('Renamed');
    expect(updated?.content).toBe('Changed body');
  });

  it('rejects an empty note title by falling back to a default', async () => {
    const id = await notes.create({ title: '   ' });
    const note = await notes.get(id);
    expect(note?.title).toBe('Nota sin título');
  });

  it('deletes a note', async () => {
    const id = await notes.create({ title: 'Throwaway' });
    await notes.remove(id);
    expect(await notes.get(id)).toBeNull();
  });

  it('duplicates a note with its tags', async () => {
    const id = await notes.create({ title: 'Original', content: 'body', tags: ['alpha'] });
    const copyId = await notes.duplicate(id);
    const copy = await notes.get(copyId);
    expect(copy?.title).toBe('Original (copy)');
    expect(copy?.tags).toEqual(['alpha']);
  });

  it('archives and restores a note', async () => {
    const id = await notes.create({ title: 'Archive me' });
    await notes.setStatus(id, 'archived');
    expect((await notes.get(id))?.status).toBe('archived');
    expect(await notes.list({ status: 'active' })).toHaveLength(0);
    expect(await notes.list({ status: 'archived' })).toHaveLength(1);
    await notes.setStatus(id, 'active');
    expect(await notes.list({ status: 'active' })).toHaveLength(1);
  });

  it('moves notes between folders, including bulk moves', async () => {
    const parent = await folders.create({ name: 'Lab' });
    const child = await folders.create({ name: 'Docker', parentId: parent });
    const a = await notes.create({ title: 'A' });
    const b = await notes.create({ title: 'B' });
    await notes.move(a, child);
    await notes.moveMany([b], parent);
    expect((await notes.get(a))?.folder_id).toBe(child);
    expect((await notes.get(b))?.folder_id).toBe(parent);

    const inParentTree = await notes.list({ folderId: parent, includeDescendants: true });
    expect(inParentTree.map((note) => note.title).sort()).toEqual(['A', 'B']);
  });
});

describe('note relations', () => {
  it('resolves [[wiki links]] and exposes backlinks', async () => {
    const target = await notes.create({ title: 'Backups', content: 'Backup policy' });
    const source = await notes.create({
      title: 'Nginx',
      content: 'See [[Backups]] and [[backups|the backup plan]] for details.',
    });

    const targetDetail = await notes.get(target);
    expect(targetDetail?.backlinks.map((link) => link.id)).toEqual([source]);

    const sourceDetail = await notes.get(source);
    expect(sourceDetail?.outgoing.map((link) => link.id)).toEqual([target]);

    // Duplicate links in the text must not create duplicate edges.
    await notes.update(source, { content: '[[Backups]] [[Backups]]' });
    expect((await notes.get(target))?.backlinks).toHaveLength(1);
  });

  it('removes links when the text changes', async () => {
    const target = await notes.create({ title: 'Target' });
    const source = await notes.create({ title: 'Source', content: '[[Target]]' });
    await notes.update(source, { content: 'no links now' });
    expect((await notes.get(target))?.backlinks).toHaveLength(0);
  });

  it('removes links when the source note is deleted', async () => {
    const target = await notes.create({ title: 'Stays' });
    const source = await notes.create({ title: 'Goes', content: '[[Stays]]' });
    await notes.remove(source);
    expect((await notes.get(target))?.backlinks).toHaveLength(0);
  });
});

describe('tags', () => {
  it('creates tags, reuses them and cleans unused ones', async () => {
    const a = await notes.create({ title: 'A', tags: ['Linux', 'docker'] });
    const b = await notes.create({ title: 'B', tags: ['linux'] });
    const list = await tagsRepo(db).all();
    expect(list.map((tag) => tag.name).sort()).toEqual(['docker', 'linux']);
    expect(list.find((tag) => tag.name === 'linux')?.note_count).toBe(2);

    await notes.update(b, { tags: [] });
    await notes.update(a, { tags: ['docker'] });
    expect((await tagsRepo(db).all()).map((tag) => tag.name)).toEqual(['docker']);

    // tag names are normalised to lower case
    await notes.update(a, { tags: ['DOCKER', 'Kubernetes'] });
    expect((await notes.get(a))?.tags).toEqual(['docker', 'kubernetes']);
  });

  it('filters notes by tag', async () => {
    await notes.create({ title: 'With tag', tags: ['networking'] });
    await notes.create({ title: 'Without tag' });
    const filtered = await notes.list({ tag: 'networking' });
    expect(filtered.map((note) => note.title)).toEqual(['With tag']);
  });
});

describe('folders', () => {
  it('creates a folder tree and rejects duplicates', async () => {
    const parent = await folders.create({ name: 'Security' });
    await folders.create({ name: 'Recon', parentId: parent });
    await expect(folders.create({ name: 'security' })).rejects.toThrow(/ya existe/i);
    const tree = await folders.tree();
    expect(tree.some((node) => node.name === 'Security' && node.children.length === 1)).toBe(true);
  });

  it('prevents folder cycles', async () => {
    const a = await folders.create({ name: 'A' });
    const b = await folders.create({ name: 'B', parentId: a });
    await expect(folders.reparent(a, b)).rejects.toThrow(/bucle/i);
  });

  it('keeps notes when their folder is deleted', async () => {
    const folder = await folders.create({ name: 'Temp' });
    const noteId = await notes.create({ title: 'Inside', folderId: folder });
    await folders.remove(folder);
    expect((await notes.get(noteId))?.folder_id).toBeNull();
  });

  it('refuses to delete a system folder', async () => {
    const inbox = await folders.ensureFolder('Bandeja de entrada');
    await expect(folders.remove(inbox)).rejects.toThrow(/carpetas del sistema/i);
  });
});

describe('search', () => {
  it('finds notes by title and content with FTS5', async () => {
    await notes.create({ title: 'PostgreSQL tuning', content: 'shared_buffers and work_mem settings' });
    await notes.create({ title: 'Unrelated', content: 'nothing here' });
    const results = await searchRepo(db).query('work_mem');
    expect(results.notes.map((hit) => hit.title)).toEqual(['PostgreSQL tuning']);
    expect(results.notes[0]?.excerpt).toContain('work_mem');
  });

  it('supports prefix search and tag lookup', async () => {
    await notes.create({ title: 'Kubernetes ingress', tags: ['networking'] });
    const byPrefix = await searchRepo(db).query('kuber');
    expect(byPrefix.notes).toHaveLength(1);
    const byTag = await searchRepo(db).query('network');
    expect(byTag.tags.map((hit) => hit.title)).toContain('networking');
  });

  it('rebuilds the index without losing entries', async () => {
    await notes.create({ title: 'Rebuild me', content: 'unique-token-xyz' });
    const search = searchRepo(db);
    await search.rebuild();
    const results = await search.query('unique-token-xyz');
    expect(results.notes).toHaveLength(1);
  });

  it('ignores FTS syntax from user input', async () => {
    await notes.create({ title: 'Safe', content: 'hello' });
    const results = await searchRepo(db).query('" OR 1=1 --');
    expect(results.notes).toHaveLength(0);
  });
});

describe('dashboard data', () => {
  it('counts real rows only', async () => {
    const { dashboardRepo } = await import('@/data/repos/dashboard');
    const before = await dashboardRepo(db).load();
    expect(before.totals.notes).toBe(0);
    await notes.create({ title: 'One', tags: ['x'], isFavorite: true });
    const after = await dashboardRepo(db).load();
    expect(after.totals.notes).toBe(1);
    expect(after.totals.favorites).toBe(1);
    expect(after.favorites[0]?.title).toBe('One');
    expect(after.recentActivity[0]?.entity_type).toBe('note');
  });
});
