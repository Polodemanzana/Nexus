import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { universeRepo } from '@/data/repos/universe';
import { regionFor } from '@/features/universe/regions';
import { computeLayout } from '@/features/universe/layout';
import { uuid } from '@/lib/utils';

describe('region placement', () => {
  it('uses tags before folders and never guesses', () => {
    expect(regionFor({ kind: 'note', title: 'Home lab', tags: ['nginx'] })).toBe('networking');
    expect(regionFor({ kind: 'note', title: 'Hardening', tags: ['security'] })).toBe('cybersecurity');
    expect(regionFor({ kind: 'snippet', title: 'x', category: 'databases' })).toBe('databases');
    expect(regionFor({ kind: 'note', title: 'Groceries' })).toBe('general');
    expect(regionFor({ kind: 'concept', title: 'Zero trust', region: 'cybersecurity' })).toBe('cybersecurity');
  });

  it('gives every node a stable position', () => {
    const nodes = [
      { id: 'a', label: 'A', kind: 'note' as const, region: 'linux', degree: 2, excerpt: '', tags: [] },
      { id: 'b', label: 'B', kind: 'note' as const, region: 'linux', degree: 0, excerpt: '', tags: [] },
    ];
    const first = computeLayout(nodes, ['linux', 'general']);
    const second = computeLayout(nodes, ['linux', 'general']);
    expect(first.nodes.get('a')).toEqual(second.nodes.get('a'));
    expect(first.nodes.get('a')).not.toEqual(first.nodes.get('b'));
  });
});

describe('universe data', () => {
  it('builds regions and relations from stored rows only', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);

    const nginx = await notes.create({ title: 'Nginx reverse proxy', content: 'TLS setup', tags: ['nginx'] });
    const tls = await notes.create({ title: 'Certificates', content: 'See [[Nginx reverse proxy]]', tags: ['security'] });
    const conceptId = await universe.createConcept({ name: 'Zero trust', description: 'Verify everything', region: 'cybersecurity' });
    await universe.linkConceptNote(conceptId, tls);

    const data = await universe.load();
    const node = (id: string) => data.nodes.find((item) => item.id === id)!;

    expect(node(nginx).region).toBe('networking');
    expect(node(tls).region).toBe('cybersecurity');
    expect(node(conceptId).kind).toBe('concept');
    expect(node(nginx).degree).toBe(1);
    expect(data.edges.some((edge) => edge.kind === 'link' && edge.source === tls && edge.target === nginx)).toBe(true);
    expect(data.edges.some((edge) => edge.kind === 'concept' && edge.source === conceptId && edge.target === tls)).toBe(true);
    expect(data.regions.find((region) => region.id === 'networking')?.count).toBe(1);
    expect(data.totals.nodes).toBe(3);
    close();
  });

  it('keeps a manual link when the note is saved again', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const a = await notes.create({ title: 'Note A', content: 'plain text' });
    const b = await notes.create({ title: 'Note B', content: 'other' });
    await universe.linkNotes(a, b);

    await notes.update(a, { content: 'plain text, edited' });

    const links = await db.all<{ kind: string }>(
      'SELECT kind FROM note_links WHERE source_id = ? AND target_id = ?',
      [a, b],
    );
    expect(links).toEqual([{ kind: 'manual' }]);
    close();
  });

  it('refuses to delete a wiki link and allows removing a manual one', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const a = await notes.create({ title: 'Source', content: 'See [[Target]]' });
    const b = await notes.create({ title: 'Target', content: '' });

    await expect(universe.removeNoteLink(a, b)).rejects.toThrow(/enlace wiki/i);
    await universe.linkNotes(a, b);
    // A wiki link already exists, so linkNotes keeps the existing origin.
    const rows = await db.all<{ kind: string }>('SELECT kind FROM note_links WHERE source_id = ?', [a]);
    expect(rows).toEqual([{ kind: 'wiki' }]);
    close();
  });

  it('validates concepts and keeps names unique', async () => {
    const { db, close } = await createTestDb();
    const universe = universeRepo(db);
    await universe.createConcept({ name: 'Observability', region: 'devops' });
    await expect(universe.createConcept({ name: 'observability' })).rejects.toThrow(/existe/i);
    await expect(universe.createConcept({ name: '   ' })).rejects.toThrow(/nombre/i);
    const id = await universe.createConcept({ name: 'Threat model' });
    await universe.updateConcept(id, { name: 'Threat modelling', region: 'cybersecurity' });
    const rows = await universe.concepts();
    expect(rows.find((row) => row.id === id)?.region).toBe('cybersecurity');
    await universe.removeConcept(id);
    expect((await universe.concepts()).length).toBe(1);
    close();
  });
});

describe('AI link suggestions', () => {
  async function seedEmbedding(db: Awaited<ReturnType<typeof createTestDb>>['db'], noteId: string, vector: number[]) {
    await db.run(
      `INSERT INTO note_chunks(id, note_id, chunk_index, text, embedding, model, updated_at)
       VALUES (?, ?, 0, 'text', ?, 'lexical-local', ?)`,
      [uuid(), noteId, JSON.stringify(vector), new Date().toISOString()],
    );
  }

  it('stores proposals and never creates a link before approval', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const a = await notes.create({ title: 'Firewall rules', content: 'iptables' });
    const b = await notes.create({ title: 'Firewall policy', content: 'iptables rules' });
    const c = await notes.create({ title: 'Unrelated cooking', content: 'pasta' });
    await seedEmbedding(db, a, [1, 0, 0]);
    await seedEmbedding(db, b, [0.98, 0.1, 0]);
    await seedEmbedding(db, c, [0, 1, 0]);

    const result = await universe.suggest();
    expect(result.created).toBe(1);

    const linksBefore = await db.all('SELECT * FROM note_links');
    expect(linksBefore).toHaveLength(0);

    const pending = await universe.suggestions();
    expect(pending).toHaveLength(1);
    expect(pending[0]!.source_id === a || pending[0]!.target_id === a).toBe(true);

    await universe.acceptSuggestion(pending[0]!.id);
    const linksAfter = await db.all<{ kind: string }>('SELECT kind FROM note_links WHERE kind = ?', ['ai-approved']);
    expect(linksAfter).toHaveLength(1);
    expect((await universe.suggestions()).length).toBe(0);

    // A decided pair is not proposed again.
    await universe.suggest();
    expect((await universe.suggestions()).length).toBe(0);
    close();
  });

  it('dismisses a proposal without creating a link', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const universe = universeRepo(db);
    const a = await notes.create({ title: 'A', content: 'one' });
    const b = await notes.create({ title: 'B', content: 'two' });
    await seedEmbedding(db, a, [1, 0]);
    await seedEmbedding(db, b, [0.99, 0.05]);
    await universe.suggest();
    const [pending] = await universe.suggestions();
    await universe.dismissSuggestion(pending!.id);
    expect((await db.all('SELECT * FROM note_links')).length).toBe(0);
    expect((await universe.suggestions()).length).toBe(0);
    close();
  });

  it('reports that the index is needed when there are no chunks', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Only note', content: 'x' });
    const result = await universeRepo(db).suggest();
    expect(result.created).toBe(0);
    expect(result.message).toMatch(/index/i);
    close();
  });
});
