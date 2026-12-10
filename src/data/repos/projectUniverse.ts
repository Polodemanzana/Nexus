import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type {
  ProjectElement,
  ProjectElementRelation,
  ProjectElementStatus,
  ProjectGoal,
  ProjectGoalStatus,
  ProjectRelationKind,
  ProjectUniverseData,
  ProjectUniverseStats,
} from '@/types';

const ELEMENT_STATUSES: ProjectElementStatus[] = ['implemented', 'pending', 'incomplete', 'blocked'];
const GOAL_STATUSES: ProjectGoalStatus[] = ['pending', 'in_progress', 'completed', 'blocked'];
const RELATION_KINDS: ProjectRelationKind[] = [
  'executes',
  'depends_on',
  'hosted_in',
  'connects_to',
  'protects',
  'uses',
  'documents',
  'part_of',
];

function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function projectUniverseRepo(db: DbClient) {
  return {
    async listElements(projectId: string): Promise<ProjectElement[]> {
      const rows = await db.all<{
        id: string;
        project_id: string;
        name: string;
        description: string;
        category: string;
        type: string;
        status: ProjectElementStatus;
        technologies: string;
        tags: string;
        note_id: string | null;
        created_at: string;
        updated_at: string;
      }>('SELECT * FROM project_elements WHERE project_id = ? ORDER BY created_at ASC', [projectId]);
      return rows.map((row) => ({
        ...row,
        technologies: parseJsonArray(row.technologies),
        tags: parseJsonArray(row.tags),
      }));
    },

    async createElement(input: {
      projectId: string;
      name: string;
      description?: string;
      category?: string;
      type?: string;
      status?: ProjectElementStatus;
      technologies?: string[];
      tags?: string[];
      noteId?: string | null;
    }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre del elemento no puede estar vacío.');
      const status = input.status ?? 'pending';
      if (!ELEMENT_STATUSES.includes(status)) throw new Error('Estado de elemento no válido.');
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO project_elements(id, project_id, name, description, category, type, status, technologies, tags, note_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          name,
          input.description ?? '',
          input.category ?? '',
          input.type ?? '',
          status,
          JSON.stringify(input.technologies ?? []),
          JSON.stringify(input.tags ?? []),
          input.noteId ?? null,
          timestamp,
          timestamp,
        ],
      );
      await db.run('UPDATE projects SET updated_at = ? WHERE id = ?', [timestamp, input.projectId]);
      return id;
    },

    async updateElement(
      id: string,
      patch: {
        name?: string;
        description?: string;
        category?: string;
        type?: string;
        status?: ProjectElementStatus;
        technologies?: string[];
        tags?: string[];
        noteId?: string | null;
      },
    ): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.name !== undefined) {
        const name = patch.name.trim();
        if (!name) throw new Error('El nombre del elemento no puede estar vacío.');
        fields.push('name = ?');
        params.push(name);
      }
      if (patch.description !== undefined) {
        fields.push('description = ?');
        params.push(patch.description);
      }
      if (patch.category !== undefined) {
        fields.push('category = ?');
        params.push(patch.category);
      }
      if (patch.type !== undefined) {
        fields.push('type = ?');
        params.push(patch.type);
      }
      if (patch.status !== undefined) {
        if (!ELEMENT_STATUSES.includes(patch.status)) throw new Error('Estado de elemento no válido.');
        fields.push('status = ?');
        params.push(patch.status);
      }
      if (patch.technologies !== undefined) {
        fields.push('technologies = ?');
        params.push(JSON.stringify(patch.technologies));
      }
      if (patch.tags !== undefined) {
        fields.push('tags = ?');
        params.push(JSON.stringify(patch.tags));
      }
      if (patch.noteId !== undefined) {
        fields.push('note_id = ?');
        params.push(patch.noteId);
      }
      if (!fields.length) return;
      fields.push('updated_at = ?');
      params.push(nowIso());
      params.push(id);
      await db.run(`UPDATE project_elements SET ${fields.join(', ')} WHERE id = ?`, params);
    },

    async removeElement(id: string): Promise<void> {
      await db.run('DELETE FROM project_elements WHERE id = ?', [id]);
    },

    async listRelations(projectId: string): Promise<ProjectElementRelation[]> {
      const rows = await db.all<{
        source_id: string;
        target_id: string;
        kind: ProjectRelationKind;
        created_at: string;
      }>(
        `SELECT r.* FROM project_element_relations r
         JOIN project_elements s ON s.id = r.source_id
         JOIN project_elements t ON t.id = r.target_id
         WHERE s.project_id = ? AND t.project_id = ?`,
        [projectId, projectId],
      );
      return rows;
    },

    async addRelation(sourceId: string, targetId: string, kind: ProjectRelationKind): Promise<void> {
      if (sourceId === targetId) throw new Error('No se puede relacionar un elemento consigo mismo.');
      if (!RELATION_KINDS.includes(kind)) throw new Error('Tipo de relación no válido.');
      await db.run(
        'INSERT OR IGNORE INTO project_element_relations(source_id, target_id, kind, created_at) VALUES (?, ?, ?, ?)',
        [sourceId, targetId, kind, nowIso()],
      );
    },

    async removeRelation(sourceId: string, targetId: string): Promise<void> {
      await db.run('DELETE FROM project_element_relations WHERE source_id = ? AND target_id = ?', [
        sourceId,
        targetId,
      ]);
    },

    async listGoals(projectId: string): Promise<ProjectGoal[]> {
      const rows = await db.all<{
        id: string;
        project_id: string;
        element_id: string | null;
        title: string;
        status: ProjectGoalStatus;
        created_at: string;
        updated_at: string;
      }>('SELECT * FROM project_goals WHERE project_id = ? ORDER BY created_at ASC', [projectId]);
      return rows;
    },

    async createGoal(input: { projectId: string; title: string; elementId?: string | null; status?: ProjectGoalStatus }): Promise<string> {
      const title = input.title.trim();
      if (!title) throw new Error('El título del objetivo no puede estar vacío.');
      const status = input.status ?? 'pending';
      if (!GOAL_STATUSES.includes(status)) throw new Error('Estado de objetivo no válido.');
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO project_goals(id, project_id, element_id, title, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.projectId, input.elementId ?? null, title, status, timestamp, timestamp],
      );
      return id;
    },

    async updateGoal(id: string, patch: { title?: string; elementId?: string | null; status?: ProjectGoalStatus }): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.title !== undefined) {
        const title = patch.title.trim();
        if (!title) throw new Error('El título del objetivo no puede estar vacío.');
        fields.push('title = ?');
        params.push(title);
      }
      if (patch.elementId !== undefined) {
        fields.push('element_id = ?');
        params.push(patch.elementId);
      }
      if (patch.status !== undefined) {
        if (!GOAL_STATUSES.includes(patch.status)) throw new Error('Estado de objetivo no válido.');
        fields.push('status = ?');
        params.push(patch.status);
      }
      if (!fields.length) return;
      fields.push('updated_at = ?');
      params.push(nowIso());
      params.push(id);
      await db.run(`UPDATE project_goals SET ${fields.join(', ')} WHERE id = ?`, params);
    },

    async removeGoal(id: string): Promise<void> {
      await db.run('DELETE FROM project_goals WHERE id = ?', [id]);
    },

    async load(projectId: string): Promise<ProjectUniverseData> {
      const elements = await this.listElements(projectId);
      const relations = await this.listRelations(projectId);
      const goals = await this.listGoals(projectId);

      const adjacency = new Map<string, Set<string>>();
      for (const e of elements) adjacency.set(e.id, new Set());
      for (const r of relations) {
        adjacency.get(r.source_id)?.add(r.target_id);
        adjacency.get(r.target_id)?.add(r.source_id);
      }

      const implemented = elements.filter((e) => e.status === 'implemented').length;
      const pending = elements.filter((e) => e.status === 'pending').length;
      const incomplete = elements.filter((e) => e.status === 'incomplete').length;
      const blocked = elements.filter((e) => e.status === 'blocked').length;
      const isolated = elements.filter((e) => (adjacency.get(e.id)?.size ?? 0) === 0).length;

      // An element has an incomplete dependency when it depends on something not implemented.
      const elementById = new Map(elements.map((e) => [e.id, e]));
      let incompleteDependencies = 0;
      for (const r of relations) {
        if (r.kind !== 'depends_on') continue;
        const target = elementById.get(r.target_id);
        if (target && target.status !== 'implemented') incompleteDependencies += 1;
      }

      const goalsTotal = goals.length;
      const goalsCompleted = goals.filter((g) => g.status === 'completed').length;
      const progress = goalsTotal > 0 ? Math.round((goalsCompleted / goalsTotal) * 100) : 0;

      const stats: ProjectUniverseStats = {
        elements: elements.length,
        implemented,
        pending,
        incomplete,
        blocked,
        isolated,
        incompleteDependencies,
        goalsTotal,
        goalsCompleted,
        progress,
      };

      return { projectId, elements, relations, goals, stats };
    },
  };
}

export type ProjectUniverseRepo = ReturnType<typeof projectUniverseRepo>;
