import type { DbClient } from '../db/driver';
import type { Tag } from '@/types';

export function tagsRepo(db: DbClient) {
  return {
    async all(): Promise<(Tag & { note_count: number })[]> {
      return db.all<Tag & { note_count: number }>(
        `SELECT t.id, t.name, t.color, t.created_at,
                (SELECT COUNT(*) FROM note_tags nt JOIN notes n ON n.id = nt.note_id
                  WHERE nt.tag_id = t.id AND n.status = 'active') AS note_count
           FROM tags t ORDER BY note_count DESC, t.name COLLATE NOCASE`,
      );
    },

    async forNote(noteId: string): Promise<string[]> {
      const rows = await db.all<{ name: string }>(
        'SELECT t.name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id WHERE nt.note_id = ? ORDER BY t.name',
        [noteId],
      );
      return rows.map((r) => r.name);
    },

    async rename(id: string, name: string): Promise<void> {
      const clean = name.trim().toLowerCase();
      if (!clean) throw new Error('El nombre de la etiqueta no puede estar vacío.');
      const duplicate = await db.all<{ id: string }>('SELECT id FROM tags WHERE name = ? AND id <> ?', [
        clean,
        id,
      ]);
      if (duplicate[0]) throw new Error(`La etiqueta «${clean}» ya existe.`);
      await db.run('UPDATE tags SET name = ? WHERE id = ?', [clean, id]);
    },

    /** Deletes an unused tag; tags still attached to notes are kept. */
    async remove(id: string): Promise<void> {
      await db.run('DELETE FROM tags WHERE id = ? AND NOT EXISTS (SELECT 1 FROM note_tags WHERE tag_id = ?) AND NOT EXISTS (SELECT 1 FROM snippet_tags WHERE tag_id = ?)', [id, id, id]);
    },
  };
}

export type TagsRepo = ReturnType<typeof tagsRepo>;
