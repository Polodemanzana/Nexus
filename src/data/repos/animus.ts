import type { DbClient } from '../db/driver';
import type {
  AnimusCategory,
  AnimusCategoryId,
  AnimusGoals,
  AnimusMilestone,
  AnimusSnapshot,
  AnimusSyncPhase,
  AnimusSyncResult,
  AnimusSyncRun,
} from '@/types';
import { nowIso, uuid } from '@/lib/utils';
import { settingsRepo } from './settings';
import { memorySequencesRepo } from './memorySequences';

/**
 * ANIMUS SYNCHRONISATION
 *
 * A single percentage that says how organised and consolidated the library is.
 * It is computed from SQLite on every read; nothing here is a constant dressed
 * as a statistic.
 *
 * Formula (see docs/ANIMUS.md):
 *
 *   progressᵢ = min(1, valueᵢ / targetᵢ)
 *   percent   = round(Σ progressᵢ × weightᵢ × 100)
 *
 * - Every weight is fixed and published (`ANIMUS_WEIGHTS`, sum = 1).
 * - `valueᵢ` counts real rows. An empty note adds nothing: the knowledge
 *   measure needs a title, 20 words and 120 characters of body.
 * - `targetᵢ` is configurable (Settings → Compañero → Objetivos de Animus).
 *   The interface suggests a bigger target when a category is already full,
 *   so the goal can grow with the library without ever inventing progress.
 * - The percentage is live. Delete a note or a project and it falls. Unlocked
 *   milestones remain as history, but they never raise the current value.
 * - `runSync()` stores a separate audit row with the real phases, counts and
 *   issues. A repeated sync with no changes stores the same percentage.
 */

export const ANIMUS_GOALS_KEY = 'animus.goals';

/** Minimum content for a note to count as knowledge. */
export const SUBSTANTIVE_WORDS = 20;
export const SUBSTANTIVE_CHARS = 120;

/** A mastered note is reviewed (edited after creation) and connected. */
export const MASTERY_WORDS = 60;
export const MASTERY_CHARS = 400;

export const ANIMUS_WEIGHTS: Record<AnimusCategoryId, number> = {
  knowledge: 0.3,
  exploration: 0.15,
  connections: 0.15,
  projects: 0.15,
  mastery: 0.1,
  sequences: 0.15,
};

export const ANIMUS_CATEGORY_ORDER: AnimusCategoryId[] = [
  'knowledge',
  'exploration',
  'connections',
  'projects',
  'mastery',
  'sequences',
];

interface CategoryMeta {
  label: string;
  description: string;
  actions: string[];
}

export const ANIMUS_CATEGORY_META: Record<AnimusCategoryId, CategoryMeta> = {
  knowledge: {
    label: 'Conocimiento',
    description: 'Notas y documentación con contenido real.',
    actions: [
      'Escribe notas con al menos 20 palabras y un título propio.',
      'Documenta procedimientos completos, no solo apuntes de una línea.',
      'Une cada nota a una carpeta o etiqueta para que se pueda encontrar.',
    ],
  },
  exploration: {
    label: 'Exploración',
    description: 'Tecnologías, conceptos y fichas de infraestructura que has descubierto.',
    actions: [
      'Etiqueta las notas con la tecnología que tratan.',
      'Crea conceptos en el Universo para las ideas transversales.',
      'Añade entradas a la bóveda con su lenguaje y categoría.',
      'Importa un inventario y acepta las fichas que sean reales.',
    ],
  },
  connections: {
    label: 'Conexiones',
    description: 'Relaciones entre notas, conceptos y recursos de infraestructura.',
    actions: [
      'Enlaza notas con [[enlaces wiki]] dentro del texto.',
      'Une notas desde el Universo del conocimiento.',
      'Revisa las propuestas del asistente y acepta las que tengan sentido.',
      'Confirma o rechaza las relaciones que propone una importación.',
    ],
  },
  projects: {
    label: 'Proyectos',
    description: 'Proyectos documentados y terminados.',
    actions: [
      'Documenta el proyecto con objetivos y decisiones, no solo el nombre.',
      'Vincúlale notas en su ficha.',
      'Márcalo como completado cuando el trabajo termine.',
    ],
  },
  mastery: {
    label: 'Maestría',
    description: 'Conocimiento revisado, consolidado y relacionado.',
    actions: [
      'Vuelve a una nota larga y complétala con lo aprendido.',
      'Conéctala con las notas y los conceptos que la explican.',
      'Elimina lo obsoleto para que la nota siga siendo fiable.',
    ],
  },
  sequences: {
    label: 'Secuencias',
    description: 'Secuencias creadas e hitos registrados en Memory Sequences.',
    actions: [
      'Crea secuencias para los proyectos y aprendizajes que quieras reconstruir.',
      'Registra hitos cuando ocurran, no después.',
      'Sincroniza para importar los timestamps que ya existen en la biblioteca.',
    ],
  },
};

export const DEFAULT_ANIMUS_GOALS: AnimusGoals = {
  knowledge: 25,
  exploration: 15,
  connections: 25,
  projects: 5,
  mastery: 12,
  sequences: 20,
};

export interface AnimusMilestoneDefinition {
  key: string;
  percent: number;
  label: string;
  description: string;
}

export const ANIMUS_MILESTONES: readonly AnimusMilestoneDefinition[] = [
  { key: 'first-contact', percent: 10, label: 'Primer contacto', description: 'La biblioteca empieza a sincronizarse.' },
  { key: 'explorer', percent: 25, label: 'Explorador', description: 'Ya hay un mapa de lo que sabes.' },
  { key: 'stable-sync', percent: 50, label: 'Sincronización estable', description: 'La mitad de la memoria está consolidada.' },
  { key: 'consolidated-memory', percent: 75, label: 'Memoria consolidada', description: 'El conocimiento está conectado y documentado.' },
  { key: 'advanced-sync', percent: 90, label: 'Sincronización avanzada', description: 'Queda poco por ordenar.' },
  { key: 'full-sync', percent: 100, label: 'Sincronización completa', description: 'Todo objetivo de Animus está cubierto.' },
];

const GOAL_MAX = 500;

/**
 * Bump when the meaning of a category changes. Runs store this value in their
 * metrics: comparing counters across two definitions would report elements as
 * "removed" that never existed.
 */
const METRICS_VERSION = 3;

interface Metrics {
  knowledge: number;
  exploration: number;
  connections: number;
  projects: number;
  mastery: number;
  sequences: number;
  totals: AnimusSnapshot['totals'];
}

function clampGoal(value: unknown, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(GOAL_MAX, Math.max(1, Math.round(number)));
}

export function sanitizeGoals(input: Partial<Record<string, unknown>> | null | undefined): AnimusGoals {
  const goals = { ...DEFAULT_ANIMUS_GOALS };
  if (!input) return goals;
  for (const id of ANIMUS_CATEGORY_ORDER) {
    if (input[id] !== undefined) goals[id] = clampGoal(input[id], DEFAULT_ANIMUS_GOALS[id]);
  }
  return goals;
}

/** Target the interface offers once a category is full or nearly full. */
export function suggestedGoal(value: number, current: number): number {
  if (value <= 0) return current;
  return Math.max(current, Math.ceil(value * 1.25));
}

async function count(db: DbClient, sql: string, params: (string | number)[] = []): Promise<number> {
  const rows = await db.all<{ total: number | null }>(sql, params);
  return Number(rows[0]?.total ?? 0);
}

interface SyncRow {
  id: string;
  started_at: string;
  finished_at: string;
  previous_percent: number;
  current_percent: number;
  notes_analyzed: number;
  projects_analyzed: number;
  new_elements: number;
  modified_elements: number;
  removed_elements: number;
  issues: string;
  phases: string;
  metrics: string;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    const parsed = JSON.parse(value) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function toSyncRun(row: SyncRow): AnimusSyncRun {
  return {
    id: row.id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    previousPercent: Number(row.previous_percent ?? 0),
    currentPercent: Number(row.current_percent ?? 0),
    notesAnalyzed: Number(row.notes_analyzed ?? 0),
    projectsAnalyzed: Number(row.projects_analyzed ?? 0),
    newElements: Number(row.new_elements ?? 0),
    modifiedElements: Number(row.modified_elements ?? 0),
    removedElements: Number(row.removed_elements ?? 0),
    issues: parseJson<string[]>(row.issues, []),
    phases: parseJson<AnimusSyncPhase[]>(row.phases, []),
    metrics: parseJson<Record<string, number>>(row.metrics, {}),
  };
}

export function animusRepo(db: DbClient) {
  const settings = settingsRepo(db);

  const metrics = async (): Promise<Metrics> => {
    const substantiveFilter = `status = 'active'
        AND trim(title) <> ''
        AND title <> 'Nota sin título'
        AND word_count >= ${SUBSTANTIVE_WORDS}
        AND length(trim(content)) >= ${SUBSTANTIVE_CHARS}`;

    const [
      knowledge,
      tags,
      concepts,
      notePairs,
      conceptNotes,
      conceptPairs,
      projects,
      mastered,
      notes,
      memoryFragments,
      memoryEvents,
      sequences,
      milestones,
      infraAssets,
      infraRelations,
    ] = await Promise.all([
      count(db, `SELECT COUNT(*) AS total FROM notes WHERE ${substantiveFilter}`),
      count(
        db,
        `SELECT COUNT(DISTINCT t.name) AS total FROM tags t
          WHERE EXISTS (SELECT 1 FROM note_tags nt JOIN notes n ON n.id = nt.note_id
                          WHERE nt.tag_id = t.id AND n.status = 'active')
             OR EXISTS (SELECT 1 FROM snippet_tags st WHERE st.tag_id = t.id)
             OR EXISTS (SELECT 1 FROM resource_tags rt WHERE rt.tag_id = t.id)`,
      ),
      count(db, 'SELECT COUNT(*) AS total FROM concepts'),
      count(
        db,
        `SELECT COUNT(*) AS total FROM (
           SELECT DISTINCT MIN(source_id, target_id) AS a, MAX(source_id, target_id) AS b FROM note_links
         )`,
      ),
      count(db, 'SELECT COUNT(*) AS total FROM concept_notes'),
      count(
        db,
        `SELECT COUNT(*) AS total FROM (
           SELECT DISTINCT MIN(source_id, target_id) AS a, MAX(source_id, target_id) AS b FROM concept_links
         )`,
      ),
      count(
        db,
        `SELECT COUNT(*) AS total FROM projects p
          WHERE p.status = 'completed'
            AND (
              length(trim(p.documentation)) >= 200
              OR EXISTS (
                SELECT 1 FROM project_notes pn JOIN notes n ON n.id = pn.note_id
                 WHERE pn.project_id = p.id AND n.word_count >= 50
              )
            )`,
      ),
      count(
        db,
        `SELECT COUNT(*) AS total FROM notes n
          WHERE n.status = 'active'
            AND trim(n.title) <> ''
            AND n.title <> 'Nota sin título'
            AND n.word_count >= ${MASTERY_WORDS}
            AND length(trim(n.content)) >= ${MASTERY_CHARS}
            AND (strftime('%s', n.updated_at) - strftime('%s', n.created_at)) >= 1
            AND (
              EXISTS (SELECT 1 FROM note_links l WHERE l.source_id = n.id OR l.target_id = n.id)
              OR EXISTS (SELECT 1 FROM concept_notes cn WHERE cn.note_id = n.id)
              OR EXISTS (SELECT 1 FROM project_notes pn WHERE pn.note_id = n.id)
              OR EXISTS (SELECT 1 FROM note_snippets ns WHERE ns.note_id = n.id)
            )`,
      ),
      count(db, "SELECT COUNT(*) AS total FROM notes WHERE status = 'active'"),
      count(db, "SELECT COUNT(*) AS total FROM memory_fragments WHERE status = 'reviewed'"),
      count(
        db,
        `SELECT COUNT(*) AS total FROM memory_events e
          WHERE (e.entity_type = 'note' AND e.entity_id IN (SELECT id FROM notes WHERE ${substantiveFilter}))
             OR (e.entity_type = 'project' AND e.entity_id IN (
                  SELECT id FROM projects
                   WHERE length(trim(description || objectives || documentation)) > 0))
             OR (e.entity_type = 'concept' AND e.entity_id IN (SELECT id FROM concepts))
             OR (e.entity_type = 'fragment' AND e.entity_id IN (
                  SELECT id FROM memory_fragments WHERE status = 'reviewed'))
             OR e.kind = 'milestone'`,
      ),
      count(db, "SELECT COUNT(*) AS total FROM memory_sequences WHERE status <> 'archived'"),
      count(
        db,
        `SELECT COUNT(*) AS total FROM memory_milestones m
           JOIN memory_sequences s ON s.id = m.sequence_id
          WHERE s.status <> 'archived'`,
      ),
      // Infrastructure fichas count as discovered technology. Merged fichas do
      // not count: they are history, not inventory. A deleted ficha falls out.
      count(db, 'SELECT COUNT(*) AS total FROM infra_assets WHERE merged_into IS NULL'),
      // Only confirmed relations are connections. A proposal is not a fact yet.
      count(
        db,
        `SELECT COUNT(*) AS total FROM infra_relations r
           JOIN infra_assets s ON s.id = r.source_id
           JOIN infra_assets t ON t.id = r.target_id
          WHERE r.status = 'confirmed' AND s.merged_into IS NULL AND t.merged_into IS NULL`,
      ),
    ]);

    return {
      knowledge,
      exploration: tags + concepts + infraAssets,
      connections: notePairs + conceptNotes + conceptPairs + infraRelations,
      projects,
      mastery: mastered,
      // Sequence work, not the rows a sync generated by itself. `backfill()`
      // writes hundreds of `memory_events` from stored timestamps on the first
      // analysis; counting them filled this category without any sequence.
      // Here: non-archived sequences plus milestones recorded in them. Both are
      // rows the user created, and both fall when the sequence is removed.
      sequences: sequences + milestones,
      totals: {
        notes,
        substantiveNotes: knowledge,
        tags,
        concepts,
        links: notePairs + conceptNotes + conceptPairs,
        documentedProjects: projects,
        masteredNotes: mastered,
        memoryFragments,
        memoryEvents,
        sequences,
        infraAssets,
        infraRelations,
      },
    };
  };

  const goals = async (): Promise<AnimusGoals> =>
    sanitizeGoals(await settings.get<Partial<AnimusGoals>>(ANIMUS_GOALS_KEY, {}));

  const milestoneRows = async () => {
    const rows = await db.all<{ key: string; percent: number; unlocked_at: string; notified_at: string | null }>(
      'SELECT key, percent, unlocked_at, notified_at FROM animus_milestones',
    );
    return new Map(rows.map((row) => [row.key, row]));
  };

  const latestSync = async (): Promise<AnimusSyncRun | null> => {
    const rows = await db.all<SyncRow>(
      `SELECT id, started_at, finished_at, previous_percent, current_percent, notes_analyzed, projects_analyzed,
              new_elements, modified_elements, removed_elements, issues, phases, metrics
         FROM animus_sync_runs ORDER BY finished_at DESC, id DESC LIMIT 1`,
    );
    return rows[0] ? toSyncRun(rows[0]) : null;
  };

  const repo = {
    goals,

    async setGoals(patch: Partial<Record<AnimusCategoryId, unknown>>): Promise<AnimusGoals> {
      const next = sanitizeGoals({ ...(await goals()), ...patch });
      await settings.set(ANIMUS_GOALS_KEY, next);
      return next;
    },

    /**
     * Computes the live percentage and unlocks milestones. The percentage is
     * never raised above the current rows: delete a note and it falls. The
     * milestones stay as a historical record of what was once reached.
     */
    async snapshot(): Promise<AnimusSnapshot> {
      const [currentGoals, values] = await Promise.all([goals(), metrics()]);

      const categories: AnimusCategory[] = ANIMUS_CATEGORY_ORDER.map((id) => {
        const target = currentGoals[id];
        const value = values[id];
        const progress = Math.min(1, value / target);
        const meta = ANIMUS_CATEGORY_META[id];
        return {
          id,
          label: meta.label,
          description: meta.description,
          weight: ANIMUS_WEIGHTS[id],
          value,
          target,
          suggestedTarget: suggestedGoal(value, target),
          progress,
          contribution: Math.round(progress * ANIMUS_WEIGHTS[id] * 100 * 10) / 10,
          actions: meta.actions,
        };
      });

      const computed = Math.max(
        0,
        Math.min(
          100,
          Math.round(categories.reduce((sum, category) => sum + category.progress * category.weight, 0) * 100),
        ),
      );

      const timestamp = nowIso();
      const [stateRows, lastSync] = await Promise.all([
        db.all<{ updated_at: string }>('SELECT updated_at FROM animus_state WHERE id = 1'),
        latestSync(),
      ]);
      const updatedAt = lastSync?.finishedAt ?? stateRows[0]?.updated_at ?? timestamp;

      const stored = await milestoneRows();
      const missing = ANIMUS_MILESTONES.filter(
        (milestone) => milestone.percent <= computed && !stored.has(milestone.key),
      );
      if (missing.length) {
        await db.batch(
          missing.map((milestone) => ({
            sql: 'INSERT OR IGNORE INTO animus_milestones(key, percent, unlocked_at) VALUES (?, ?, ?)',
            params: [milestone.key, milestone.percent, timestamp],
          })),
        );
        for (const milestone of missing) {
          stored.set(milestone.key, {
            key: milestone.key,
            percent: milestone.percent,
            unlocked_at: timestamp,
            notified_at: null,
          });
        }
      }

      const milestones: AnimusMilestone[] = ANIMUS_MILESTONES.map((definition) => {
        const row = stored.get(definition.key);
        return {
          ...definition,
          unlockedAt: row?.unlocked_at ?? null,
          notified: Boolean(row?.notified_at),
        };
      });

      const unlocked = milestones.filter((milestone) => milestone.unlockedAt);
      const locked = milestones.filter((milestone) => !milestone.unlockedAt);

      return {
        percent: computed,
        computed,
        updatedAt,
        checkedAt: timestamp,
        categories,
        goals: currentGoals,
        milestones,
        lastMilestone: unlocked.length ? (unlocked[unlocked.length - 1] ?? null) : null,
        nextMilestone: locked[0] ?? null,
        totals: values.totals,
        lastSync,
      };
    },

    /** Real analysis: imports stored timestamps, scans the library, saves a run. */
    async runSync(): Promise<AnimusSyncResult> {
      const startedAt = nowIso();
      const before = await repo.snapshot();
      const previous = await latestSync();

      const sequencesRepo = memorySequencesRepo(db);
      const backfill = await sequencesRepo.backfill();

      const [
        notesAnalyzed,
        projectsAnalyzed,
        fragments,
        sequenceCount,
        eventCount,
        unorganized,
        concepts,
        infraAssets,
        infraRelations,
        pendingInfraProposals,
      ] = await Promise.all([
        count(db, 'SELECT COUNT(*) AS total FROM notes'),
        count(db, 'SELECT COUNT(*) AS total FROM projects'),
        count(db, 'SELECT COUNT(*) AS total FROM memory_fragments'),
        count(db, 'SELECT COUNT(*) AS total FROM memory_sequences'),
        count(db, 'SELECT COUNT(*) AS total FROM memory_events'),
        count(
          db,
          `SELECT COUNT(*) AS total FROM notes n WHERE n.status = 'active'
             AND n.folder_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM note_tags nt WHERE nt.note_id = n.id)`,
        ),
        count(db, 'SELECT COUNT(*) AS total FROM concepts'),
        count(db, 'SELECT COUNT(*) AS total FROM infra_assets WHERE merged_into IS NULL'),
        count(db, "SELECT COUNT(*) AS total FROM infra_relations WHERE status = 'confirmed'"),
        count(db, "SELECT COUNT(*) AS total FROM infra_import_items WHERE status = 'pending'"),
      ]);

      const phases: AnimusSyncPhase[] = [
        { key: 'notes', label: 'Notas y documentación', count: notesAnalyzed },
        { key: 'projects', label: 'Proyectos', count: projectsAnalyzed },
        { key: 'concepts', label: 'Conceptos', count: concepts },
        { key: 'fragments', label: 'Memory Fragments', count: fragments },
        { key: 'assets', label: 'Fichas de infraestructura', count: infraAssets },
        { key: 'infra-relations', label: 'Relaciones de infraestructura', count: infraRelations },
        { key: 'sequences', label: 'Secuencias', count: sequenceCount },
        { key: 'events', label: 'Acontecimientos totales', count: eventCount },
        { key: 'backfill', label: 'Fechas importadas', count: backfill.inserted },
        { key: 'unclassified', label: 'Sin clasificar', count: unorganized },
      ];

      const after = await repo.snapshot();
      const currentMetrics: Record<string, number> = {
        __version: METRICS_VERSION,
        // Two runs can finish in the same millisecond. A row cursor is exact
        // where a timestamp would tie, so "modified since the last run" never
        // misses an event and never counts one twice.
        eventRowId: await count(db, 'SELECT IFNULL(MAX(rowid), 0) AS total FROM memory_events'),
        ...Object.fromEntries(after.categories.map((category) => [category.id, category.value])),
      };
      const comparable = Boolean(previous) && previous!.metrics.__version === METRICS_VERSION;
      let newElements = 0;
      let removedElements = 0;
      if (previous && comparable) {
        for (const category of after.categories) {
          const old = previous.metrics[category.id] ?? 0;
          if (category.value > old) newElements += category.value - old;
          if (category.value < old) removedElements += old - category.value;
        }
      } else if (!previous) {
        newElements = after.categories.reduce((sum, category) => sum + category.value, 0);
      }

      const previousCursor = previous?.metrics.eventRowId;
      const modifiedElements = previous
        ? previousCursor !== undefined && Number.isFinite(previousCursor)
          ? await count(
              db,
              `SELECT COUNT(*) AS total FROM memory_events
                WHERE source = 'live' AND rowid > ?
                  AND kind IN ('note_updated', 'note_status', 'project_updated', 'project_status',
                               'element_updated', 'fragment_status', 'goal_completed',
                               'asset_updated', 'relation_status', 'merge_undone')`,
              [previousCursor],
            )
          : await count(
              db,
              `SELECT COUNT(*) AS total FROM memory_events
                WHERE source = 'live' AND occurred_at > ?
                  AND kind IN ('note_updated', 'note_status', 'project_updated', 'project_status',
                               'element_updated', 'fragment_status', 'goal_completed',
                               'asset_updated', 'relation_status', 'merge_undone')`,
              [previous.finishedAt],
            )
        : 0;

      const issues: string[] = [];
      if (previous && !comparable) {
        issues.push('La definición de una categoría cambió: este análisis no compara contadores con el anterior.');
      }
      const emptyNotes = await count(
        db,
        "SELECT COUNT(*) AS total FROM notes WHERE length(trim(content)) = 0 AND status = 'active'",
      );
      if (emptyNotes) issues.push(`${emptyNotes} nota${emptyNotes === 1 ? '' : 's'} sin contenido.`);
      if (unorganized) issues.push(`${unorganized} nota${unorganized === 1 ? '' : 's'} sin carpeta ni etiqueta.`);
      const projectsWithoutNotes = await count(
        db,
        'SELECT COUNT(*) AS total FROM projects p WHERE NOT EXISTS (SELECT 1 FROM project_notes pn WHERE pn.project_id = p.id)',
      );
      if (projectsWithoutNotes) {
        issues.push(`${projectsWithoutNotes} proyecto${projectsWithoutNotes === 1 ? '' : 's'} sin notas vinculadas.`);
      }
      const newFragments = await count(db, "SELECT COUNT(*) AS total FROM memory_fragments WHERE status = 'new'");
      if (newFragments) issues.push(`${newFragments} fragmento${newFragments === 1 ? '' : 's'} sin revisar.`);
      const conceptsWithoutNotes = await count(
        db,
        'SELECT COUNT(*) AS total FROM concepts c WHERE NOT EXISTS (SELECT 1 FROM concept_notes cn WHERE cn.concept_id = c.id)',
      );
      if (pendingInfraProposals) {
        issues.push(
          `${pendingInfraProposals} propuesta${pendingInfraProposals === 1 ? '' : 's'} de importación sin revisar.`,
        );
      }
      if (conceptsWithoutNotes) {
        issues.push(`${conceptsWithoutNotes} concepto${conceptsWithoutNotes === 1 ? '' : 's'} sin notas.`);
      }

      const finishedAt = nowIso();
      const id = `sync-${uuid()}`;
      const run: AnimusSyncRun = {
        id,
        startedAt,
        finishedAt,
        // The live percentage measured at the start of this run. The last
        // stored run can be older than the library: after deleting notes it
        // still says 64 %, and the dialog would show a drop that never happened.
        previousPercent: before.percent,
        currentPercent: after.percent,
        notesAnalyzed,
        projectsAnalyzed,
        newElements,
        modifiedElements,
        removedElements,
        issues,
        phases,
        metrics: currentMetrics,
      };
      await db.run(
        `INSERT INTO animus_sync_runs(id, started_at, finished_at, previous_percent, current_percent, notes_analyzed, projects_analyzed,
            new_elements, modified_elements, removed_elements, issues, phases, metrics)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          run.id,
          run.startedAt,
          run.finishedAt,
          run.previousPercent,
          run.currentPercent,
          run.notesAnalyzed,
          run.projectsAnalyzed,
          run.newElements,
          run.modifiedElements,
          run.removedElements,
          JSON.stringify(run.issues),
          JSON.stringify(run.phases),
          JSON.stringify(run.metrics),
        ],
      );

      return { run, snapshot: await repo.snapshot() };
    },

    async history(limit = 30): Promise<AnimusSyncRun[]> {
      const rows = await db.all<SyncRow>(
        `SELECT id, started_at, finished_at, previous_percent, current_percent, notes_analyzed, projects_analyzed,
                new_elements, modified_elements, removed_elements, issues, phases, metrics
           FROM animus_sync_runs ORDER BY finished_at DESC, id DESC LIMIT ?`,
        [Math.min(Math.max(limit, 1), 200)],
      );
      return rows.map(toSyncRun);
    },

    /** Marks milestones as announced, so the companion never repeats them. */
    async acknowledgeMilestones(keys: string[]): Promise<void> {
      const clean = keys.filter((key) => ANIMUS_MILESTONES.some((milestone) => milestone.key === key));
      if (!clean.length) return;
      const timestamp = nowIso();
      await db.batch(
        clean.map((key) => ({
          sql: 'UPDATE animus_milestones SET notified_at = ? WHERE key = ? AND notified_at IS NULL',
          params: [timestamp, key],
        })),
      );
    },

    /** Exposed for diagnostics and tests: the raw numbers, with no state. */
    async metrics(): Promise<Metrics> {
      return metrics();
    },
  };

  return repo;
}

export type AnimusRepo = ReturnType<typeof animusRepo>;
