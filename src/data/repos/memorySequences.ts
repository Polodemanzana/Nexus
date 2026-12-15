import type { DbClient } from '../db/driver';
import type {
  MemoryEvent,
  MemoryEventEntityType,
  MemoryEventKind,
  MemorySequence,
  MemorySequenceCategory,
  MemorySequenceDetail,
  MemorySequenceProject,
  MemorySequenceStatus,
} from '@/types';
import { nowIso, uuid } from '@/lib/utils';

/**
 * MEMORY SEQUENCES
 *
 * A sequence is a set of references to real records plus the events those
 * records produced. Nothing here copies a note, a project or a concept: the
 * reconstruction reads the original rows and the append-only event log.
 *
 * The event log is written by triggers in migration 10. `backfill()` imports
 * the timestamps that already existed before this feature (created_at,
 * updated_at, activity_log). Those rows are marked as `backfill`: the UI can
 * say clearly that earlier history is not a complete playback.
 */

export const MEMORY_SEQUENCE_CATEGORIES: readonly MemorySequenceCategory[] = [
  'project',
  'learning',
  'discovery',
  'infrastructure',
  'personal',
];

export const MEMORY_SEQUENCE_CATEGORY_LABELS: Record<MemorySequenceCategory, string> = {
  project: 'Proyectos',
  learning: 'Aprendizaje',
  discovery: 'Descubrimientos',
  infrastructure: 'Infraestructura',
  personal: 'Conocimiento personal',
};

export const MEMORY_SEQUENCE_STATUSES: readonly MemorySequenceStatus[] = ['active', 'completed', 'archived'];

export const MEMORY_SEQUENCE_STATUS_LABELS: Record<MemorySequenceStatus, string> = {
  active: 'Activa',
  completed: 'Completada',
  archived: 'Archivada',
};

const EVENT_KIND_LABELS: Record<MemoryEventKind, string> = {
  note_created: 'Nota creada',
  note_updated: 'Nota modificada',
  note_status: 'Estado de nota',
  note_deleted: 'Nota eliminada',
  project_created: 'Proyecto creado',
  project_updated: 'Proyecto actualizado',
  project_status: 'Estado de proyecto',
  project_deleted: 'Proyecto eliminado',
  relation_created: 'Relación creada',
  relation_status: 'Estado de relación',
  asset_created: 'Ficha de infraestructura creada',
  asset_updated: 'Ficha de infraestructura actualizada',
  asset_deleted: 'Ficha de infraestructura eliminada',
  asset_merged: 'Fichas fusionadas',
  merge_undone: 'Fusión deshecha',
  concept_created: 'Concepto creado',
  concept_updated: 'Concepto actualizado',
  concept_linked: 'Concepto vinculado',
  fragment_created: 'Memory Fragment',
  fragment_status: 'Estado de fragmento',
  element_created: 'Elemento creado',
  element_updated: 'Elemento actualizado',
  element_relation: 'Relación de elementos',
  goal_created: 'Objetivo creado',
  goal_completed: 'Objetivo completado',
  sequence_created: 'Secuencia creada',
  sequence_updated: 'Secuencia actualizada',
  project_linked: 'Proyecto vinculado',
  element_linked: 'Elemento vinculado',
  milestone: 'Hito',
};

export function memoryEventKindLabel(kind: string): string {
  return EVENT_KIND_LABELS[kind as MemoryEventKind] ?? kind;
}

interface SequenceRow {
  id: string;
  name: string;
  description: string;
  category: string;
  status: string;
  started_at: string;
  last_activity_at: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  event_count: number;
  milestone_count: number;
  fragment_count: number;
  element_count: number;
}

function parseJsonObject(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function toSequence(row: SequenceRow, projectIds: string[]): MemorySequence {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category as MemorySequenceCategory,
    status: row.status as MemorySequenceStatus,
    startedAt: row.started_at,
    lastActivityAt: row.last_activity_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    projectIds,
    eventCount: Number(row.event_count ?? 0),
    milestoneCount: Number(row.milestone_count ?? 0),
    fragmentCount: Number(row.fragment_count ?? 0),
    elementCount: Number(row.element_count ?? 0),
  };
}

function validateCategory(value: string): MemorySequenceCategory {
  if (!MEMORY_SEQUENCE_CATEGORIES.includes(value as MemorySequenceCategory)) {
    throw new Error('Categoría de secuencia no válida.');
  }
  return value as MemorySequenceCategory;
}

function validateStatus(value: string): MemorySequenceStatus {
  if (!MEMORY_SEQUENCE_STATUSES.includes(value as MemorySequenceStatus)) {
    throw new Error('Estado de secuencia no válido.');
  }
  return value as MemorySequenceStatus;
}

export function memorySequencesRepo(db: DbClient) {
  const repo = {
    async list(options: { category?: MemorySequenceCategory | 'all'; status?: MemorySequenceStatus | 'all' } = {}): Promise<MemorySequence[]> {
      const where: string[] = [];
      const params: string[] = [];
      if (options.category && options.category !== 'all') {
        where.push('s.category = ?');
        params.push(options.category);
      }
      if (options.status && options.status !== 'all') {
        where.push('s.status = ?');
        params.push(options.status);
      }
      const rows = await db.all<SequenceRow>(
        `SELECT s.*,
                (SELECT COUNT(*) FROM memory_events e
                  WHERE e.sequence_id = s.id
                     OR e.project_id IN (SELECT sp.project_id FROM memory_sequence_projects sp WHERE sp.sequence_id = s.id)
                     OR (e.entity_type = 'note' AND e.entity_id IN (
                          SELECT pn.note_id FROM project_notes pn
                          JOIN memory_sequence_projects sp ON sp.project_id = pn.project_id
                          WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'project' AND e.entity_id IN (
                          SELECT sp.project_id FROM memory_sequence_projects sp WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'concept' AND e.entity_id IN (
                          SELECT cn.concept_id FROM concept_notes cn
                          JOIN project_notes pn ON pn.note_id = cn.note_id
                          JOIN memory_sequence_projects sp ON sp.project_id = pn.project_id
                          WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'snippet' AND e.entity_id IN (
                          SELECT ns.snippet_id FROM note_snippets ns
                          JOIN project_notes pn ON pn.note_id = ns.note_id
                          JOIN memory_sequence_projects sp ON sp.project_id = pn.project_id
                          WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'fragment' AND e.entity_id IN (
                          SELECT f.id FROM memory_fragments f, json_each(f.project_ids) j
                          JOIN memory_sequence_projects sp ON sp.sequence_id = s.id
                          WHERE j.value = sp.project_id))) AS event_count,
                (SELECT COUNT(*) FROM memory_milestones m WHERE m.sequence_id = s.id) AS milestone_count,
                (SELECT COUNT(*) FROM memory_sequence_elements el WHERE el.sequence_id = s.id) AS element_count,
                (SELECT COUNT(*) FROM memory_fragments f
                  WHERE EXISTS (
                    SELECT 1 FROM memory_sequence_projects sp, json_each(f.project_ids) j
                     WHERE sp.sequence_id = s.id AND j.value = sp.project_id
                  )) AS fragment_count
           FROM memory_sequences s
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END,
                   s.last_activity_at DESC, s.name COLLATE NOCASE`,
        params,
      );

      const links = await db.all<{ sequence_id: string; project_id: string }>(
        'SELECT sequence_id, project_id FROM memory_sequence_projects ORDER BY created_at ASC',
      );
      const bySequence = new Map<string, string[]>();
      for (const link of links) {
        const list = bySequence.get(link.sequence_id) ?? [];
        list.push(link.project_id);
        bySequence.set(link.sequence_id, list);
      }
      return rows.map((row) => toSequence(row, bySequence.get(row.id) ?? []));
    },

    async get(id: string): Promise<MemorySequenceDetail | null> {
      const rows = await db.all<SequenceRow>(
        `SELECT s.*,
                (SELECT COUNT(*) FROM memory_events e
                  WHERE e.sequence_id = s.id
                     OR e.project_id IN (SELECT sp.project_id FROM memory_sequence_projects sp WHERE sp.sequence_id = s.id)
                     OR (e.entity_type = 'note' AND e.entity_id IN (
                          SELECT pn.note_id FROM project_notes pn
                          JOIN memory_sequence_projects sp ON sp.project_id = pn.project_id
                          WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'project' AND e.entity_id IN (
                          SELECT sp.project_id FROM memory_sequence_projects sp WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'concept' AND e.entity_id IN (
                          SELECT cn.concept_id FROM concept_notes cn
                          JOIN project_notes pn ON pn.note_id = cn.note_id
                          JOIN memory_sequence_projects sp ON sp.project_id = pn.project_id
                          WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'snippet' AND e.entity_id IN (
                          SELECT ns.snippet_id FROM note_snippets ns
                          JOIN project_notes pn ON pn.note_id = ns.note_id
                          JOIN memory_sequence_projects sp ON sp.project_id = pn.project_id
                          WHERE sp.sequence_id = s.id))
                     OR (e.entity_type = 'fragment' AND e.entity_id IN (
                          SELECT f.id FROM memory_fragments f, json_each(f.project_ids) j
                          JOIN memory_sequence_projects sp ON sp.sequence_id = s.id
                          WHERE j.value = sp.project_id))) AS event_count,
                (SELECT COUNT(*) FROM memory_milestones m WHERE m.sequence_id = s.id) AS milestone_count,
                (SELECT COUNT(*) FROM memory_sequence_elements el WHERE el.sequence_id = s.id) AS element_count,
                (SELECT COUNT(*) FROM memory_fragments f
                  WHERE EXISTS (
                    SELECT 1 FROM memory_sequence_projects sp, json_each(f.project_ids) j
                     WHERE sp.sequence_id = s.id AND j.value = sp.project_id
                  )) AS fragment_count
           FROM memory_sequences s WHERE s.id = ?`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;

      const projects = await db.all<MemorySequenceProject>(
        `SELECT p.id AS projectId, p.name, p.status
           FROM memory_sequence_projects sp JOIN projects p ON p.id = sp.project_id
          WHERE sp.sequence_id = ? ORDER BY p.name COLLATE NOCASE`,
        [id],
      );
      const projectIds = projects.map((project) => project.projectId);

      const elements = await db.all<{
        id: string;
        sequence_id: string;
        entity_type: string;
        entity_id: string;
        label: string;
        created_at: string;
      }>(
        `SELECT id, sequence_id, entity_type, entity_id, label, created_at
           FROM memory_sequence_elements WHERE sequence_id = ? ORDER BY created_at ASC`,
        [id],
      );

      const milestones = await db.all<{
        id: string;
        sequence_id: string;
        title: string;
        description: string;
        occurred_at: string;
        source_event_id: string | null;
        created_at: string;
      }>(
        `SELECT id, sequence_id, title, description, occurred_at, source_event_id, created_at
           FROM memory_milestones WHERE sequence_id = ? ORDER BY occurred_at ASC`,
        [id],
      );

      const eventRows = await this.eventsFor(id, projectIds);
      const noteProjectRows = projectIds.length
        ? await db.all<{ note_id: string; project_id: string }>(
            `SELECT note_id, project_id FROM project_notes WHERE project_id IN (${projectIds.map(() => '?').join(',')})`,
            projectIds,
          )
        : [];
      const projectByNote = new Map<string, string>();
      for (const link of noteProjectRows) projectByNote.set(link.note_id, link.project_id);

      const events = linkRelatedEvents(
        eventRows.map((event) => ({
          ...event,
          relatedEventIds: [],
        })),
        projectByNote,
      );

      return {
        sequence: toSequence(row, projectIds),
        projects,
        elements: elements.map((element) => ({
          id: element.id,
          sequenceId: element.sequence_id,
          entityType: element.entity_type as MemoryEventEntityType,
          entityId: element.entity_id,
          label: element.label,
          createdAt: element.created_at,
        })),
        events,
        milestones: milestones.map((milestone) => ({
          id: milestone.id,
          sequenceId: milestone.sequence_id,
          title: milestone.title,
          description: milestone.description,
          occurredAt: milestone.occurred_at,
          sourceEventId: milestone.source_event_id,
          createdAt: milestone.created_at,
        })),
        stats: {
          events: events.length,
          linkedProjects: projects.length,
          linkedElements: elements.length,
          fragments: row.fragment_count,
          milestones: milestones.length,
          backfilledEvents: events.filter((event) => event.source === 'backfill').length,
        },
      };
    },

    /** Events that belong to a sequence through direct links or its projects. */
    async eventsFor(sequenceId: string, projectIds: string[]): Promise<Omit<MemoryEvent, 'relatedEventIds'>[]> {
      const conditions = ['e.sequence_id = ?'];
      const params: string[] = [sequenceId];
      if (projectIds.length) {
        const inProjects = `(${projectIds.map(() => '?').join(',')})`;
        conditions.push(`e.project_id IN ${inProjects}`);
        params.push(...projectIds);
        conditions.push(
          `(e.entity_type = 'note' AND e.entity_id IN (SELECT note_id FROM project_notes WHERE project_id IN ${inProjects}))`,
        );
        params.push(...projectIds);
        conditions.push(
          `(e.entity_type = 'project' AND e.entity_id IN ${inProjects})`,
        );
        params.push(...projectIds);
        conditions.push(
          `(e.entity_type = 'concept' AND e.entity_id IN (
             SELECT cn.concept_id FROM concept_notes cn
             JOIN project_notes pn ON pn.note_id = cn.note_id
             WHERE pn.project_id IN ${inProjects}))`,
        );
        params.push(...projectIds);
        conditions.push(
          `(e.entity_type = 'snippet' AND e.entity_id IN (
             SELECT ns.snippet_id FROM note_snippets ns
             JOIN project_notes pn ON pn.note_id = ns.note_id
             WHERE pn.project_id IN ${inProjects}))`,
        );
        params.push(...projectIds);
        conditions.push(
          `(e.entity_type = 'fragment' AND e.entity_id IN (
             SELECT f.id FROM memory_fragments f, json_each(f.project_ids) j
             WHERE j.value IN ${inProjects}))`,
        );
        params.push(...projectIds);
      }
      const rows = await db.all<{
        id: string;
        sequence_id: string | null;
        kind: string;
        entity_type: string;
        entity_id: string;
        project_id: string | null;
        title: string;
        detail: string;
        occurred_at: string;
        source: string;
        source_key: string | null;
        metadata: string;
        created_at: string;
      }>(
        `SELECT e.id, e.sequence_id, e.kind, e.entity_type, e.entity_id, e.project_id,
                e.title, e.detail, e.occurred_at, e.source, e.source_key, e.metadata, e.created_at
           FROM memory_events e
          WHERE ${conditions.join(' OR ')}
          ORDER BY e.occurred_at ASC, e.id ASC
          LIMIT 5000`,
        params,
      );
      return rows.map((event) => ({
        id: event.id,
        sequenceId: event.sequence_id,
        kind: event.kind as MemoryEventKind,
        entityType: event.entity_type as MemoryEventEntityType,
        entityId: event.entity_id,
        projectId: event.project_id,
        title: event.title,
        detail: event.detail,
        occurredAt: event.occurred_at,
        source: event.source as MemoryEvent['source'],
        sourceKey: event.source_key,
        metadata: parseJsonObject(event.metadata),
        createdAt: event.created_at,
      }));
    },

    async create(input: {
      name: string;
      description?: string;
      category: MemorySequenceCategory;
      status?: MemorySequenceStatus;
      startedAt?: string;
      projectIds?: string[];
    }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('La secuencia necesita un nombre.');
      // Import the timestamps that already exist before the first read, so the
      // sequence is not empty for a library created before this feature.
      await this.backfill();
      const category = validateCategory(input.category);
      const status = validateStatus(input.status ?? 'active');
      const id = uuid();
      const timestamp = nowIso();
      const startedAt = input.startedAt?.trim() || timestamp;
      await db.run(
        `INSERT INTO memory_sequences(id, name, description, category, status, started_at, last_activity_at, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          input.description ?? '',
          category,
          status,
          startedAt,
          startedAt,
          status === 'archived' ? timestamp : null,
          timestamp,
          timestamp,
        ],
      );
      for (const projectId of [...new Set(input.projectIds ?? [])]) {
        await this.linkProject(id, projectId);
      }
      return id;
    },

    async update(
      id: string,
      patch: {
        name?: string;
        description?: string;
        category?: MemorySequenceCategory;
        status?: MemorySequenceStatus;
        startedAt?: string;
      },
    ): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.name !== undefined) {
        const name = patch.name.trim();
        if (!name) throw new Error('La secuencia necesita un nombre.');
        fields.push('name = ?');
        params.push(name);
      }
      if (patch.description !== undefined) {
        fields.push('description = ?');
        params.push(patch.description);
      }
      if (patch.category !== undefined) {
        fields.push('category = ?');
        params.push(validateCategory(patch.category));
      }
      if (patch.status !== undefined) {
        const status = validateStatus(patch.status);
        fields.push('status = ?');
        params.push(status);
        fields.push('archived_at = ?');
        params.push(status === 'archived' ? nowIso() : null);
      }
      if (patch.startedAt !== undefined) {
        if (!patch.startedAt.trim()) throw new Error('La fecha de inicio no puede estar vacía.');
        fields.push('started_at = ?');
        params.push(patch.startedAt);
      }
      if (!fields.length) return;
      fields.push('updated_at = ?');
      params.push(nowIso());
      params.push(id);
      await db.run(`UPDATE memory_sequences SET ${fields.join(', ')} WHERE id = ?`, params);
      await this.record({
        sequenceId: id,
        kind: 'sequence_updated',
        entityType: 'sequence',
        entityId: id,
        title: 'Secuencia actualizada',
        detail: 'Se modificaron los datos de la secuencia.',
        source: 'manual',
      });
    },

    async archive(id: string): Promise<void> {
      const timestamp = nowIso();
      await db.run(
        "UPDATE memory_sequences SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ?",
        [timestamp, timestamp, id],
      );
      await this.record({
        sequenceId: id,
        kind: 'sequence_updated',
        entityType: 'sequence',
        entityId: id,
        title: 'Secuencia archivada',
        detail: 'La secuencia pasó al archivo.',
        source: 'manual',
        occurredAt: timestamp,
      });
    },

    async remove(id: string): Promise<void> {
      await db.run('DELETE FROM memory_sequences WHERE id = ?', [id]);
    },

    async linkProject(sequenceId: string, projectId: string): Promise<void> {
      await db.run(
        'INSERT OR IGNORE INTO memory_sequence_projects(sequence_id, project_id, created_at) VALUES (?, ?, ?)',
        [sequenceId, projectId, nowIso()],
      );
    },

    async unlinkProject(sequenceId: string, projectId: string): Promise<void> {
      await db.run('DELETE FROM memory_sequence_projects WHERE sequence_id = ? AND project_id = ?', [
        sequenceId,
        projectId,
      ]);
    },

    async linkElement(input: {
      sequenceId: string;
      entityType: MemoryEventEntityType;
      entityId: string;
      label: string;
    }): Promise<void> {
      const label = input.label.trim();
      if (!label) throw new Error('El elemento necesita un nombre.');
      await db.run(
        `INSERT OR IGNORE INTO memory_sequence_elements(id, sequence_id, entity_type, entity_id, label, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [uuid(), input.sequenceId, input.entityType, input.entityId, label, nowIso()],
      );
    },

    async unlinkElement(sequenceId: string, elementId: string): Promise<void> {
      await db.run('DELETE FROM memory_sequence_elements WHERE sequence_id = ? AND id = ?', [sequenceId, elementId]);
    },

    async addMilestone(input: {
      sequenceId: string;
      title: string;
      description?: string;
      occurredAt?: string;
      sourceEventId?: string | null;
    }): Promise<string> {
      const title = input.title.trim();
      if (!title) throw new Error('El hito necesita un título.');
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO memory_milestones(id, sequence_id, title, description, occurred_at, source_event_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.sequenceId, title, input.description ?? '', input.occurredAt?.trim() || timestamp, input.sourceEventId ?? null, timestamp],
      );
      return id;
    },

    async removeMilestone(id: string): Promise<void> {
      await db.run('DELETE FROM memory_milestones WHERE id = ?', [id]);
    },

    async record(input: {
      sequenceId?: string | null;
      kind: MemoryEventKind;
      entityType: MemoryEventEntityType;
      entityId: string;
      projectId?: string | null;
      title: string;
      detail?: string;
      occurredAt?: string;
      source?: 'live' | 'backfill' | 'manual';
      sourceKey?: string | null;
      metadata?: Record<string, unknown>;
    }): Promise<string> {
      const id = `mem-${uuid()}`;
      const timestamp = input.occurredAt?.trim() || nowIso();
      await db.run(
        `INSERT OR IGNORE INTO memory_events(id, sequence_id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.sequenceId ?? null,
          input.kind,
          input.entityType,
          input.entityId,
          input.projectId ?? null,
          input.title,
          input.detail ?? '',
          timestamp,
          input.source ?? 'manual',
          input.sourceKey ?? null,
          JSON.stringify(input.metadata ?? {}),
          timestamp,
        ],
      );
      if (input.sourceKey) {
        const rows = await db.all<{ id: string }>('SELECT id FROM memory_events WHERE source_key = ?', [input.sourceKey]);
        if (rows[0]) return rows[0].id;
      }
      return id;
    },

    /**
     * Imports only timestamps that are already stored. It is idempotent and
     * marks the rows as `backfill`; the UI never presents them as a complete
     * historical playback.
     */
    async backfill(): Promise<{ inserted: number; before: number }> {
      const before = await count(db, 'SELECT COUNT(*) AS total FROM memory_events');

      const statements = [
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-note-created-' || id, 'note_created', 'note', id, title, 'Nota creada.', created_at, 'backfill', 'note:created:' || id, created_at
           FROM notes`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-note-updated-' || id || '-' || updated_at, 'note_updated', 'note', id, title,
                'Última modificación registrada.', updated_at, 'backfill',
                'note:updated:' || id || ':' || updated_at, '{}', updated_at
           FROM notes WHERE updated_at <> created_at`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-project-created-' || id, 'project_created', 'project', id, id, name, 'Proyecto creado.', created_at, 'backfill', 'project:created:' || id, created_at
           FROM projects`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-project-updated-' || id || '-' || updated_at, 'project_updated', 'project', id, id, name,
                'Última modificación registrada.', updated_at, 'backfill',
                'project:updated:' || id || ':' || updated_at, updated_at
           FROM projects WHERE updated_at <> created_at`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-activity-' || a.id,
                CASE
                  WHEN a.action = 'deleted' THEN 'note_deleted'
                  WHEN a.action LIKE 'status:%' THEN 'project_status'
                  WHEN a.action IN ('archived', 'restored', 'renamed') THEN 'note_updated'
                  ELSE 'note_updated'
                END,
                a.entity_type,
                a.entity_id,
                CASE WHEN a.entity_type = 'project' THEN a.entity_id ELSE NULL END,
                a.title, a.action, a.created_at, 'backfill', 'activity:' || a.id,
                json_object('action', a.action), a.created_at
           FROM activity_log a
          WHERE a.entity_type IN ('note', 'project')
            AND (a.action = 'deleted' OR a.action LIKE 'status:%' OR a.action IN ('archived', 'restored', 'renamed'))`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-note-link-' || a || '-' || b, 'relation_created', 'note', a,
                'Relación entre notas',
                (SELECT title FROM notes WHERE id = a) || ' ↔ ' || (SELECT title FROM notes WHERE id = b),
                created_at, 'backfill', 'note-link:' || a || ':' || b,
                json_object('sourceId', a, 'targetId', b), created_at
           FROM (
             SELECT MIN(source_id, target_id) AS a, MAX(source_id, target_id) AS b, MIN(created_at) AS created_at
               FROM note_links GROUP BY MIN(source_id, target_id), MAX(source_id, target_id)
           )`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-project-note-' || project_id || '-' || note_id, 'relation_created', 'project', project_id, project_id,
                (SELECT name FROM projects WHERE id = project_id),
                'Nota vinculada al proyecto: ' || (SELECT title FROM notes WHERE id = note_id),
                created_at, 'backfill', 'project-note:' || project_id || ':' || note_id,
                json_object('projectId', project_id, 'noteId', note_id), created_at
           FROM project_notes`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-concept-created-' || id, 'concept_created', 'concept', id, name, 'Concepto creado.', created_at, 'backfill', 'concept:created:' || id, created_at
           FROM concepts`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-concept-updated-' || id || '-' || updated_at, 'concept_updated', 'concept', id, name,
                'Última modificación registrada.', updated_at, 'backfill',
                'concept:updated:' || id || ':' || updated_at, updated_at
           FROM concepts WHERE updated_at <> created_at`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-concept-note-' || concept_id || '-' || note_id, 'concept_linked', 'concept', concept_id,
                (SELECT name FROM concepts WHERE id = concept_id),
                'Concepto vinculado a la nota: ' || (SELECT title FROM notes WHERE id = note_id),
                created_at, 'backfill', 'concept-note:' || concept_id || ':' || note_id,
                json_object('conceptId', concept_id, 'noteId', note_id), created_at
           FROM concept_notes`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-concept-link-' || a || '-' || b, 'relation_created', 'concept', a,
                'Relación entre conceptos',
                (SELECT name FROM concepts WHERE id = a) || ' ↔ ' || (SELECT name FROM concepts WHERE id = b),
                created_at, 'backfill', 'concept-link:' || a || ':' || b,
                json_object('sourceId', a, 'targetId', b), created_at
           FROM (
             SELECT MIN(source_id, target_id) AS a, MAX(source_id, target_id) AS b, MIN(created_at) AS created_at
               FROM concept_links GROUP BY MIN(source_id, target_id), MAX(source_id, target_id)
           )`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-fragment-created-' || id, 'fragment_created', 'fragment', id, title, 'Memory Fragment creado.', discovered_at, 'backfill', 'fragment:created:' || id, discovered_at
           FROM memory_fragments`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-fragment-status-' || id || '-' || updated_at, 'fragment_status', 'fragment', id, title,
                'Estado: ' || status, updated_at, 'backfill',
                'fragment:status:' || id || ':' || updated_at,
                json_object('status', status), updated_at
           FROM memory_fragments WHERE updated_at <> discovered_at`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-element-created-' || id, 'element_created', 'element', id, project_id, name, 'Elemento creado.', created_at, 'backfill', 'element:created:' || id, created_at
           FROM project_elements`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-element-updated-' || id || '-' || updated_at, 'element_updated', 'element', id, project_id, name,
                'Última modificación registrada.', updated_at, 'backfill',
                'element:updated:' || id || ':' || updated_at, updated_at
           FROM project_elements WHERE updated_at <> created_at`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-element-relation-' || r.source_id || '-' || r.target_id, 'element_relation', 'element', r.source_id,
                s.project_id, 'Relación entre elementos',
                s.name || ' → ' || t.name || ' (' || r.kind || ')',
                r.created_at, 'backfill', 'element-relation:' || r.source_id || ':' || r.target_id,
                json_object('sourceId', r.source_id, 'targetId', r.target_id, 'kind', r.kind), r.created_at
           FROM project_element_relations r
           JOIN project_elements s ON s.id = r.source_id
           JOIN project_elements t ON t.id = r.target_id`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
         SELECT 'mem-backfill-goal-created-' || id, 'goal_created', 'goal', id, project_id, title, 'Objetivo creado.', created_at, 'backfill', 'goal:created:' || id, created_at
           FROM project_goals`,
        `INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
         SELECT 'mem-backfill-goal-status-' || id || '-' || updated_at,
                CASE WHEN status = 'completed' THEN 'goal_completed' ELSE 'project_updated' END,
                'goal', id, project_id, title, 'Estado: ' || status, updated_at, 'backfill',
                'goal:status:' || id || ':' || updated_at, json_object('status', status), updated_at
           FROM project_goals WHERE updated_at <> created_at`,
      ];

      await db.batch(statements.map((sql) => ({ sql, params: [] })));
      const after = await count(db, 'SELECT COUNT(*) AS total FROM memory_events');
      return { inserted: Math.max(0, after - before), before };
    },
  };

  return repo;
}

function linkRelatedEvents(
  events: MemoryEvent[],
  projectByNote: Map<string, string>,
): MemoryEvent[] {
  const byKey = new Map<string, string[]>();
  for (const event of events) {
    const keys = eventKeys(event, projectByNote);
    for (const key of keys) {
      const list = byKey.get(key) ?? [];
      list.push(event.id);
      byKey.set(key, list);
    }
  }
  return events.map((event) => {
    const related = new Set<string>();
    for (const key of eventKeys(event, projectByNote)) {
      for (const id of byKey.get(key) ?? []) {
        if (id !== event.id) related.add(id);
      }
    }
    return { ...event, relatedEventIds: [...related].slice(0, 12) };
  });
}

function eventKeys(event: MemoryEvent, projectByNote: Map<string, string>): string[] {
  const keys = new Set<string>();
  if (event.entityType !== 'sequence') keys.add(`${event.entityType}:${event.entityId}`);
  if (event.projectId) keys.add(`project:${event.projectId}`);
  if (event.entityType === 'note') {
    const projectId = projectByNote.get(event.entityId);
    if (projectId) keys.add(`project:${projectId}`);
  }
  // Both endpoints of a stored relation belong to the same table as the event
  // entity: note↔note, concept↔concept, element↔element. Using `note:` for
  // every id hid concept and element relations from Eagle Vision.
  const sourceId = event.metadata.sourceId;
  const targetId = event.metadata.targetId;
  if (typeof sourceId === 'string') keys.add(`${event.entityType}:${sourceId}`);
  if (typeof targetId === 'string') keys.add(`${event.entityType}:${targetId}`);
  return [...keys];
}

async function count(db: DbClient, sql: string): Promise<number> {
  const rows = await db.all<{ total: number | null }>(sql);
  return Number(rows[0]?.total ?? 0);
}

export type MemorySequencesRepo = ReturnType<typeof memorySequencesRepo>;
