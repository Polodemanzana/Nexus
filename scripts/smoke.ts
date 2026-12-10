/**
 * End-to-end smoke test against a running NEXUS API.
 * It exercises the same HTTP surface the desktop window uses and prints the
 * results. Run with: npx tsx scripts/smoke.ts [baseUrl]
 */
const base = process.argv[2] ?? 'http://127.0.0.1:3000';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'x-nexus-client': 'web',
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const body = (await response.json()) as { ok: boolean; data?: T; error?: { message: string } };
  if (!body.ok) throw new Error(`${path}: ${body.error?.message ?? 'failed'}`);
  return body.data as T;
}

const sql = <T>(statement: string, params: (string | number | null)[] = []) =>
  call<T[]>('/api/db', { method: 'POST', body: JSON.stringify({ op: 'all', sql: statement, params }) });

const run = (statement: string, params: (string | number | null)[] = []) =>
  call<{ changes: number }>('/api/db', { method: 'POST', body: JSON.stringify({ op: 'run', sql: statement, params }) });

function check(label: string, condition: boolean, detail = ''): void {
  const mark = condition ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!condition) process.exitCode = 1;
}

const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const now = new Date().toISOString();

async function main(): Promise<void> {
  const health = await call<{ status: string }>('/api/health');
  check('health', health.status === 'ok');

  // Fresh notes with a real [[link]] between them.
  const backups = id('note');
  const nginx = id('note');
  await run(
    `INSERT INTO notes(id, title, content, folder_id, status, is_favorite, word_count, created_at, updated_at)
     VALUES (?, 'Backups', 'Restore the gateway from the nightly snapshot. Run [[Nginx reverse proxy]] checks after a restore.', 'folder-knowledge', 'active', 1, 20, ?, ?)`,
    [backups, now, now],
  );
  await run(
    `INSERT INTO notes(id, title, content, folder_id, status, is_favorite, word_count, created_at, updated_at)
     VALUES (?, 'Nginx reverse proxy', 'nginx -t && systemctl reload nginx. See [[Backups]].', 'folder-knowledge', 'active', 0, 12, ?, ?)`,
    [nginx, now, now],
  );
  await run('INSERT OR IGNORE INTO note_links(source_id, target_id, created_at) VALUES (?, ?, ?)', [backups, nginx, now]);
  await run('INSERT OR IGNORE INTO note_links(source_id, target_id, created_at) VALUES (?, ?, ?)', [nginx, backups, now]);

  const backlinks = await sql<{ source_id: string }>(
    'SELECT source_id FROM note_links WHERE target_id = ?',
    [nginx],
  );
  check('backlink stored', backlinks.length === 1);

  // Search must hit the FTS index maintained by triggers.
  const hits = await sql<{ entity_id: string }>(
    `SELECT entity_id FROM search_index WHERE kind = 'note' AND search_index MATCH '"gateway"'`,
  );
  check('FTS search finds content', hits.some((hit) => hit.entity_id === backups));

  // Project + linked note.
  const project = id('project');
  await run(
    `INSERT INTO projects(id, name, description, status, technologies, objectives, documentation, created_at, updated_at)
     VALUES (?, 'Home lab', 'Harden the home network', 'in_progress', '["docker","nginx"]', 'Segment the network', '# Home lab', ?, ?)`,
    [project, now, now],
  );
  await run('INSERT INTO project_notes(project_id, note_id, created_at) VALUES (?, ?, ?)', [project, nginx, now]);

  // Vault entry.
  const snippet = id('snippet');
  await run(
    `INSERT INTO snippets(id, name, description, language, category, kind, code, tag_string, created_at, updated_at)
     VALUES (?, 'Restart nginx', 'Reload config safely', 'bash', 'linux', 'command', 'sudo nginx -t && sudo systemctl reload nginx', 'nginx', ?, ?)`,
    [snippet, now, now],
  );

  // Attachment upload + download.
  const file = new Blob(['nexus smoke file'], { type: 'text/plain' });
  const upload = await fetch(`${base}/api/files?noteId=${nginx}`, {
    method: 'POST',
    headers: { 'x-nexus-client': 'web', 'content-type': 'text/plain', 'x-filename': 'smoke.txt' },
    body: file,
  }).then((response) => response.json() as Promise<{ ok: boolean; data?: { id: string } }>);
  check('attachment upload', upload.ok && Boolean(upload.data?.id));
  if (upload.data?.id) {
    const raw = await fetch(`${base}/api/files/${upload.data.id}/raw`);
    check('attachment download', (await raw.text()) === 'nexus smoke file');
  }

  // AI: index locally, then ask with generation disabled.
  const indexed = await call<{ chunks: number }>('/api/ai/index', { method: 'POST', body: '{}' });
  check('index built offline', indexed.chunks > 0, `${indexed.chunks} chunks`);

  await call('/api/ai/config', { method: 'PUT', body: JSON.stringify({ enabled: true, provider: 'none' }) });
  const answer = await call<{ answer: string; sources: unknown[] }>('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ question: 'How do I restore the gateway from a snapshot?' }),
  });
  check('retrieval returns sources', answer.sources.length > 0, `${answer.sources.length} sources`);
  check('no invented answer without a model', answer.answer.includes('No hay ningún modelo de IA configurado'));

  const missing = await call<{ answer: string; sources: unknown[] }>('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the capital of Mongolia?' }),
  });
  check(
    'unknown topic is refused',
    missing.sources.length === 0 && missing.answer.toLowerCase().includes('no he encontrado nada'),
  );

  // Backup + validate + export.
  const backup = await call<{ id: string; notes: number }>('/api/backups', { method: 'POST', body: '{}' });
  check('backup created', backup.notes >= 2, backup.id);
  const validation = await call<{ valid: boolean }>(`/api/backups/${backup.id}/validate`, {
    method: 'POST',
    body: '{}',
  });
  check('backup validates', validation.valid);
  const exported = await call<{ notes: number; path: string }>('/api/export', { method: 'POST', body: '{}' });
  check('library export', exported.notes >= 2);

  const report = await call<{ integrity: string; foreignKeyErrors: number }>('/api/maintenance/report');
  check('database integrity', report.integrity === 'ok' && report.foreignKeyErrors === 0);

  // Guard rails.
  const crossSite = await fetch(`${base}/api/db`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
    body: JSON.stringify({ op: 'all', sql: 'SELECT 1', params: [] }),
  });
  check('cross-site write blocked', crossSite.status === 403);

  const attach = await fetch(`${base}/api/db`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nexus-client': 'web' },
    body: JSON.stringify({ op: 'run', sql: "ATTACH DATABASE '/tmp/x.db' AS x", params: [] }),
  });
  check('ATTACH blocked', attach.status === 400);

  const multi = await fetch(`${base}/api/db`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nexus-client': 'web' },
    body: JSON.stringify({ op: 'run', sql: 'DELETE FROM notes; DELETE FROM tags', params: [] }),
  });
  check('multiple statements blocked', multi.status === 400);

  console.log('\nSmoke test finished.');
}

main().catch((error) => {
  console.error('Smoke test failed:', error);
  process.exit(1);
});
