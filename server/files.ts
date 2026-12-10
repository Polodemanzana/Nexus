import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseHandle } from './nodeDb';
import { MAX_UPLOAD_BYTES, extensionOf, paths, safeJoin, sanitizeFilename } from './paths';
import { HttpError, getHeader, readBody } from './http';
import { attachmentsRepo } from '@/data/repos/attachments';
import { uuid } from '@/lib/utils';

/** Attachment bytes live on disk; SQLite only keeps metadata. */

export async function uploadAttachment(
  req: IncomingMessage,
  dbHandle: DatabaseHandle,
  noteId: string | null,
): Promise<{ id: string; filename: string; size: number; mime: string }> {
  const header = getHeader(req, 'x-filename') ?? 'file';
  let decoded = header;
  try {
    decoded = decodeURIComponent(header);
  } catch {
    /* a malformed header is not fatal: sanitize the raw value */
  }
  const filename = sanitizeFilename(decoded);
  const mime = getHeader(req, 'content-type') ?? 'application/octet-stream';
  const body = await readBody(req, MAX_UPLOAD_BYTES);
  if (!body.length) throw new HttpError(400, 'El archivo está vacío.');
  if (body.length > MAX_UPLOAD_BYTES) throw new HttpError(413, 'Los archivos están limitados a 50 MB.');

  if (noteId) {
    const exists = await dbHandle.client.all('SELECT 1 AS ok FROM notes WHERE id = ?', [noteId]);
    if (!exists.length) throw new HttpError(400, 'Esa nota no existe.');
  }

  const storedName = `${uuid()}${extensionOf(filename)}`;
  const target = safeJoin(paths.files, storedName);
  fs.writeFileSync(target, body, { mode: 0o600 });

  const repo = attachmentsRepo(dbHandle.client);
  const attachment = await repo.create({
    noteId,
    filename,
    storedName,
    mime,
    size: body.length,
  });
  return { id: attachment.id, filename: attachment.filename, size: attachment.size, mime: attachment.mime };
}

export function resolveStoredFile(storedName: string): string {
  if (path.basename(storedName) !== storedName) throw new HttpError(400, 'Nombre de archivo no válido.');
  const full = safeJoin(paths.files, storedName);
  if (!fs.existsSync(full)) throw new HttpError(404, 'Falta el archivo en la carpeta de datos.');
  return full;
}

/**
 * Only these types may render inside the app window. Everything else is a
 * download: an uploaded .html/.svg/.xhtml file must never run script on the
 * app origin, where it could read the whole library.
 */
const SAFE_INLINE =
  /^(image\/(png|jpeg|jpg|gif|webp|avif|bmp)|application\/pdf|text\/plain|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/;

export function streamStoredFile(res: ServerResponse, storedName: string, filename: string, mime: string, download: boolean): void {
  const full = resolveStoredFile(storedName);
  const stat = fs.statSync(full);
  const base = (mime || '').split(';')[0]!.trim().toLowerCase();
  const inlineSafe = SAFE_INLINE.test(base);
  const disposition = download || !inlineSafe ? 'attachment' : 'inline';
  res.writeHead(200, {
    'content-type': inlineSafe ? base : 'application/octet-stream',
    'content-length': stat.size,
    'x-content-type-options': 'nosniff',
    'content-disposition': `${disposition}; filename="${encodeURIComponent(filename)}"`,
    // The bytes are untrusted. A sandbox gives them an opaque origin, so even
    // an inline document cannot reach the app API.
    'content-security-policy': 'sandbox',
    'cache-control': 'private, max-age=60',
  });
  fs.createReadStream(full).pipe(res);
}

export async function deleteAttachment(dbHandle: DatabaseHandle, id: string): Promise<void> {
  const repo = attachmentsRepo(dbHandle.client);
  const attachment = await repo.get(id);
  if (!attachment) throw new HttpError(404, 'Adjunto no encontrado.');
  const file = safeJoin(paths.files, attachment.stored_name);
  if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  await repo.remove(id);
}

/** Reports attachment rows whose bytes are gone (broken references). */
export async function missingFiles(dbHandle: DatabaseHandle): Promise<string[]> {
  const repo = attachmentsRepo(dbHandle.client);
  const rows = await repo.all();
  return rows
    .filter((row) => !fs.existsSync(safeJoin(paths.files, row.stored_name)))
    .map((row) => row.filename);
}

export async function orphanFiles(dbHandle: DatabaseHandle): Promise<string[]> {
  const repo = attachmentsRepo(dbHandle.client);
  const rows = await repo.all();
  const known = new Set(rows.map((row) => row.stored_name));
  if (!fs.existsSync(paths.files)) return [];
  return fs
    .readdirSync(paths.files)
    .filter((name) => !known.has(name))
    .map((name) => name);
}
