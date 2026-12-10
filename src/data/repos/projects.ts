import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type { ActivityEntry, NoteRef, ProjectDetail, ProjectStatus, ProjectSummary, ResourceRef } from '@/types';
import { logActivity } from './activity';

const STATUSES: ProjectStatus[] = ['planning', 'in_progress', 'on_hold', 'completed', 'archived'];

function parseTech(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function projectsRepo(db: DbClient) {
  return {
    async list(options: { status?: ProjectStatus | 'all'; search?: string; sort?: 'updated' | 'name' } = {}): Promise<ProjectSummary[]> {
      const where: string[] = [];
      const params: string[] = [];
      if (options.status && options.status !== 'all') {
        where.push('p.status = ?');
        params.push(options.status);
      }
      if (options.search?.trim()) {
        where.push('(p.name LIKE ? OR p.description LIKE ?)');
        const like = `%${options.search.trim()}%`;
        params.push(like, like);
      }
      const order = options.sort === 'name' ? 'p.name COLLATE NOCASE ASC' : 'p.updated_at DESC';
      const rows = await db.all<{
        id: string;
        name: string;
        description: string;
        status: ProjectStatus;
        technologies: string;
        objectives: string;
        documentation: string;
        created_at: string;
        updated_at: string;
        note_count: number;
        resource_count: number;
      }>(
        `SELECT p.*,
                (SELECT COUNT(*) FROM project_notes pn WHERE pn.project_id = p.id) AS note_count,
                0 AS resource_count
           FROM projects p
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY ${order}`,
        params,
      );
      return rows.map((row) => ({ ...row, technologies: parseTech(row.technologies) }));
    },

    async get(id: string): Promise<ProjectDetail | null> {
      const rows = await db.all<{
        id: string;
        name: string;
        description: string;
        status: ProjectStatus;
        technologies: string;
        objectives: string;
        documentation: string;
        created_at: string;
        updated_at: string;
        note_count: number;
      }>('SELECT p.*, (SELECT COUNT(*) FROM project_notes pn WHERE pn.project_id = p.id) AS note_count FROM projects p WHERE p.id = ?', [id]);
      const row = rows[0];
      if (!row) return null;

      // Resources are linked to projects through their shared notes.
      const notes = await db.all<NoteRef>(
        `SELECT n.id, n.title FROM project_notes pn JOIN notes n ON n.id = pn.note_id
          WHERE pn.project_id = ? ORDER BY n.title COLLATE NOCASE`,
        [id],
      );
      const resources = await db.all<ResourceRef>(
        `SELECT DISTINCT r.id, r.title, r.url
           FROM resources r
           JOIN resource_notes rn ON rn.resource_id = r.id
           JOIN project_notes pn ON pn.note_id = rn.note_id
          WHERE pn.project_id = ?
          ORDER BY r.title COLLATE NOCASE`,
        [id],
      );
      const activity = await db.all<ActivityEntry>(
        'SELECT * FROM activity_log WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT 20',
        ['project', id],
      );

      return {
        ...row,
        technologies: parseTech(row.technologies),
        resource_count: resources.length,
        notes,
        resources,
        activity,
      };
    },

    async create(input: {
      name: string;
      description?: string;
      status?: ProjectStatus;
      technologies?: string[];
      objectives?: string;
      documentation?: string;
    }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre del proyecto no puede estar vacío.');
      const status = input.status ?? 'planning';
      if (!STATUSES.includes(status)) throw new Error('Estado de proyecto no válido.');
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO projects(id, name, description, status, technologies, objectives, documentation, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          input.description ?? '',
          status,
          JSON.stringify(input.technologies ?? []),
          input.objectives ?? '',
          input.documentation ?? '',
          timestamp,
          timestamp,
        ],
      );
      await logActivity(db, { entity_type: 'project', entity_id: id, action: 'created', title: name });
      return id;
    },

    async update(
      id: string,
      patch: {
        name?: string;
        description?: string;
        status?: ProjectStatus;
        technologies?: string[];
        objectives?: string;
        documentation?: string;
      },
    ): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.name !== undefined) {
        const name = patch.name.trim();
        if (!name) throw new Error('El nombre del proyecto no puede estar vacío.');
        fields.push('name = ?');
        params.push(name);
      }
      if (patch.description !== undefined) {
        fields.push('description = ?');
        params.push(patch.description);
      }
      if (patch.status !== undefined) {
        if (!STATUSES.includes(patch.status)) throw new Error('Estado de proyecto no válido.');
        fields.push('status = ?');
        params.push(patch.status);
      }
      if (patch.technologies !== undefined) {
        fields.push('technologies = ?');
        params.push(JSON.stringify(patch.technologies));
      }
      if (patch.objectives !== undefined) {
        fields.push('objectives = ?');
        params.push(patch.objectives);
      }
      if (patch.documentation !== undefined) {
        fields.push('documentation = ?');
        params.push(patch.documentation);
      }
      if (!fields.length) return;
      fields.push('updated_at = ?');
      params.push(nowIso());
      params.push(id);
      await db.run(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`, params);
      const rows = await db.all<{ name: string }>('SELECT name FROM projects WHERE id = ?', [id]);
      if (rows[0]) {
        await logActivity(db, {
          entity_type: 'project',
          entity_id: id,
          action: patch.status ? `status:${patch.status}` : 'updated',
          title: rows[0].name,
        });
      }
    },

    async remove(id: string): Promise<void> {
      const rows = await db.all<{ name: string }>('SELECT name FROM projects WHERE id = ?', [id]);
      await db.run('DELETE FROM projects WHERE id = ?', [id]);
      if (rows[0]) {
        await logActivity(db, { entity_type: 'project', entity_id: id, action: 'deleted', title: rows[0].name });
      }
    },

    async linkNote(projectId: string, noteId: string): Promise<void> {
      await db.run(
        'INSERT OR IGNORE INTO project_notes(project_id, note_id, created_at) VALUES (?, ?, ?)',
        [projectId, noteId, nowIso()],
      );
      await db.run('UPDATE projects SET updated_at = ? WHERE id = ?', [nowIso(), projectId]);
    },

    async unlinkNote(projectId: string, noteId: string): Promise<void> {
      await db.run('DELETE FROM project_notes WHERE project_id = ? AND note_id = ?', [projectId, noteId]);
    },

    async statusCounts(): Promise<Record<ProjectStatus, number>> {
      const rows = await db.all<{ status: ProjectStatus; total: number }>(
        'SELECT status, COUNT(*) AS total FROM projects GROUP BY status',
      );
      const counts: Record<ProjectStatus, number> = {
        planning: 0,
        in_progress: 0,
        on_hold: 0,
        completed: 0,
        archived: 0,
      };
      for (const row of rows) counts[row.status] = row.total;
      return counts;
    },

    async recent(limit = 4): Promise<ProjectSummary[]> {
      return (await this.list()).slice(0, limit);
    },
  };
}

export type ProjectsRepo = ReturnType<typeof projectsRepo>;
