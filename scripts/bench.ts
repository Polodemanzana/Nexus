/**
 * Performance probe: seeds a temporary library and times the operations the UI
 * uses most. Results are per call, in milliseconds, on this machine.
 *
 * Usage: npx tsx scripts/bench.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-bench-'));
process.env.NEXUS_DATA_DIR = dataDir;

const { openDatabase } = await import('../server/nodeDb');
const { notesRepo } = await import('../src/data/repos/notes');
const { dashboardRepo } = await import('../src/data/repos/dashboard');
const { searchRepo } = await import('../src/data/repos/search');
const { graphRepo } = await import('../src/data/repos/graph');
const { universeRepo } = await import('../src/data/repos/universe');
const { resourcesRepo } = await import('../src/data/repos/resources');
const { projectsRepo } = await import('../src/data/repos/projects');
const { foldersRepo } = await import('../src/data/repos/folders');

const handle = await openDatabase(path.join(dataDir, 'nexus.db'));
const db = handle.client;

const longBody = (index: number) =>
  [
    `# Note ${index}`,
    '',
    'Setup the home lab gateway with nginx and TLS. This paragraph is repeated to',
    'simulate a long note with prose, lists and code blocks.',
    '',
    '```bash',
    'sudo nginx -t && sudo systemctl reload nginx',
    'journalctl -u nginx --since "1 hour ago"',
    '```',
    '',
    ...Array.from({ length: 40 }, (_, line) => `Line ${line}: docker compose up -d service-${index}.`),
    '',
    'See [[Nginx reverse proxy]] and [[Backups]] for the details.',
  ].join('\n');

async function time(label: string, rounds: number, run: () => Promise<unknown>): Promise<number> {
  await run();
  const start = process.hrtime.bigint();
  for (let i = 0; i < rounds; i += 1) await run();
  const ms = Number(process.hrtime.bigint() - start) / 1e6 / rounds;
  console.log(`  ${label.padEnd(42)} ${ms.toFixed(2)} ms`);
  return ms;
}

async function seed(target: number) {
  const folders = foldersRepo(db);
  const inbox = await folders.ensureFolder('Bandeja de entrada');
  const existing = Number(((await db.all('SELECT COUNT(*) AS total FROM notes'))[0] as { total: number }).total);
  if (existing >= target) return;
  const { uuid } = await import('../src/lib/utils');
  const statements: { sql: string; params: (string | number | null)[] }[] = [];
  const tagIds = ['bench-tag-a', 'bench-tag-b'];
  for (const [index, id] of tagIds.entries()) {
    statements.push({
      sql: 'INSERT OR IGNORE INTO tags(id, name, color, created_at) VALUES (?, ?, NULL, ?)',
      params: [id, `bench-tag-${index}`, new Date().toISOString()],
    });
  }
  for (let i = existing; i < target; i += 1) {
    const id = uuid();
    const when = new Date(Date.now() - i * 1000).toISOString();
    statements.push({
      sql: `INSERT INTO notes(id, title, content, folder_id, status, is_favorite, word_count, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'active', 0, 1, ?, ?)`,
      params: [id, i === 0 ? 'Nginx reverse proxy' : i === 1 ? 'Backups' : `Note ${i}`, longBody(i), inbox, when, when],
    });
    statements.push({
      sql: 'INSERT OR IGNORE INTO note_tags(note_id, tag_id) VALUES (?, ?)',
      params: [id, tagIds[i % 2]!],
    });
  }
  for (let index = 0; index < statements.length; index += 500) {
    await db.batch(statements.slice(index, index + 500));
  }
  // Every note links to the third note, so backlinks and the graph have data.
  const ids = await db.all<{ id: string }>('SELECT id FROM notes ORDER BY created_at LIMIT 3');
  if (ids.length >= 3) {
    await db.run(
      `INSERT OR IGNORE INTO note_links(source_id, target_id, created_at)
       SELECT n.id, ?, n.updated_at FROM notes n WHERE n.id <> ?`,
      [ids[2]!.id, ids[2]!.id],
    );
  }
}

async function run(size: number) {
  console.log(`\n=== ${size} notes ===`);
  await seed(size);
  const notes = notesRepo(db);
  const dashboard = dashboardRepo(db);
  const search = searchRepo(db);
  const graph = graphRepo(db);
  const resources = resourcesRepo(db);
  const projects = projectsRepo(db);

  await time('dashboard.load()', 10, () => dashboard.load());
  await time('notes.list({limit:200})', 10, () => notes.list({ limit: 200 }));
  const page = await notes.list({ limit: 1, sort: 'updated' });
  const id = page[0]?.id ?? '';
  await time('notes.get() with links+tags', 10, () => notes.get(id));
  await time("search.query('nginx')", 10, () => search.query('nginx'));
  await time("search.query('docker compose')", 5, () => search.query('docker compose'));
  await time('graph.load()', 5, () => graph.load());
  const universe = universeRepo(db);
  await time('universe.load()', 5, () => universe.load());
  await time('resources.list()', 5, () => resources.list());
  await time('projects.list()', 5, () => projects.list());
  await time('notes.update() (autosave, 1 link)', 5, () =>
    notes.update(id, { content: `${longBody(0)}\n\nextra ${Date.now()}` }),
  );
  const heavy = `${longBody(0)}\n${Array.from({ length: 60 }, (_, i) => `[[Note ${i}]]`).join(' ')}`;
  await time('notes.update() (60 wiki links)', 3, () => notes.update(id, { content: `${heavy}\n${Date.now()}` }));
  await time('notes.create()', 3, () => notes.create({ title: `Bench ${Date.now()}`, content: 'hello', folderId: null }));
  await time('notes.update() (title change -> re-resolve)', 3, () =>
    notes.update(id, { title: `Nginx reverse proxy ${Date.now() % 1000}` }),
  );

  const stats = await db.all<{ total: number; bytes: number }>(
    'SELECT COUNT(*) AS total, SUM(LENGTH(content)) AS bytes FROM notes',
  );
  const file = path.join(dataDir, 'nexus.db');
  console.log(`  notes=${stats[0]?.total} content=${stats[0]?.bytes} bytes, db=${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
}

for (const size of [100, 1000, 5000]) await run(size);

handle.close();
fs.rmSync(dataDir, { recursive: true, force: true });
