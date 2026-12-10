import type { DbClient } from '../db/driver';
import type {
  AiRole,
  CompanionConfig,
  CompanionMessage,
  CompanionMessageKind,
  CompanionSource,
} from '@/types';
import { nowIso, uuid } from '@/lib/utils';
import { settingsRepo } from './settings';

/**
 * NEXUS COMPANION
 *
 * The companion is one persistent identity: a name, a personality and a
 * transcript. Configuration lives in the `settings` table (JSON, local only);
 * the transcript lives in `companion_messages` so an answer keeps its citations
 * after a restart. Nothing here talks to the network.
 */

export const COMPANION_CONFIG_KEY = 'companion.config';
export const COMPANION_NAME_MAX = 24;
export const COMPANION_INSTRUCTIONS_MAX = 600;
export const COMPANION_HISTORY_LIMIT = 200;

export const DEFAULT_COMPANION_CONFIG: CompanionConfig = {
  name: 'Ordis',
  personality: 'cercano',
  customInstructions: '',
  interventions: 'equilibrada',
  frequency: 'normal',
  avatar: 'orbe',
  animations: true,
  spontaneous: true,
  greeting: true,
};

export const COMPANION_PERSONALITIES = [
  'profesional',
  'cercano',
  'sarcastico',
  'minimalista',
  'personalizado',
] as const;

export const COMPANION_PERSONALITY_LABELS: Record<CompanionConfig['personality'], string> = {
  profesional: 'Profesional',
  cercano: 'Cercano',
  sarcastico: 'Sarcástico',
  minimalista: 'Minimalista',
  personalizado: 'Personalizado',
};

export const COMPANION_PERSONALITY_HINTS: Record<CompanionConfig['personality'], string> = {
  profesional: 'Directo y técnico. Sin rodeos.',
  cercano: 'Amigable y conversacional.',
  sarcastico: 'Humor inteligente y comentarios ocasionales.',
  minimalista: 'Intervenciones breves, casi telegráficas.',
  personalizado: 'Tu propia descripción del comportamiento.',
};

export const COMPANION_AVATARS = ['orbe', 'fragmento', 'brujula', 'pluma'] as const;

export const COMPANION_INTERVENTION_LABELS: Record<CompanionConfig['interventions'], string> = {
  minima: 'Mínima',
  equilibrada: 'Equilibrada',
  activa: 'Activa',
};

export const COMPANION_FREQUENCY_LABELS: Record<CompanionConfig['frequency'], string> = {
  silenciosa: 'Silenciosa',
  baja: 'Baja',
  normal: 'Normal',
};

/** The frequency level as a minimum gap, in minutes, between nudges. */
export const COMPANION_FREQUENCY_MINUTES: Record<CompanionConfig['frequency'], number> = {
  silenciosa: 0,
  baja: 720,
  normal: 120,
};

export function companionName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new Error('El compañero necesita un nombre.');
  if (name.length > COMPANION_NAME_MAX) {
    throw new Error(`El nombre no puede pasar de ${COMPANION_NAME_MAX} caracteres.`);
  }
  return name;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function sanitizeCompanionConfig(
  current: CompanionConfig,
  patch: Partial<CompanionConfig>,
): CompanionConfig {
  const next: CompanionConfig = { ...current };

  if (patch.name !== undefined) next.name = companionName(patch.name);
  if (patch.personality !== undefined) {
    next.personality = pick(patch.personality, COMPANION_PERSONALITIES, current.personality);
  }
  if (patch.customInstructions !== undefined) {
    next.customInstructions =
      typeof patch.customInstructions === 'string'
        ? patch.customInstructions.slice(0, COMPANION_INSTRUCTIONS_MAX)
        : current.customInstructions;
  }
  if (patch.interventions !== undefined) {
    next.interventions = pick(patch.interventions, ['minima', 'equilibrada', 'activa'] as const, current.interventions);
  }
  if (patch.frequency !== undefined) {
    next.frequency = pick(patch.frequency, ['silenciosa', 'baja', 'normal'] as const, current.frequency);
  }
  if (patch.avatar !== undefined) next.avatar = pick(patch.avatar, COMPANION_AVATARS, current.avatar);
  if (patch.animations !== undefined) next.animations = Boolean(patch.animations);
  if (patch.spontaneous !== undefined) next.spontaneous = Boolean(patch.spontaneous);
  if (patch.greeting !== undefined) next.greeting = Boolean(patch.greeting);

  return next;
}

function parseSources(raw: string): CompanionSource[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const sources: CompanionSource[] = [];
    parsed.forEach((item, position) => {
      const entry = item as Partial<CompanionSource>;
      if (!entry || typeof entry.title !== 'string' || typeof entry.entity_id !== 'string') return;
      sources.push({
        entity_type: 'note',
        entity_id: entry.entity_id,
        title: entry.title,
        excerpt: typeof entry.excerpt === 'string' ? entry.excerpt : '',
        score: Number(entry.score ?? 0),
        index: Number(entry.index ?? position + 1),
      });
    });
    return sources;
  } catch {
    return [];
  }
}

interface MessageRow {
  id: string;
  role: AiRole;
  content: string;
  kind: string;
  provider: string | null;
  model: string | null;
  sources: string;
  created_at: string;
}

export function companionRepo(db: DbClient) {
  const settings = settingsRepo(db);

  return {
    async config(): Promise<CompanionConfig> {
      const stored = await settings.get<Partial<CompanionConfig>>(COMPANION_CONFIG_KEY, {});
      return sanitizeCompanionConfig(DEFAULT_COMPANION_CONFIG, stored ?? {});
    },

    async saveConfig(patch: Partial<CompanionConfig>): Promise<CompanionConfig> {
      const current = await settings.get<Partial<CompanionConfig>>(COMPANION_CONFIG_KEY, {});
      const base = sanitizeCompanionConfig(DEFAULT_COMPANION_CONFIG, current ?? {});
      const next = sanitizeCompanionConfig(base, patch);
      await settings.set(COMPANION_CONFIG_KEY, next);
      return next;
    },

    async messages(limit = 60): Promise<CompanionMessage[]> {
      const safeLimit = Math.min(Math.max(Math.round(limit), 1), COMPANION_HISTORY_LIMIT);
      const rows = await db.all<MessageRow>(
        `SELECT id, role, content, kind, provider, model, sources, created_at
           FROM companion_messages ORDER BY created_at DESC LIMIT ?`,
        [safeLimit],
      );
      return rows
        .slice()
        .reverse()
        .map((row) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          kind: row.kind,
          provider: row.provider,
          model: row.model,
          sources: parseSources(row.sources),
          created_at: row.created_at,
        }));
    },

    async addMessage(input: {
      role: AiRole;
      content: string;
      kind?: CompanionMessageKind;
      provider?: string | null;
      model?: string | null;
      sources?: Omit<CompanionSource, 'index'>[];
    }): Promise<string> {
      const id = uuid();
      const timestamp = nowIso();
      const sources = (input.sources ?? []).map((source, index) => ({ ...source, index: index + 1 }));
      await db.run(
        `INSERT INTO companion_messages(id, role, content, kind, provider, model, sources, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.role,
          input.content,
          input.kind ?? 'chat',
          input.provider ?? null,
          input.model ?? null,
          JSON.stringify(sources),
          timestamp,
        ],
      );
      // The transcript is a log, not knowledge: keep the newest rows only.
      await db.run(
        `DELETE FROM companion_messages WHERE id NOT IN (
           SELECT id FROM companion_messages ORDER BY created_at DESC LIMIT ?
         )`,
        [COMPANION_HISTORY_LIMIT],
      );
      return id;
    },

    async clear(): Promise<void> {
      await db.run("DELETE FROM companion_messages WHERE kind <> 'milestone'");
    },

    /** Milestone announcements are permanent, so they are never repeated. */
    async clearAll(): Promise<void> {
      await db.run('DELETE FROM companion_messages');
    },
  };
}

export type CompanionRepo = ReturnType<typeof companionRepo>;
