import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type { SnippetCategory, SnippetSummary } from '@/types';
import { logActivity } from './activity';

export const SNIPPET_CATEGORIES: { value: SnippetCategory; label: string }[] = [
  { value: 'linux', label: 'Linux' },
  { value: 'windows-server', label: 'Windows Server' },
  { value: 'networking', label: 'Redes' },
  { value: 'cybersecurity', label: 'Ciberseguridad' },
  { value: 'devops', label: 'DevOps' },
  { value: 'docker', label: 'Docker' },
  { value: 'kubernetes', label: 'Kubernetes' },
  { value: 'virtualization', label: 'Virtualización' },
  { value: 'programming', label: 'Programación' },
  { value: 'databases', label: 'Bases de datos' },
  { value: 'other', label: 'Otros' },
];

export const SNIPPET_KINDS = [
  'snippet',
  'command',
  'config',
  'procedure',
  'troubleshooting',
  'documentation',
  'script',
] as const;

export const SNIPPET_KIND_LABELS: Record<string, string> = {
  snippet: 'Fragmento',
  command: 'Comando',
  config: 'Configuración',
  procedure: 'Procedimiento',
  troubleshooting: 'Diagnóstico',
  documentation: 'Documentación',
  script: 'Script',
};

export function snippetCategoryLabel(value: string): string {
  return SNIPPET_CATEGORIES.find((item) => item.value === value)?.label ?? value;
}

export function snippetKindLabel(value: string): string {
  return SNIPPET_KIND_LABELS[value] ?? value;
}

type SnippetRow = {
  id: string;
  name: string;
  description: string;
  language: string;
  category: SnippetCategory;
  kind: SnippetSummary['kind'];
  code: string;
  created_at: string;
  updated_at: string;
  tag_csv: string | null;
  note_count: number;
};

function toSummary(row: SnippetRow): SnippetSummary {
  return { ...row, tags: row.tag_csv ? row.tag_csv.split('\u001f').filter(Boolean) : [] };
}

export function snippetsRepo(db: DbClient) {
  function validateCategory(category: string): SnippetCategory {
    const found = SNIPPET_CATEGORIES.find((c) => c.value === category);
    return found ? found.value : 'other';
  }

  return {
    async list(options: { category?: string; language?: string; tag?: string; search?: string; kind?: string } = {}): Promise<SnippetSummary[]> {
      const where: string[] = [];
      const params: string[] = [];
      if (options.category && options.category !== 'all') {
        where.push('s.category = ?');
        params.push(options.category);
      }
      if (options.language && options.language !== 'all') {
        where.push('s.language = ?');
        params.push(options.language);
      }
      if (options.kind && options.kind !== 'all') {
        where.push('s.kind = ?');
        params.push(options.kind);
      }
      if (options.tag) {
        where.push('s.tag_string LIKE ?');
        params.push(`%${options.tag.toLowerCase()}%`);
      }
      if (options.search?.trim()) {
        where.push('(s.name LIKE ? OR s.description LIKE ? OR s.code LIKE ?)');
        const like = `%${options.search.trim()}%`;
        params.push(like, like, like);
      }
      const rows = await db.all<SnippetRow>(
        `SELECT s.*, (SELECT group_concat(t.name, char(31)) FROM snippet_tags st
            JOIN tags t ON t.id = st.tag_id WHERE st.snippet_id = s.id) AS tag_csv,
          (SELECT COUNT(*) FROM note_snippets ns WHERE ns.snippet_id = s.id) AS note_count
          FROM snippets s
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY s.updated_at DESC`,
        params,
      );
      return rows.map(toSummary);
    },

    async get(id: string): Promise<SnippetSummary | null> {
      const rows = await db.all<SnippetRow>(
        `SELECT s.*, (SELECT group_concat(t.name, char(31)) FROM snippet_tags st
            JOIN tags t ON t.id = st.tag_id WHERE st.snippet_id = s.id) AS tag_csv,
          (SELECT COUNT(*) FROM note_snippets ns WHERE ns.snippet_id = s.id) AS note_count
          FROM snippets s WHERE s.id = ?`,
        [id],
      );
      const row = rows[0];
      return row ? toSummary(row) : null;
    },

    async languages(): Promise<{ language: string; total: number }[]> {
      return db.all<{ language: string; total: number }>(
        'SELECT language, COUNT(*) AS total FROM snippets GROUP BY language ORDER BY total DESC',
      );
    },

    async create(input: {
      name: string;
      description?: string;
      language?: string;
      category?: string;
      kind?: string;
      code?: string;
      tags?: string[];
    }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre no puede estar vacío.');
      const id = uuid();
      const timestamp = nowIso();
      const kind = (SNIPPET_KINDS as readonly string[]).includes(input.kind ?? '')
        ? (input.kind as SnippetSummary['kind'])
        : 'snippet';
      await db.run(
        `INSERT INTO snippets(id, name, description, language, category, kind, code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          input.description ?? '',
          (input.language ?? 'bash').trim() || 'bash',
          validateCategory(input.category ?? 'other'),
          kind,
          input.code ?? '',
          timestamp,
          timestamp,
        ],
      );
      await this.setTags(id, input.tags ?? []);
      await logActivity(db, { entity_type: 'snippet', entity_id: id, action: 'created', title: name });
      return id;
    },

    async setTags(snippetId: string, tags: string[]): Promise<void> {
      await db.run('DELETE FROM snippet_tags WHERE snippet_id = ?', [snippetId]);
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
        await db.run('INSERT OR IGNORE INTO snippet_tags(snippet_id, tag_id) VALUES (?, ?)', [
          snippetId,
          tagId,
        ]);
      }
      await db.run('UPDATE snippets SET tag_string = ? WHERE id = ?', [tags.join(' '), snippetId]);
    },

    async update(
      id: string,
      patch: {
        name?: string;
        description?: string;
        language?: string;
        category?: string;
        kind?: string;
        code?: string;
        tags?: string[];
      },
    ): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.name !== undefined) {
        if (!patch.name.trim()) throw new Error('El nombre no puede estar vacío.');
        fields.push('name = ?');
        params.push(patch.name.trim());
      }
      if (patch.description !== undefined) {
        fields.push('description = ?');
        params.push(patch.description);
      }
      if (patch.language !== undefined) {
        fields.push('language = ?');
        params.push(patch.language.trim() || 'bash');
      }
      if (patch.category !== undefined) {
        fields.push('category = ?');
        params.push(validateCategory(patch.category));
      }
      if (patch.kind !== undefined && (SNIPPET_KINDS as readonly string[]).includes(patch.kind)) {
        fields.push('kind = ?');
        params.push(patch.kind);
      }
      if (patch.code !== undefined) {
        fields.push('code = ?');
        params.push(patch.code);
      }
      if (fields.length) {
        fields.push('updated_at = ?');
        params.push(nowIso(), id);
        await db.run(`UPDATE snippets SET ${fields.join(', ')} WHERE id = ?`, params);
      }
      if (patch.tags !== undefined) await this.setTags(id, patch.tags);
    },

    async remove(id: string): Promise<void> {
      const rows = await db.all<{ name: string }>('SELECT name FROM snippets WHERE id = ?', [id]);
      await db.run('DELETE FROM snippets WHERE id = ?', [id]);
      if (rows[0]) {
        await logActivity(db, { entity_type: 'snippet', entity_id: id, action: 'deleted', title: rows[0].name });
      }
    },

    async linkNote(snippetId: string, noteId: string): Promise<void> {
      await db.run(
        'INSERT OR IGNORE INTO note_snippets(note_id, snippet_id) VALUES (?, ?)',
        [noteId, snippetId],
      );
    },

    async unlinkNote(snippetId: string, noteId: string): Promise<void> {
      await db.run('DELETE FROM note_snippets WHERE note_id = ? AND snippet_id = ?', [noteId, snippetId]);
    },

    async notesFor(snippetId: string): Promise<{ id: string; title: string }[]> {
      return db.all<{ id: string; title: string }>(
        'SELECT n.id, n.title FROM note_snippets ns JOIN notes n ON n.id = ns.note_id WHERE ns.snippet_id = ? ORDER BY n.title',
        [snippetId],
      );
    },

    async forNote(noteId: string): Promise<SnippetSummary[]> {
      const rows = await db.all<SnippetRow>(
        `SELECT s.*, (SELECT group_concat(t.name, char(31)) FROM snippet_tags st
            JOIN tags t ON t.id = st.tag_id WHERE st.snippet_id = s.id) AS tag_csv,
          (SELECT COUNT(*) FROM note_snippets ns WHERE ns.snippet_id = s.id) AS note_count
          FROM snippets s JOIN note_snippets ns ON ns.snippet_id = s.id
          WHERE ns.note_id = ? ORDER BY s.name COLLATE NOCASE`,
        [noteId],
      );
      return rows.map(toSummary);
    },
  };
}

export type SnippetsRepo = ReturnType<typeof snippetsRepo>;
