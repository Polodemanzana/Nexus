import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import { ensureProtocol, isValidUrl, normalizeUrl } from '@/lib/url';
import type { ResourceDetail, ResourceSummary } from '@/types';
import { logActivity } from './activity';

type ResourceRow = {
  id: string;
  title: string;
  url: string;
  url_normalized: string;
  description: string;
  category: string;
  created_at: string;
  updated_at: string;
  tag_csv: string | null;
  note_count: number;
};

function toSummary(row: ResourceRow): ResourceSummary {
  return {
    ...row,
    tags: row.tag_csv ? row.tag_csv.split('\u001f').filter(Boolean) : [],
  };
}

export function resourcesRepo(db: DbClient) {
  return {
    async list(options: { category?: string; search?: string; tag?: string } = {}): Promise<ResourceSummary[]> {
      const where: string[] = [];
      const params: string[] = [];
      if (options.category && options.category !== 'all') {
        where.push('r.category = ?');
        params.push(options.category);
      }
      if (options.search?.trim()) {
        where.push('(r.title LIKE ? OR r.description LIKE ? OR r.url LIKE ?)');
        const like = `%${options.search.trim()}%`;
        params.push(like, like, like);
      }
      if (options.tag) {
        where.push('r.tag_string LIKE ?');
        params.push(`%${options.tag.toLowerCase()}%`);
      }
      const rows = await db.all<ResourceRow>(
        `SELECT r.*,
                (SELECT group_concat(t.name, char(31)) FROM resource_tags rt
                   JOIN tags t ON t.id = rt.tag_id WHERE rt.resource_id = r.id) AS tag_csv,
                (SELECT COUNT(*) FROM resource_notes rn WHERE rn.resource_id = r.id) AS note_count
           FROM resources r
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY r.created_at DESC`,
        params,
      );
      return rows.map(toSummary);
    },

    async get(id: string): Promise<ResourceDetail | null> {
      const rows = await db.all<ResourceRow>(
        `SELECT r.*, (SELECT group_concat(t.name, char(31)) FROM resource_tags rt
            JOIN tags t ON t.id = rt.tag_id WHERE rt.resource_id = r.id) AS tag_csv,
          (SELECT COUNT(*) FROM resource_notes rn WHERE rn.resource_id = r.id) AS note_count
          FROM resources r WHERE r.id = ?`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      const notes = await db.all<{ id: string; title: string }>(
        'SELECT n.id, n.title FROM resource_notes rn JOIN notes n ON n.id = rn.note_id WHERE rn.resource_id = ? ORDER BY n.title',
        [id],
      );
      return { ...toSummary(row), notes };
    },

    async categories(): Promise<{ category: string; total: number }[]> {
      return db.all<{ category: string; total: number }>(
        'SELECT category, COUNT(*) AS total FROM resources GROUP BY category ORDER BY total DESC',
      );
    },

    async findByUrl(url: string): Promise<{ id: string; title: string } | null> {
      const rows = await db.all<{ id: string; title: string }>(
        'SELECT id, title FROM resources WHERE url_normalized = ?',
        [normalizeUrl(url)],
      );
      return rows[0] ?? null;
    },

    async create(input: {
      title: string;
      url: string;
      description?: string;
      category?: string;
      tags?: string[];
      noteId?: string | null;
    }): Promise<string> {
      if (!isValidUrl(input.url)) throw new Error('Introduce una URL http(s) válida.');
      const url = ensureProtocol(input.url);
      const normalized = normalizeUrl(url);
      const duplicate = await this.findByUrl(url);
      if (duplicate) throw new Error(`Esta URL ya está guardada como «${duplicate.title}».`);

      const id = uuid();
      const timestamp = nowIso();
      const category = (input.category ?? 'reference').trim() || 'reference';
      const title = input.title.trim() || url;
      await db.run(
        `INSERT INTO resources(id, title, url, url_normalized, description, category, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, title, url, normalized, input.description ?? '', category, timestamp, timestamp],
      );
      const tags = (input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
      await this.setTags(id, tags);
      if (input.noteId) await this.linkNote(id, input.noteId);
      await logActivity(db, { entity_type: 'resource', entity_id: id, action: 'saved', title });
      return id;
    },

    async setTags(resourceId: string, tags: string[]): Promise<void> {
      await db.run('DELETE FROM resource_tags WHERE resource_id = ?', [resourceId]);
      for (const name of tags) {
        const clean = name.trim().toLowerCase();
        if (!clean) continue;
        const existing = await db.all<{ id: string }>('SELECT id FROM tags WHERE name = ?', [clean]);
        let tagId = existing[0]?.id;
        if (!tagId) {
          tagId = uuid();
          await db.run('INSERT INTO tags(id, name, color, created_at) VALUES (?, ?, NULL, ?)', [
            tagId,
            clean,
            nowIso(),
          ]);
        }
        await db.run('INSERT OR IGNORE INTO resource_tags(resource_id, tag_id) VALUES (?, ?)', [
          resourceId,
          tagId,
        ]);
      }
      await db.run('UPDATE resources SET tag_string = ? WHERE id = ?', [tags.join(' '), resourceId]);
    },

    async update(
      id: string,
      patch: { title?: string; url?: string; description?: string; category?: string; tags?: string[] },
    ): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.title !== undefined) {
        if (!patch.title.trim()) throw new Error('El título no puede estar vacío.');
        fields.push('title = ?');
        params.push(patch.title.trim());
      }
      if (patch.url !== undefined) {
        if (!isValidUrl(patch.url)) throw new Error('Introduce una URL http(s) válida.');
        const url = ensureProtocol(patch.url);
        const normalized = normalizeUrl(url);
        const duplicate = await db.all<{ id: string }>(
          'SELECT id FROM resources WHERE url_normalized = ? AND id <> ?',
          [normalized, id],
        );
        if (duplicate[0]) throw new Error('Otro recurso ya usa esta URL.');
        fields.push('url = ?', 'url_normalized = ?');
        params.push(url, normalized);
      }
      if (patch.description !== undefined) {
        fields.push('description = ?');
        params.push(patch.description);
      }
      if (patch.category !== undefined) {
        fields.push('category = ?');
        params.push(patch.category);
      }
      if (fields.length) {
        fields.push('updated_at = ?');
        params.push(nowIso(), id);
        await db.run(`UPDATE resources SET ${fields.join(', ')} WHERE id = ?`, params);
      }
      if (patch.tags !== undefined) await this.setTags(id, patch.tags);
    },

    async remove(id: string): Promise<void> {
      const rows = await db.all<{ title: string }>('SELECT title FROM resources WHERE id = ?', [id]);
      await db.run('DELETE FROM resources WHERE id = ?', [id]);
      if (rows[0]) {
        await logActivity(db, { entity_type: 'resource', entity_id: id, action: 'deleted', title: rows[0].title });
      }
    },

    async linkNote(resourceId: string, noteId: string): Promise<void> {
      await db.run(
        'INSERT OR IGNORE INTO resource_notes(resource_id, note_id, created_at) VALUES (?, ?, ?)',
        [resourceId, noteId, nowIso()],
      );
    },

    async unlinkNote(resourceId: string, noteId: string): Promise<void> {
      await db.run('DELETE FROM resource_notes WHERE resource_id = ? AND note_id = ?', [resourceId, noteId]);
    },
  };
}

export type ResourcesRepo = ReturnType<typeof resourcesRepo>;
