import type { DbClient } from '../db/driver';
import type { Attachment } from '@/types';
import { nowIso, uuid } from '@/lib/utils';

/**
 * Attachment metadata lives in SQLite; bytes live on disk in the NEXUS data
 * directory. Large files are never stored in the database.
 */
export function attachmentsRepo(db: DbClient) {
  return {
    async forNote(noteId: string): Promise<Attachment[]> {
      return db.all<Attachment>('SELECT * FROM attachments WHERE note_id = ? ORDER BY created_at DESC', [noteId]);
    },

    async all(): Promise<Attachment[]> {
      return db.all<Attachment>('SELECT * FROM attachments ORDER BY created_at DESC');
    },

    async create(input: {
      noteId: string | null;
      filename: string;
      storedName: string;
      mime: string;
      size: number;
    }): Promise<Attachment> {
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO attachments(id, note_id, filename, stored_name, mime, size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.noteId, input.filename, input.storedName, input.mime, input.size, timestamp],
      );
      return {
        id,
        note_id: input.noteId,
        filename: input.filename,
        stored_name: input.storedName,
        mime: input.mime,
        size: input.size,
        created_at: timestamp,
      };
    },

    async get(id: string): Promise<Attachment | null> {
      const rows = await db.all<Attachment>('SELECT * FROM attachments WHERE id = ?', [id]);
      return rows[0] ?? null;
    },

    async remove(id: string): Promise<Attachment | null> {
      const row = await this.get(id);
      await db.run('DELETE FROM attachments WHERE id = ?', [id]);
      return row;
    },

    async rename(id: string, filename: string): Promise<void> {
      if (!filename.trim()) throw new Error('El nombre del archivo no puede estar vacío.');
      await db.run('UPDATE attachments SET filename = ? WHERE id = ?', [filename.trim(), id]);
    },

    async attachToNote(id: string, noteId: string | null): Promise<void> {
      await db.run('UPDATE attachments SET note_id = ? WHERE id = ?', [noteId, id]);
    },
  };
}

export type AttachmentsRepo = ReturnType<typeof attachmentsRepo>;
