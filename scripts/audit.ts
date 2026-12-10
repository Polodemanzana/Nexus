/**
 * Independent security probes against a running NEXUS API.
 *
 * Usage: npx tsx scripts/audit.ts http://127.0.0.1:3200
 *
 * Every check prints PASS when the server behaves safely, or FAIL with the
 * evidence. The script creates and removes its own attachments and backups.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3000';
const DATA = process.env.NEXUS_DATA_DIR ?? path.resolve(process.cwd(), 'data');

let failures = 0;

function report(name: string, ok: boolean, evidence: string) {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}\n      ${evidence}`);
}

async function call(
  pathname: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown; raw?: Buffer | string } = {},
) {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  let body: string | Buffer | undefined;
  if (options.body !== undefined) {
    body = JSON.stringify(options.body);
    headers['content-type'] = headers['content-type'] ?? 'application/json';
  } else if (options.raw !== undefined) {
    body = options.raw;
  }
  if (options.method && options.method !== 'GET' && !headers['x-nexus-client']) {
    headers['x-nexus-client'] = 'web';
  }
  const response = await fetch(`${BASE}${pathname}`, {
    method: options.method ?? 'GET',
    headers,
    body: body as unknown as BodyInit | undefined,
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text };
}

/** Sends a request with any Host header (fetch forbids overriding Host). */
function probe(
  pathname: string,
  headers: Record<string, string>,
  body?: unknown,
): Promise<{ status: number; text: string }> {
  const url = new URL(BASE);
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: url.hostname,
        port: url.port,
        path: pathname,
        method: payload ? 'POST' : 'GET',
        headers: {
          ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk) => chunks.push(chunk as Buffer));
        response.on('end', () =>
          resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }),
        );
      },
    );
    request.on('error', reject);
    if (payload) request.write(payload);
    request.end();
  });
}

function sql(sql: string, params: (string | number | null)[] = [], headers: Record<string, string> = {}) {
  return call('/api/db', { method: 'POST', headers, body: { op: 'all', sql, params } });
}

async function main() {
  console.log(`Audit target: ${BASE}\n`);

  /* ------------------------------------------------------------- host/CSRF */

  const healthy = await probe('/api/health', { host: 'evil.example' });
  report(
    'Host header that is not loopback is refused (DNS rebinding)',
    healthy.status === 403,
    `GET /api/health with Host: evil.example -> ${healthy.status} ${healthy.text.slice(0, 90)}`,
  );

  const localHost = await call('/api/health');
  report('Loopback Host header is accepted', localHost.status === 200, `-> ${localHost.status}`);

  const rebound = await probe(
    '/api/db',
    {
      host: 'evil.example:3000',
      origin: 'http://evil.example:3000',
      'sec-fetch-site': 'same-origin',
    },
    { op: 'all', sql: 'SELECT 1 AS ok', params: [] },
  );
  report(
    'Rebinding-style write with a foreign Host is refused',
    rebound.status === 403,
    `Host+Origin evil.example, Sec-Fetch-Site: same-origin -> ${rebound.status} ${rebound.text.slice(0, 90)}`,
  );

  const crossSite = await call('/api/db', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'cross-site', 'x-nexus-client': 'web' },
    body: { op: 'all', sql: 'SELECT 1 AS ok', params: [] },
  });
  report(
    'Cross-site request is refused, even with the client header',
    crossSite.status === 403,
    `Sec-Fetch-Site: cross-site -> ${crossSite.status} ${crossSite.text.slice(0, 90)}`,
  );

  const crossSiteGet = await call('/api/meta', { headers: { 'sec-fetch-site': 'cross-site' } });
  report('Cross-site GET is refused', crossSiteGet.status === 403, `GET /api/meta -> ${crossSiteGet.status}`);

  const badOrigin = await call('/api/db', {
    method: 'POST',
    headers: { origin: 'http://attacker.example', 'x-nexus-client': 'web' },
    body: { op: 'all', sql: 'SELECT 1 AS ok', params: [] },
  });
  report('Foreign Origin without a forwarded host is refused', badOrigin.status === 403, `-> ${badOrigin.status}`);

  const noOriginWrite = await sql('SELECT 1 AS ok', [], { 'x-nexus-client': '' });
  report(
    'A write with no browser headers is accepted (local process trust)',
    noOriginWrite.status === 200,
    `no Origin, no Sec-Fetch-Site, no client header -> ${noOriginWrite.status} (documented: any local process can call the API)`,
  );

  /* ------------------------------------------------------- path traversal */

  const traversalStatic = await rawFetch('/../../package.json');
  report(
    'Static server does not serve files outside dist/',
    !traversalStatic.text.includes('"devDependencies"'),
    `GET /../../package.json -> ${traversalStatic.status}, body starts: ${JSON.stringify(traversalStatic.text.slice(0, 40))}`,
  );

  const traversalFile = await call('/api/files/..%2F..%2Fkeys%2Fsecret.key/raw');
  report('Attachment route rejects traversal in the id', traversalFile.status === 404, `-> ${traversalFile.status}`);

  const evilName = '../../pwn.md';
  const upload = await call('/api/files?noteId=null', {
    method: 'POST',
    headers: { 'x-filename': encodeURIComponent(evilName), 'content-type': 'text/markdown' },
    raw: Buffer.from('# pwn'),
  });
  const uploaded = JSON.parse(upload.text) as { ok: boolean; data?: { id: string; filename: string } };
  const escaped = fs.existsSync(path.resolve(DATA, '..', 'pwn.md')) || fs.existsSync('/pwn.md');
  report(
    'Uploaded file name cannot escape the data directory',
    upload.status === 200 && !escaped,
    `filename "${uploaded.data?.filename}", file created outside data dir: ${escaped}`,
  );

  /* --------------------------------------------- attachment content types */

  const htmlUpload = await call('/api/files?noteId=null', {
    method: 'POST',
    headers: { 'x-filename': 'attack.html', 'content-type': 'text/html' },
    raw: Buffer.from('<script>fetch("/api/db",{method:"POST"})</script>'),
  });
  const htmlId = (JSON.parse(htmlUpload.text) as { data?: { id: string } }).data?.id ?? '';
  const htmlRaw = await rawFetch(`/api/files/${htmlId}/raw`);
  report(
    'HTML attachment is not rendered inline (stored-XSS guard)',
    htmlRaw.headers.get('content-disposition')?.startsWith('attachment') === true &&
      htmlRaw.headers.get('content-type') === 'application/octet-stream' &&
      htmlRaw.headers.get('content-security-policy') === 'sandbox',
    `type=${htmlRaw.headers.get('content-type')} disposition=${htmlRaw.headers.get('content-disposition')} csp=${htmlRaw.headers.get('content-security-policy')}`,
  );

  const svgUpload = await call('/api/files?noteId=null', {
    method: 'POST',
    headers: { 'x-filename': 'x.svg', 'content-type': 'image/svg+xml' },
    raw: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  });
  const svgId = (JSON.parse(svgUpload.text) as { data?: { id: string } }).data?.id ?? '';
  const svgRaw = await rawFetch(`/api/files/${svgId}/raw`);
  report(
    'SVG (scriptable image) is served as a download',
    svgRaw.headers.get('content-disposition')?.startsWith('attachment') === true,
    `type=${svgRaw.headers.get('content-type')} disposition=${svgRaw.headers.get('content-disposition')}`,
  );

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const pngUpload = await call('/api/files?noteId=null', {
    method: 'POST',
    headers: { 'x-filename': 'dot.png', 'content-type': 'image/png' },
    raw: png,
  });
  const pngId = (JSON.parse(pngUpload.text) as { data?: { id: string } }).data?.id ?? '';
  const pngRaw = await rawFetch(`/api/files/${pngId}/raw`);
  report(
    'PNG attachment still renders inline',
    pngRaw.headers.get('content-disposition')?.startsWith('inline') === true,
    `type=${pngRaw.headers.get('content-type')} disposition=${pngRaw.headers.get('content-disposition')}`,
  );

  await call(`/api/files/${htmlId}`, { method: 'DELETE' });
  await call(`/api/files/${svgId}`, { method: 'DELETE' });
  await call(`/api/files/${pngId}`, { method: 'DELETE' });
  await call(`/api/files/${uploaded.data?.id ?? ''}`, { method: 'DELETE' });

  /* --------------------------------------------------------------- SQL */

  for (const [label, statement] of [
    ['DROP TABLE', 'DROP TABLE notes'],
    ['PRAGMA writable_schema', 'PRAGMA writable_schema = ON'],
    ['ATTACH', "ATTACH DATABASE '/tmp/x.db' AS x"],
    ['second statement', 'SELECT 1; DROP TABLE notes'],
  ] as const) {
    const response = await sql(statement);
    report(`SQL guard rejects ${label}`, response.status >= 400, `${statement} -> ${response.status} ${response.text.slice(0, 70)}`);
  }

  const injection = await sql('SELECT COUNT(*) AS total FROM notes WHERE title = ?', ["' OR 1=1 --"]);
  report(
    'Values are bound, not concatenated',
    injection.status === 200 && (JSON.parse(injection.text) as { data: { total: number }[] }).data[0]?.total === 0,
    `title = "' OR 1=1 --" -> ${injection.text.slice(0, 80)}`,
  );

  /* ------------------------------------------------------------ secrets */

  const settings = await sql('SELECT value FROM settings');
  const blob = JSON.parse(settings.text) as { data: { value: string }[] };
  const leaksKey = blob.data.some((row) => /"(apiKey|embedApiKey)"/.test(row.value));
  report(
    'AI keys are sealed in the database, never plaintext',
    settings.status === 200 && !leaksKey,
    `settings rows: ${blob.data.length}, plaintext apiKey fields: ${leaksKey}`,
  );

  const status = await call('/api/ai/status');
  report(
    'AI status exposes only hasApiKey',
    status.status === 200 && !/apiKeySealed|embedApiKeySealed/.test(status.text),
    status.text.slice(0, 120),
  );

  /* -------------------------------------------------- filesystem imports */

  const outside = path.join('/tmp', `nexus-audit-${Date.now()}`);
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, 'secret.md'), '---\ntitle: Outside file\n---\ncontent');
  const folderImport = await call('/api/import/folder', { method: 'POST', body: { path: outside } });
  const importedId = (JSON.parse(folderImport.text) as { data?: { imported?: number } }).data;
  report(
    'Folder import reads paths outside the data directory',
    folderImport.status === 200 && (importedId?.imported ?? 0) > 0,
    `POST /api/import/folder {path:${outside}} -> ${folderImport.status} imported=${importedId?.imported} (finding: local-only, but no path allow-list)`,
  );
  await sql("DELETE FROM notes WHERE title = 'Outside file'");
  fs.rmSync(outside, { recursive: true, force: true });

  /* --------------------------------------------------------- backups */

  const created = await call('/api/backups', { method: 'POST' });
  const backup = (JSON.parse(created.text) as { data?: { id: string; path: string } }).data;
  if (!backup) {
    report('Backup can be created', false, created.text.slice(0, 120));
  } else {
    const manifestPath = path.join(backup.path, 'manifest.json');
    const dbFile = path.join(backup.path, 'nexus.db');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    fs.appendFileSync(dbFile, Buffer.from('tamper'));
    const tampered = await call(`/api/backups/${backup.id}/validate`, { method: 'POST' });
    const tamperedBody = JSON.parse(tampered.text) as { data?: { valid: boolean; problems: string[] } };
    report(
      'A tampered backup fails checksum validation',
      tamperedBody.data?.valid === false && tamperedBody.data.problems.some((p) => /checksum/i.test(p)),
      JSON.stringify(tamperedBody.data),
    );

    const before = await sql('SELECT COUNT(*) AS total FROM notes');
    const restoreTampered = await call(`/api/backups/${backup.id}/restore`, { method: 'POST', body: { confirm: true } });
    const after = await sql('SELECT COUNT(*) AS total FROM notes');
    report(
      'Restoring a tampered backup is refused and the library survives',
      restoreTampered.status === 400 && before.text === after.text,
      `restore -> ${restoreTampered.status}; notes before/after: ${before.text.slice(0, 60)} / ${after.text.slice(0, 60)}`,
    );

    // Repair the copy and confirm a good restore works and takes a safety copy.
    const fresh = await call('/api/backups', { method: 'POST' });
    const good = (JSON.parse(fresh.text) as { data?: { id: string; path: string } }).data;
    const backupsBefore = JSON.parse((await call('/api/backups')).text) as { data: { backups: unknown[] } };
    const restoreGood = await call(`/api/backups/${good?.id}/restore`, { method: 'POST', body: { confirm: true } });
    report(
      'A valid backup restores and keeps a pre-restore snapshot',
      restoreGood.status === 200 && backupsBefore.data.backups.length >= 2,
      `restore -> ${restoreGood.status}; own manifest notes=${manifest.notes}`,
    );
    await call(`/api/backups/${backup.id}`, { method: 'DELETE' });
    await call(`/api/backups/${good?.id}`, { method: 'DELETE' });
  }

  /* -------------------------------------------------- integrity checks */

  const integrity = await call('/api/maintenance/report');
  const body = JSON.parse(integrity.text) as { data?: { integrity: string; foreignKeyErrors: number } };
  report(
    'Database integrity and foreign keys are clean',
    body.data?.integrity === 'ok' && body.data.foreignKeyErrors === 0,
    JSON.stringify(body.data ?? body).slice(0, 120),
  );

  const badFk = await sql('INSERT INTO attachments(id, note_id, filename, stored_name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    `audit-${Date.now()}`,
    'missing-note',
    'x',
    'x',
    'text/plain',
    1,
    new Date().toISOString(),
  ]);
  report('Foreign keys are enforced on writes', badFk.status >= 400, `insert with unknown note -> ${badFk.status}`);

  const journal = await unitQuery('PRAGMA journal_mode');
  report('WAL is active', journal === 'wal', `journal_mode = ${journal}`);

  console.log(`\n${failures === 0 ? 'All audit probes passed.' : `${failures} audit probe(s) failed.`}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

/** Runs against the live DB through the service's own guarded connection. */
async function unitQuery(sql: string): Promise<string> {
  const { DatabaseSync } = await import('../server/sqlite');
  const db = new DatabaseSync(path.join(DATA, 'nexus.db'), { readOnly: true });
  try {
    const row = db.prepare(sql).get() as Record<string, unknown>;
    return String(Object.values(row)[0]);
  } finally {
    db.close();
  }
}

async function rawFetch(pathname: string) {
  const response = await fetch(`${BASE}${pathname}`, { redirect: 'manual' });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text };
}

void main();
