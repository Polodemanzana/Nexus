import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from './sqlite';
import type { DatabaseHandle } from './nodeDb';
import { paths, safeJoin } from './paths';
import { HttpError } from './http';
import { notesRepo } from '@/data/repos/notes';
import { foldersRepo } from '@/data/repos/folders';
import { serializeNoteFile, parseNoteFile } from '@/lib/frontmatter';
import { logActivity } from '@/data/repos/activity';
import type { BackupInfo } from '@/types';

/**
 * Backups are self-contained folders:
 *   backups/<id>/nexus.db     consistent copy (VACUUM INTO)
 *   backups/<id>/files/       attachment bytes
 *   backups/<id>/manifest.json  counts + sha256
 * Restores validate the manifest and run PRAGMA integrity_check first, and
 * they always take a pre-restore snapshot so the current data is recoverable.
 */

export interface BackupManifest {
  app: 'NEXUS';
  format: 1;
  id: string;
  created_at: string;
  notes: number;
  attachments: number;
  files: number;
  db_sha256: string;
  db_bytes: number;
}

function stamp(): string {
  return new Date().toISOString().replace(/:/g, '-').replace(/\..+$/, '');
}

function sha256File(file: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function copyDirContents(from: string, to: string): number {
  if (!fs.existsSync(from)) return 0;
  fs.mkdirSync(to, { recursive: true });
  let copied = 0;
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const source = safeJoin(from, entry.name);
    const target = safeJoin(to, entry.name);
    if (!fs.existsSync(target)) {
      fs.copyFileSync(source, target);
      copied += 1;
    }
  }
  return copied;
}

async function counts(dbHandle: DatabaseHandle): Promise<{ notes: number; attachments: number }> {
  const notes = await dbHandle.client.all<{ total: number }>('SELECT COUNT(*) AS total FROM notes');
  const attachments = await dbHandle.client.all<{ total: number }>(
    'SELECT COUNT(*) AS total FROM attachments',
  );
  return { notes: notes[0]?.total ?? 0, attachments: attachments[0]?.total ?? 0 };
}

export async function createBackup(dbHandle: DatabaseHandle): Promise<BackupInfo> {
  let id = stamp();
  // Two backups in the same second must not collide: VACUUM INTO never
  // overwrites an existing file, and neither do we.
  let suffix = 2;
  while (fs.existsSync(safeJoin(paths.backups, id))) {
    id = `${stamp()}-${suffix}`;
    suffix += 1;
  }
  const dir = safeJoin(paths.backups, id);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbFile = safeJoin(dir, 'nexus.db');

  const escaped = dbFile.replace(/'/g, "''");
  dbHandle.client.raw.exec(`VACUUM INTO '${escaped}'`);

  const filesCopied = copyDirContents(paths.files, safeJoin(dir, 'files'));
  const totals = await counts(dbHandle);
  const manifest: BackupManifest = {
    app: 'NEXUS',
    format: 1,
    id,
    created_at: new Date().toISOString(),
    notes: totals.notes,
    attachments: totals.attachments,
    files: filesCopied,
    db_sha256: sha256File(dbFile),
    db_bytes: fs.statSync(dbFile).size,
  };
  fs.writeFileSync(safeJoin(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  return {
    id,
    created_at: manifest.created_at,
    size: fs.statSync(dbFile).size,
    notes: manifest.notes,
    files: manifest.files,
    path: dir,
  };
}

export function listBackups(): BackupInfo[] {
  if (!fs.existsSync(paths.backups)) return [];
  return fs
    .readdirSync(paths.backups, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const manifestPath = safeJoin(paths.backups, entry.name, 'manifest.json');
      if (!fs.existsSync(manifestPath)) return null;
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BackupManifest;
        return {
          id: entry.name,
          created_at: manifest.created_at,
          size: manifest.db_bytes,
          notes: manifest.notes,
          files: manifest.files,
          path: safeJoin(paths.backups, entry.name),
        } satisfies BackupInfo;
      } catch {
        return null;
      }
    })
    .filter((item): item is BackupInfo => item !== null)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export interface BackupValidation {
  valid: boolean;
  problems: string[];
  manifest: BackupManifest | null;
}

export function validateBackup(id: string): BackupValidation {
  const problems: string[] = [];
  const dir = safeJoin(paths.backups, id);
  const manifestPath = safeJoin(dir, 'manifest.json');
  const dbFile = safeJoin(dir, 'nexus.db');
  if (!fs.existsSync(manifestPath)) return { valid: false, problems: ['manifest.json is missing'], manifest: null };
  if (!fs.existsSync(dbFile)) return { valid: false, problems: ['nexus.db is missing'], manifest: null };

  let manifest: BackupManifest | null = null;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BackupManifest;
  } catch {
    return { valid: false, problems: ['manifest.json is not valid JSON'], manifest: null };
  }

  if (manifest.app !== 'NEXUS' || manifest.format !== 1) {
    problems.push('Esta carpeta no es una copia de seguridad de NEXUS.');
  }
  if (sha256File(dbFile) !== manifest.db_sha256) {
    problems.push('La suma de comprobación de la base de datos no coincide con el manifiesto.');
  }

  try {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    const integrity = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    const result = integrity[0]?.integrity_check;
    if (result !== 'ok') problems.push(`SQLite integrity check failed: ${result ?? 'unknown'}`);
    const tableCheck = db
      .prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name IN ('notes','folders','projects')")
      .all() as { name: string }[];
    if (tableCheck.length < 3) problems.push('Faltan tablas necesarias en la copia de seguridad.');
    const noteCount = db.prepare('SELECT COUNT(*) AS total FROM notes').get() as { total: number };
    if (Number(noteCount.total) !== manifest.notes) {
      problems.push('El número de notas no coincide con el manifiesto.');
    }
    db.close();
  } catch (error) {
    problems.push(error instanceof Error ? error.message : 'No se puede abrir la base de datos de la copia de seguridad.');
  }

  return { valid: problems.length === 0, problems, manifest };
}

export async function restoreBackup(dbHandle: DatabaseHandle, id: string): Promise<{ restored: BackupInfo; safety: BackupInfo }> {
  const validation = validateBackup(id);
  if (!validation.valid) {
    throw new HttpError(400, `La copia de seguridad no es válida: ${validation.problems.join('; ')}`);
  }
  const safety = await createBackup(dbHandle);
  const dir = safeJoin(paths.backups, id);
  await dbHandle.replaceWith(safeJoin(dir, 'nexus.db'));
  copyDirContents(safeJoin(dir, 'files'), paths.files);
  await logActivity(dbHandle.client, {
    entity_type: 'note',
    entity_id: id,
    action: 'restore',
    title: `Biblioteca restaurada desde la copia ${id}`,
  });
  const info = validation.manifest;
  return {
    restored: {
      id,
      created_at: info?.created_at ?? new Date().toISOString(),
      size: info?.db_bytes ?? 0,
      notes: info?.notes ?? 0,
      files: info?.files ?? 0,
      path: dir,
    },
    safety,
  };
}

export function deleteBackup(id: string): void {
  const dir = safeJoin(paths.backups, id);
  if (!fs.existsSync(dir)) throw new HttpError(404, 'Copia de seguridad no encontrada.');
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Writes one .md mirror per note (folder = data/notes). */
export async function mirrorNotes(dbHandle: DatabaseHandle): Promise<number> {
  const rows = await dbHandle.client.all<{
    id: string;
    title: string;
    content: string;
    status: string;
    created_at: string;
    updated_at: string;
    folder_name: string | null;
    tag_csv: string | null;
  }>(
    `SELECT n.id, n.title, n.content, n.status, n.created_at, n.updated_at,
            f.name AS folder_name,
            (SELECT group_concat(tag_name, ' ') FROM (
               SELECT t.name AS tag_name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id
                WHERE nt.note_id = n.id ORDER BY t.name COLLATE NOCASE)) AS tag_csv
       FROM notes n LEFT JOIN folders f ON f.id = n.folder_id`,
  );
  fs.mkdirSync(paths.notes, { recursive: true });
  let written = 0;
  for (const row of rows) {
    const file = safeJoin(paths.notes, `${row.id}.md`);
    const content = serializeNoteFile({
      id: row.id,
      title: row.title,
      content: row.content,
      folder: row.folder_name,
      tags: row.tag_csv ? row.tag_csv.split(' ').filter(Boolean) : [],
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    });
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) continue;
    fs.writeFileSync(file, content, { mode: 0o600 });
    written += 1;
  }
  return written;
}

export interface ExportResult {
  path: string;
  notes: number;
  files: number;
  json: string;
}

/** Portable export: markdown files + JSON dump + attachments. */
export async function exportLibrary(dbHandle: DatabaseHandle): Promise<ExportResult> {
  const id = stamp();
  const dir = safeJoin(paths.exports, id);
  const notesDir = safeJoin(dir, 'notes');
  fs.mkdirSync(notesDir, { recursive: true, mode: 0o700 });

  const notes = await dbHandle.client.all<{
    id: string;
    title: string;
    content: string;
    status: string;
    created_at: string;
    updated_at: string;
    folder_name: string | null;
    tag_csv: string | null;
  }>(
    `SELECT n.id, n.title, n.content, n.status, n.created_at, n.updated_at,
            f.name AS folder_name,
            (SELECT group_concat(tag_name, ' ') FROM (
               SELECT t.name AS tag_name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id
                WHERE nt.note_id = n.id ORDER BY t.name COLLATE NOCASE)) AS tag_csv
       FROM notes n LEFT JOIN folders f ON f.id = n.folder_id
       ORDER BY n.created_at`,
  );

  for (const note of notes) {
    const base = note.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'note';
    const filename = safeJoin(notesDir, `${base}-${note.id.slice(0, 8)}.md`);
    fs.writeFileSync(
      filename,
      serializeNoteFile({
        id: note.id,
        title: note.title,
        content: note.content,
        folder: note.folder_name,
        tags: note.tag_csv ? note.tag_csv.split(' ').filter(Boolean) : [],
        status: note.status,
        created_at: note.created_at,
        updated_at: note.updated_at,
      }),
      { mode: 0o600 },
    );
  }

  const tables = ['folders', 'notes', 'tags', 'note_tags', 'note_links', 'projects', 'project_notes',
    'resources', 'resource_notes', 'resource_tags', 'snippets', 'snippet_tags', 'note_snippets',
    'attachments', 'templates', 'settings', 'memory_sequences', 'memory_sequence_projects',
    'memory_sequence_elements', 'memory_events', 'memory_milestones', 'animus_sync_runs'];
  const dump: Record<string, unknown[]> = {};
  for (const table of tables) {
    dump[table] = await dbHandle.client.all(`SELECT * FROM ${table}`);
  }

  const files = copyDirContents(paths.files, safeJoin(dir, 'files'));
  const library = {
    app: 'NEXUS',
    format: 1,
    exported_at: new Date().toISOString(),
    notes: notes.length,
    tables: dump,
  };
  const json = JSON.stringify(library, null, 2);
  fs.writeFileSync(safeJoin(dir, 'library.json'), json, { mode: 0o600 });
  fs.writeFileSync(
    safeJoin(dir, 'README.txt'),
    [
      'NEXUS library export',
      '',
      `Exported: ${library.exported_at}`,
      `Notes: ${notes.length}`,
      '',
      'notes/      one Markdown file per note (front matter keeps tags and metadata)',
      'library.json complete data dump (projects, resources, snippets, links)',
      'files/      attachment bytes',
      '',
      'Puedes leer las notas con cualquier editor de texto. Para volver a importarlas, usa',
      'Settings -> Import in NEXUS, or paste the Markdown anywhere else.',
    ].join('\n'),
    { mode: 0o600 },
  );

  await logActivity(dbHandle.client, {
    entity_type: 'note',
    entity_id: id,
    action: 'export',
    title: `Biblioteca exportada (${notes.length} notas)`,
  });

  return { path: dir, notes: notes.length, files, json };
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

/** Imports markdown texts (from the file picker or a folder scan). */
export async function importMarkdown(
  dbHandle: DatabaseHandle,
  files: { name: string; content: string }[],
  targetFolder: string | null,
): Promise<ImportResult> {
  const repo = notesRepo(dbHandle.client);
  const folders = foldersRepo(dbHandle.client);
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  let folderId: string | null = null;
  if (targetFolder) {
    folderId = await folders.ensureFolder(targetFolder.slice(0, 80));
  }

  for (const file of files) {
    const parsed = parseNoteFile(file.content);
    if (!parsed) {
      errors.push(`${file.name}: no valid front matter.`);
      continue;
    }
    if (!parsed.title.trim() && !parsed.content.trim()) {
      skipped += 1;
      continue;
    }
    try {
      let target = folderId;
      if (!target && parsed.folder) {
        target = await folders.ensureFolder(parsed.folder.slice(0, 80));
      }
      const id = await repo.create({
        title: parsed.title,
        content: parsed.content,
        folderId: target,
        tags: parsed.tags,
        status: parsed.status,
      });
      void id;
      imported += 1;
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : 'import failed'}`);
    }
  }

  return { imported, skipped, errors };
}

/** Reads a local folder of .md files (desktop use). Symlinks are skipped. */
export function readMarkdownFolder(folder: string): { name: string; content: string }[] {
  const resolved = path.resolve(folder);
  const stat = fs.statSync(resolved, { throwIfNoEntry: false });
  if (!stat || !stat.isDirectory()) throw new HttpError(400, 'Esa carpeta no existe.');

  const results: { name: string; content: string }[] = [];
  const walk = (current: string, depth: number): void => {
    if (depth > 6) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
        continue;
      }
      if (!/\.(md|markdown|txt)$/i.test(entry.name)) continue;
      const size = fs.statSync(full).size;
      if (size > 2 * 1024 * 1024) continue;
      results.push({ name: entry.name, content: fs.readFileSync(full, 'utf8') });
      if (results.length >= 2000) return;
    }
  };
  walk(resolved, 0);
  return results;
}

/** Integrity report shown in Settings -> Maintenance. */
export async function maintenanceReport(dbHandle: DatabaseHandle) {
  const client = dbHandle.client;
  const integrity = await client.all<{ integrity_check: string }>('PRAGMA integrity_check');
  const foreignKeys = await client.all<Record<string, string>>('PRAGMA foreign_key_check');
  const searchRows = await client.all<{ total: number }>('SELECT COUNT(*) AS total FROM search_index');
  const noteRows = await client.all<{ total: number }>('SELECT COUNT(*) AS total FROM notes');
  const chunks = await client.all<{ total: number }>('SELECT COUNT(*) AS total FROM note_chunks');
  const missing: string[] = [];
  const files = await client.all<{ stored_name: string; filename: string }>(
    'SELECT stored_name, filename FROM attachments',
  );
  for (const file of files) {
    if (!fs.existsSync(safeJoin(paths.files, file.stored_name))) missing.push(file.filename);
  }
  return {
    integrity: integrity[0]?.integrity_check ?? 'unknown',
    foreignKeyErrors: foreignKeys.length,
    notes: noteRows[0]?.total ?? 0,
    searchEntries: searchRows[0]?.total ?? 0,
    indexedChunks: chunks[0]?.total ?? 0,
    missingAttachments: missing,
    dataDir: paths.data,
    lastBackup: listBackups()[0]?.created_at ?? null,
  };
}
