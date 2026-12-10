import type { DbClient } from '../db/driver';
import { countWords, nowIso, uuid } from '@/lib/utils';
import { uniqueLinkTargets } from '@/lib/wikilinks';
import { logActivity } from './activity';
import type { NoteDetail, NoteStatus, NoteSummary, NoteRef } from '@/types';

const NOTE_COLUMNS = `
         n.id, n.title, n.content, n.folder_id, n.status, n.is_favorite, n.word_count,
         n.created_at, n.updated_at,
         (SELECT COUNT(*) FROM note_links l WHERE l.source_id = n.id) AS link_count,
         (SELECT COUNT(*) FROM note_links l WHERE l.target_id = n.id) AS backlink_count,
         (SELECT group_concat(tag_name, char(31)) FROM (
            SELECT t.name AS tag_name
              FROM note_tags nt JOIN tags t ON t.id = nt.tag_id
             WHERE nt.note_id = n.id
             ORDER BY t.name COLLATE NOCASE
          )) AS tag_csv`;

const NOTE_SELECT = `SELECT ${NOTE_COLUMNS} FROM notes n`;
const NOTE_SELECT_WITH_FOLDER = `SELECT ${NOTE_COLUMNS}, f.name AS folder_name
    FROM notes n LEFT JOIN folders f ON f.id = n.folder_id`;

type NoteRow = {
  id: string;
  title: string;
  content: string;
  folder_id: string | null;
  status: NoteStatus;
  is_favorite: number;
  word_count: number;
  created_at: string;
  updated_at: string;
  link_count: number;
  backlink_count: number;
  tag_csv: string | null;
};

function toSummary(row: NoteRow): NoteSummary {
  return {
    ...row,
    tags: row.tag_csv ? row.tag_csv.split('\u001f').filter(Boolean) : [],
  };
}

export type NoteSort = 'updated' | 'created' | 'title' | 'words';

export interface ListNotesOptions {
  folderId?: string | null;
  includeDescendants?: boolean;
  status?: NoteStatus | 'all';
  onlyFavorites?: boolean;
  tag?: string | null;
  search?: string | null;
  sort?: NoteSort;
  direction?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

const SORT_COLUMNS: Record<NoteSort, string> = {
  updated: 'n.updated_at',
  created: 'n.created_at',
  title: 'n.title COLLATE NOCASE',
  words: 'n.word_count',
};

export function notesRepo(db: DbClient) {
  async function syncLinks(noteId: string, title: string, content: string): Promise<void> {
    const targets = uniqueLinkTargets(content);
    // Wiki links are derived from the text. Manual links and approved AI links
    // are stored choices: an autosave must not remove them.
    await db.run("DELETE FROM note_links WHERE source_id = ? AND kind = 'wiki'", [noteId]);
    if (!targets.length) return;
    // One lookup for every wiki link, then one batch insert. A note with 50
    // links costs 2 calls, not 100, over the HTTP data layer.
    const placeholders = targets.map(() => '?').join(',');
    const rows = await db.all<{ id: string }>(
      `SELECT id FROM notes WHERE lower(title) IN (${placeholders}) AND id <> ?`,
      [...targets, noteId],
    );
    if (!rows.length) return;
    const timestamp = nowIso();
    await db.batch(
      rows.map((row) => ({
        sql: "INSERT OR IGNORE INTO note_links(source_id, target_id, created_at, kind) VALUES (?, ?, ?, 'wiki')",
        params: [noteId, row.id, timestamp],
      })),
    );
    void title;
  }

  /**
   * When a note appears (or is renamed), notes that already point at that
   * title must start pointing at it. Links are stored by id, so this keeps the
   * graph and the backlink panel correct without any fabricated edge.
   */
  async function resolveReferencesTo(title: string): Promise<void> {
    const pattern = `%[[%${title.replace(/[%_]/g, '')}%`;
    const rows = await db.all<{ id: string; title: string; content: string }>(
      'SELECT id, title, content FROM notes WHERE content LIKE ?',
      [pattern],
    );
    for (const row of rows) {
      if (uniqueLinkTargets(row.content).includes(title.toLowerCase())) {
        await syncLinks(row.id, row.title, row.content);
      }
    }
  }

  async function setTags(noteId: string, tags: string[]): Promise<void> {
    await db.run('DELETE FROM note_tags WHERE note_id = ?', [noteId]);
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
      await db.run('INSERT OR IGNORE INTO note_tags(note_id, tag_id) VALUES (?, ?)', [noteId, tagId]);
    }
    const tagString = tags.map((t) => t.trim().toLowerCase()).filter(Boolean).join(' ');
    await db.run('UPDATE notes SET tag_string = ? WHERE id = ?', [tagString, noteId]);
    await db.run(
      `DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)
        AND id NOT IN (SELECT DISTINCT tag_id FROM snippet_tags)`,
    );
  }

  return {
    async list(options: ListNotesOptions = {}): Promise<NoteSummary[]> {
      const where: string[] = [];
      const params: (string | number | null)[] = [];
      const { folderId, includeDescendants, status, onlyFavorites, tag, search } = options;

      if (folderId && folderId !== 'all') {
        if (includeDescendants) {
          where.push(`n.folder_id IN (
            WITH RECURSIVE tree(id) AS (
              SELECT id FROM folders WHERE id = ?
              UNION ALL SELECT f.id FROM folders f JOIN tree ON f.parent_id = tree.id
            ) SELECT id FROM tree)`);
        } else {
          where.push('n.folder_id = ?');
        }
        params.push(folderId);
      }

      if (status && status !== 'all') {
        where.push('n.status = ?');
        params.push(status);
      }

      if (onlyFavorites) where.push('n.is_favorite = 1');

      if (tag) {
        where.push(
          'n.id IN (SELECT nt.note_id FROM note_tags nt JOIN tags t ON t.id = nt.tag_id WHERE t.name = ?)',
        );
        params.push(tag.toLowerCase());
      }

      if (search && search.trim()) {
        where.push(
          `(n.id IN (SELECT entity_id FROM search_index WHERE kind = 'note' AND search_index MATCH ?)
            OR n.title LIKE ?)`,
        );
        const ftsQuery = search
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((token) => `"${token.replace(/"/g, '')}"*`)
          .join(' ');
        params.push(ftsQuery, `%${search.trim()}%`);
      }

      const sort = options.sort ?? 'updated';
      const direction = options.direction === 'asc' ? 'ASC' : 'DESC';
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const limit = Math.min(Math.max(options.limit ?? 200, 1), 1000);
      const offset = Math.max(options.offset ?? 0, 0);

      const rows = await db.all<NoteRow>(
        `${NOTE_SELECT} ${clause} ORDER BY ${SORT_COLUMNS[sort]} ${direction} NULLS LAST LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );
      return rows.map(toSummary);
    },

    async get(id: string): Promise<NoteDetail | null> {
      const rows = await db.all<NoteRow & { folder_name: string | null }>(
        `${NOTE_SELECT_WITH_FOLDER} WHERE n.id = ?`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;

      const backlinks = await db.all<NoteRef>(
        `SELECT n.id, n.title FROM note_links l JOIN notes n ON n.id = l.source_id
          WHERE l.target_id = ? ORDER BY n.title COLLATE NOCASE`,
        [id],
      );
      const outgoing = await db.all<NoteRef>(
        `SELECT n.id, n.title FROM note_links l JOIN notes n ON n.id = l.target_id
          WHERE l.source_id = ? ORDER BY n.title COLLATE NOCASE`,
        [id],
      );
      const attachments = await db.all<NoteDetail['attachments'][number]>(
        'SELECT * FROM attachments WHERE note_id = ? ORDER BY created_at DESC',
        [id],
      );

      return {
        ...toSummary(row),
        folder_name: row.folder_name ?? null,
        backlinks,
        outgoing,
        attachments,
      };
    },

    async byTitles(titles: string[]): Promise<NoteRef[]> {
      if (!titles.length) return [];
      const placeholders = titles.map(() => '?').join(',');
      return db.all<NoteRef>(
        `SELECT id, title FROM notes WHERE lower(title) IN (${placeholders})`,
        titles.map((t) => t.toLowerCase()),
      );
    },

    async titles(): Promise<NoteRef[]> {
      return db.all<NoteRef>('SELECT id, title FROM notes ORDER BY updated_at DESC');
    },

    async create(input: {
      title?: string;
      content?: string;
      folderId?: string | null;
      tags?: string[];
      status?: NoteStatus;
      isFavorite?: boolean;
    }): Promise<string> {
      const id = uuid();
      const timestamp = nowIso();
      const title = (input.title ?? '').trim() || 'Nota sin título';
      const content = input.content ?? '';
      await db.run(
        `INSERT INTO notes(id, title, content, folder_id, status, is_favorite, word_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          title,
          content,
          input.folderId ?? null,
          input.status ?? 'active',
          input.isFavorite ? 1 : 0,
          countWords(content),
          timestamp,
          timestamp,
        ],
      );
      if (input.tags?.length) await setTags(id, input.tags);
      await syncLinks(id, title, content);
      await resolveReferencesTo(title);
      await logActivity(db, { entity_type: 'note', entity_id: id, action: 'created', title });
      return id;
    },

    async update(
      id: string,
      patch: {
        title?: string;
        content?: string;
        folderId?: string | null;
        status?: NoteStatus;
        tags?: string[];
        isFavorite?: boolean;
      },
    ): Promise<void> {
      const current = await db.all<{ title: string; content: string }>(
        'SELECT title, content FROM notes WHERE id = ?',
        [id],
      );
      const existing = current[0];
      if (!existing) throw new Error('Nota no encontrada.');

      const title = patch.title !== undefined ? patch.title.trim() || 'Nota sin título' : existing.title;
      const content = patch.content !== undefined ? patch.content : existing.content;
      const fields: string[] = ['title = ?', 'content = ?', 'word_count = ?', 'updated_at = ?'];
      const params: (string | number | null)[] = [title, content, countWords(content), nowIso()];

      if (patch.folderId !== undefined) {
        fields.push('folder_id = ?');
        params.push(patch.folderId);
      }
      if (patch.status !== undefined) {
        fields.push('status = ?');
        params.push(patch.status);
      }
      if (patch.isFavorite !== undefined) {
        fields.push('is_favorite = ?');
        params.push(patch.isFavorite ? 1 : 0);
      }
      params.push(id);
      await db.run(`UPDATE notes SET ${fields.join(', ')} WHERE id = ?`, params);

      if (patch.tags !== undefined) await setTags(id, patch.tags);
      if (patch.content !== undefined || patch.title !== undefined) await syncLinks(id, title, content);
      if (patch.title !== undefined && patch.title !== existing.title) {
        // Re-resolve inbound links after a rename: [[New title]] now points here.
        await db.run("DELETE FROM note_links WHERE target_id = ? AND kind = 'wiki'", [id]);
        await resolveReferencesTo(title);
        await logActivity(db, { entity_type: 'note', entity_id: id, action: 'renamed', title });
      }
    },

    async remove(id: string): Promise<void> {
      const rows = await db.all<{ title: string }>('SELECT title FROM notes WHERE id = ?', [id]);
      await db.run('DELETE FROM notes WHERE id = ?', [id]);
      if (rows[0]) {
        await logActivity(db, { entity_type: 'note', entity_id: id, action: 'deleted', title: rows[0].title });
      }
    },

    async removeMany(ids: string[]): Promise<number> {
      let removed = 0;
      for (const id of ids) {
        await this.remove(id);
        removed += 1;
      }
      return removed;
    },

    async duplicate(id: string): Promise<string> {
      const note = await db.all<{ title: string; content: string; folder_id: string | null; status: NoteStatus }>(
        'SELECT title, content, folder_id, status FROM notes WHERE id = ?',
        [id],
      );
      const source = note[0];
      if (!source) throw new Error('Nota no encontrada.');
      const tags = await db.all<{ name: string }>(
        'SELECT t.name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id WHERE nt.note_id = ?',
        [id],
      );
      return this.create({
        title: `${source.title} (copy)`,
        content: source.content,
        folderId: source.folder_id,
        status: source.status,
        tags: tags.map((t) => t.name),
      });
    },

    async setStatus(id: string, status: NoteStatus): Promise<void> {
      await db.run('UPDATE notes SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), id]);
      const rows = await db.all<{ title: string }>('SELECT title FROM notes WHERE id = ?', [id]);
      if (rows[0]) {
        await logActivity(db, {
          entity_type: 'note',
          entity_id: id,
          action: status === 'archived' ? 'archived' : 'restored',
          title: rows[0].title,
        });
      }
    },

    async setFavorite(id: string, favorite: boolean): Promise<void> {
      await db.run('UPDATE notes SET is_favorite = ?, updated_at = ? WHERE id = ?', [
        favorite ? 1 : 0,
        nowIso(),
        id,
      ]);
    },

    async move(id: string, folderId: string | null): Promise<void> {
      await db.run('UPDATE notes SET folder_id = ?, updated_at = ? WHERE id = ?', [
        folderId,
        nowIso(),
        id,
      ]);
    },

    async moveMany(ids: string[], folderId: string | null): Promise<void> {
      for (const id of ids) await this.move(id, folderId);
    },

    async unorganized(limit = 8): Promise<NoteSummary[]> {
      const rows = await db.all<NoteRow>(
        `${NOTE_SELECT}
          WHERE n.status = 'active'
            AND n.folder_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM note_tags nt WHERE nt.note_id = n.id)
          ORDER BY n.updated_at DESC LIMIT ?`,
        [limit],
      );
      return rows.map(toSummary);
    },

    async recent(limit = 6): Promise<NoteSummary[]> {
      const rows = await db.all<NoteRow>(
        `${NOTE_SELECT} WHERE n.status = 'active' ORDER BY n.updated_at DESC LIMIT ?`,
        [limit],
      );
      return rows.map(toSummary);
    },

    async favorites(limit = 6): Promise<NoteSummary[]> {
      const rows = await db.all<NoteRow>(
        `${NOTE_SELECT} WHERE n.is_favorite = 1 AND n.status = 'active' ORDER BY n.updated_at DESC LIMIT ?`,
        [limit],
      );
      return rows.map(toSummary);
    },

    /** All markdown bodies, used to rebuild the search index and the AI index. */
    async allForIndexing(): Promise<{ id: string; title: string; content: string }[]> {
      return db.all('SELECT id, title, content FROM notes WHERE status = \'active\'');
    },
  };
}

export type NotesRepo = ReturnType<typeof notesRepo>;
