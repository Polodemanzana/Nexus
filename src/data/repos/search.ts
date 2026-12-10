import type { DbClient } from '../db/driver';
import type { SearchHit, SearchResults, EntityKind } from '@/types';

/**
 * Global search over SQLite FTS5. The FTS table is maintained by triggers, so
 * every write path keeps the index correct. User input is converted into a
 * safe quoted prefix query, never concatenated as raw FTS syntax.
 */
export function buildFtsQuery(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .map((token) => `"${token.replace(/["*^:()]/g, '').trim()}"*`)
    .join(' ');
}

const KINDS: EntityKind[] = ['note', 'project', 'resource', 'snippet', 'tag', 'folder'];

export function searchRepo(db: DbClient) {
  return {
    async query(term: string, limitPerKind = 8): Promise<SearchResults> {
      const empty: SearchResults = {
        notes: [],
        projects: [],
        resources: [],
        snippets: [],
        tags: [],
        folders: [],
      };
      const ftsQuery = buildFtsQuery(term);
      if (!ftsQuery) return empty;

      const rows = await db.all<{
        kind: EntityKind;
        entity_id: string;
        title: string;
        excerpt: string | null;
        rank: number;
      }>(
        `SELECT kind, entity_id, title,
                snippet(search_index, 3, '<mark>', '</mark>', '…', 18) AS excerpt,
                bm25(search_index) AS rank
           FROM search_index
          WHERE search_index MATCH ?
            AND kind IN (${KINDS.map(() => '?').join(',')})
          ORDER BY rank
          LIMIT ?`,
        [ftsQuery, ...KINDS, Math.min(limitPerKind * KINDS.length * 2, 120)],
      );

      const grouped = new Map<EntityKind, SearchHit[]>();
      for (const row of rows) {
        const list = grouped.get(row.kind) ?? [];
        if (list.length >= limitPerKind) continue;
        list.push({
          kind: row.kind,
          entity_id: row.entity_id,
          title: row.title,
          excerpt: row.excerpt ?? '',
          rank: row.rank,
        });
        grouped.set(row.kind, list);
      }

      // Tags and folders are short names: a LIKE fallback finds partial input
      // that FTS prefix search does not cover (e.g. "cyb" -> "cybersecurity").
      const like = `%${term.trim().replace(/[%_]/g, '')}%`;
      const tagRows = await db.all<{ id: string; name: string }>(
        'SELECT id, name FROM tags WHERE name LIKE ? ORDER BY name LIMIT ?',
        [like, limitPerKind],
      );
      const folderRows = await db.all<{ id: string; name: string }>(
        'SELECT id, name FROM folders WHERE name LIKE ? ORDER BY name LIMIT ?',
        [like, limitPerKind],
      );

      const merge = (kind: EntityKind, extra: { id: string; name: string }[], key: 'tags' | 'folders') => {
        const current = grouped.get(kind) ?? [];
        for (const item of extra) {
          if (current.some((hit) => hit.entity_id === item.id)) continue;
          current.push({ kind, entity_id: item.id, title: item.name, excerpt: '', rank: 0 });
        }
        grouped.set(kind, current);
        empty[key] = current;
      };

      empty.notes = grouped.get('note') ?? [];
      empty.projects = grouped.get('project') ?? [];
      empty.resources = grouped.get('resource') ?? [];
      empty.snippets = grouped.get('snippet') ?? [];
      merge('tag', tagRows, 'tags');
      merge('folder', folderRows, 'folders');
      return empty;
    },

    /** Drops and rebuilds the FTS index from the source tables. */
    async rebuild(): Promise<void> {
      await db.run('DELETE FROM search_index');
      await db.batch([
        {
          sql: `INSERT INTO search_index(kind, entity_id, title, body, tags)
                SELECT 'note', id, title, content, tag_string FROM notes`,
        },
        {
          sql: `INSERT INTO search_index(kind, entity_id, title, body, tags)
                SELECT 'project', id, name, description || ' ' || objectives || ' ' || documentation, technologies FROM projects`,
        },
        {
          sql: `INSERT INTO search_index(kind, entity_id, title, body, tags)
                SELECT 'resource', id, title, description || ' ' || url, tag_string FROM resources`,
        },
        {
          sql: `INSERT INTO search_index(kind, entity_id, title, body, tags)
                SELECT 'snippet', id, name, description || ' ' || code || ' ' || language || ' ' || category, tag_string FROM snippets`,
        },
        { sql: `INSERT INTO search_index(kind, entity_id, title, body, tags) SELECT 'tag', id, name, '', '' FROM tags` },
        {
          sql: `INSERT INTO search_index(kind, entity_id, title, body, tags) SELECT 'folder', id, name, '', '' FROM folders`,
        },
      ]);
    },

    async optimize(): Promise<void> {
      await db.run("INSERT INTO search_index(search_index) VALUES('optimize')");
    },
  };
}

export type SearchRepo = ReturnType<typeof searchRepo>;
