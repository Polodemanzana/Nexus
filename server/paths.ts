import path from 'node:path';
import fs from 'node:fs';

/**
 * All filesystem access is relative to one data directory:
 *   <dataDir>/nexus.db      SQLite database
 *   <dataDir>/files/        attachment bytes
 *   <dataDir>/notes/        markdown mirror (one .md per note)
 *   <dataDir>/backups/      backup snapshots
 *   <dataDir>/exports/      portable exports
 *   <dataDir>/keys/         local encryption key for credentials
 */
export const dataDir = path.resolve(process.env.NEXUS_DATA_DIR ?? path.join(process.cwd(), 'data'));

export const paths = {
  data: dataDir,
  db: path.join(dataDir, 'nexus.db'),
  files: path.join(dataDir, 'files'),
  notes: path.join(dataDir, 'notes'),
  backups: path.join(dataDir, 'backups'),
  exports: path.join(dataDir, 'exports'),
  keys: path.join(dataDir, 'keys'),
  secretKey: path.join(dataDir, 'keys', 'secret.key'),
};

export function ensureDirs(): void {
  for (const dir of [paths.data, paths.files, paths.notes, paths.backups, paths.exports, paths.keys]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

/**
 * Rejects any path that escapes the given root. Used for every file read or
 * write driven by user input (attachments, imports, restores).
 */
export function safeJoin(root: string, ...segments: string[]): string {
  const resolved = path.resolve(root, ...segments);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) {
    throw new Error('La ruta sale de la carpeta de datos de NEXUS.');
  }
  return resolved;
}

/** Removes directory separators and control characters from a file name. */
export function sanitizeFilename(name: string): string {
  // Treat both separators as separators, whatever the host platform is.
  const base = path.basename(name.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '');
  const cleaned = base.replace(/[\\/:*?"<>|]/g, '-').trim();
  return cleaned.slice(0, 120) || 'file';
}

export function extensionOf(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '';
}

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
