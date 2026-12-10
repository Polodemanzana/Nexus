import type { DbClient } from '../db/driver';
import type {
  AnimusCategory,
  AnimusCategoryId,
  AnimusGoals,
  AnimusMilestone,
  AnimusSnapshot,
} from '@/types';
import { nowIso } from '@/lib/utils';
import { settingsRepo } from './settings';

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
 *   computed  = round(Σ progressᵢ × weightᵢ × 100)
 *   percent   = max(computed, stored high-water mark)
 *
 * - Every weight is fixed and published (`ANIMUS_WEIGHTS`, sum = 1).
 * - `valueᵢ` counts real rows. An empty note adds nothing: the knowledge
 *   measure needs a title, 20 words and 120 characters of body.
 * - `targetᵢ` is configurable (Settings → Compañero → Objetivos de Animus).
 *   The interface suggests a bigger target when a category is already full,
 *   so the goal can grow with the library without ever inventing progress.
 * - The stored high-water mark keeps the percentage from falling when a note
 *   is archived or deleted, and inactivity never lowers it.
 */

export const ANIMUS_GOALS_KEY = 'animus.goals';

/** Minimum content for a note to count as knowledge. */
export const SUBSTANTIVE_WORDS = 20;
export const SUBSTANTIVE_CHARS = 120;

/** A mastered note is reviewed (edited after creation) and connected. */
export const MASTERY_WORDS = 60;
export const MASTERY_CHARS = 400;

export const ANIMUS_WEIGHTS: Record<AnimusCategoryId, number> = {
  knowledge: 0.25,
  exploration: 0.2,
  connections: 0.2,
  projects: 0.2,
  mastery: 0.15,
};

export const ANIMUS_CATEGORY_ORDER: AnimusCategoryId[] = [
  'knowledge',
  'exploration',
  'connections',
  'projects',
  'mastery',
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
    description: 'Tecnologías y conceptos que has descubierto.',
    actions: [
      'Etiqueta las notas con la tecnología que tratan.',
      'Crea conceptos en el Universo para las ideas transversales.',
      'Añade entradas a la bóveda con su lenguaje y categoría.',
    ],
  },
  connections: {
    label: 'Conexiones',
    description: 'Relaciones entre notas y conceptos.',
    actions: [
      'Enlaza notas con [[enlaces wiki]] dentro del texto.',
      'Une notas desde el Universo del conocimiento.',
      'Revisa las propuestas del asistente y acepta las que tengan sentido.',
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
};

export const DEFAULT_ANIMUS_GOALS: AnimusGoals = {
  knowledge: 25,
  exploration: 15,
  connections: 25,
  projects: 5,
  mastery: 12,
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

interface Metrics {
  knowledge: number;
  exploration: number;
  connections: number;
  projects: number;
  mastery: number;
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
    ]);

    return {
      knowledge,
      exploration: tags + concepts,
      connections: notePairs + conceptNotes + conceptPairs,
      projects,
      mastery: mastered,
      totals: {
        notes,
        substantiveNotes: knowledge,
        tags,
        concepts,
        links: notePairs + conceptNotes + conceptPairs,
        documentedProjects: projects,
        masteredNotes: mastered,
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

  const repo = {
    goals,

    async setGoals(patch: Partial<Record<AnimusCategoryId, unknown>>): Promise<AnimusGoals> {
      const next = sanitizeGoals({ ...(await goals()), ...patch });
      await settings.set(ANIMUS_GOALS_KEY, next);
      return next;
    },

    /**
     * Computes the snapshot and records progress. Only the high-water mark and
     * new milestone rows are written; a read never lowers anything.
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
      const stateRows = await db.all<{ high_water: number; updated_at: string }>(
        'SELECT high_water, updated_at FROM animus_state WHERE id = 1',
      );
      const previous = stateRows[0] ?? null;
      const highWater = Math.max(previous?.high_water ?? 0, computed);

      if (!previous) {
        await db.run('INSERT INTO animus_state(id, high_water, updated_at) VALUES (1, ?, ?)', [
          highWater,
          timestamp,
        ]);
      } else if (highWater > previous.high_water) {
        await db.run('UPDATE animus_state SET high_water = ?, updated_at = ? WHERE id = 1', [
          highWater,
          timestamp,
        ]);
      }

      const updatedAt = highWater > (previous?.high_water ?? 0) ? timestamp : (previous?.updated_at ?? timestamp);

      const stored = await milestoneRows();
      const missing = ANIMUS_MILESTONES.filter(
        (milestone) => milestone.percent <= highWater && !stored.has(milestone.key),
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
        percent: highWater,
        computed,
        updatedAt,
        checkedAt: timestamp,
        categories,
        goals: currentGoals,
        milestones,
        lastMilestone: unlocked.length ? (unlocked[unlocked.length - 1] ?? null) : null,
        nextMilestone: locked[0] ?? null,
        totals: values.totals,
      };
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
