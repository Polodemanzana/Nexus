import type { DbClient } from '../db/driver';
import type {
  MemoryExplorationResult,
  MemoryExplorationStep,
  MemoryFragment,
  MemoryFragmentCategory,
  MemoryFragmentStatus,
  MemoryFragmentStats,
} from '@/types';
import { nowIso, uuid } from '@/lib/utils';
import { settingsRepo } from './settings';

/**
 * MEMORY FRAGMENTS
 *
 * A local discovery engine. It never modifies the original notes: it only
 * writes rows in `memory_fragments` with references and a reason. Everything
 * is deterministic and runs on SQLite.
 */

export const MEMORY_CONFIG_KEY = 'memory.config';
export const MEMORY_LAST_EXPLORE_KEY = 'memory.lastExplore';

export const MEMORY_CATEGORIES: readonly MemoryFragmentCategory[] = [
  'echo',
  'discovery',
  'connection',
  'incomplete',
  'project',
  'milestone',
];

export const MEMORY_CATEGORY_LABELS: Record<MemoryFragmentCategory, string> = {
  echo: 'Eco de memoria',
  discovery: 'Descubrimiento',
  connection: 'Conexión',
  incomplete: 'Memoria incompleta',
  project: 'Memoria de proyecto',
  milestone: 'Hito',
};

const ECHO_DAYS = 30;
const QUICK_REFERENCE_WORDS = 40;

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function rowToFragment(row: {
  id: string;
  category: string;
  title: string;
  description: string;
  reason: string;
  note_ids: string;
  project_ids: string;
  tags: string;
  status: string;
  discovered_at: string;
  updated_at: string;
}): MemoryFragment {
  return {
    id: row.id,
    category: row.category as MemoryFragmentCategory,
    title: row.title,
    description: row.description,
    reason: row.reason,
    noteIds: parseJsonArray(row.note_ids),
    projectIds: parseJsonArray(row.project_ids),
    tags: parseJsonArray(row.tags),
    status: row.status as MemoryFragmentStatus,
    discoveredAt: row.discovered_at,
    updatedAt: row.updated_at,
  };
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function daysBetween(a: string, b: string): number {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.floor((tb - ta) / 86400000);
}

export function memoryFragmentsRepo(db: DbClient) {
  const settings = settingsRepo(db);

  async function list(status?: MemoryFragmentStatus): Promise<MemoryFragment[]> {
    const params: (string | number)[] = [];
    let sql = `SELECT id, category, title, description, reason, note_ids, project_ids, tags, status, discovered_at, updated_at
               FROM memory_fragments`;
    if (status) {
      sql += ' WHERE status = ?';
      params.push(status);
    }
    sql += ' ORDER BY discovered_at DESC, id ASC';
    const rows = await db.all<{
      id: string;
      category: string;
      title: string;
      description: string;
      reason: string;
      note_ids: string;
      project_ids: string;
      tags: string;
      status: string;
      discovered_at: string;
      updated_at: string;
    }>(sql, params);
    return rows.map(rowToFragment);
  }

  async function get(id: string): Promise<MemoryFragment | null> {
    const rows = await db.all<{
      id: string;
      category: string;
      title: string;
      description: string;
      reason: string;
      note_ids: string;
      project_ids: string;
      tags: string;
      status: string;
      discovered_at: string;
      updated_at: string;
    }>('SELECT id, category, title, description, reason, note_ids, project_ids, tags, status, discovered_at, updated_at FROM memory_fragments WHERE id = ?', [id]);
    return rows[0] ? rowToFragment(rows[0]) : null;
  }

  async function setStatus(id: string, status: MemoryFragmentStatus): Promise<void> {
    await db.run('UPDATE memory_fragments SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), id]);
  }

  async function stats(): Promise<MemoryFragmentStats> {
    const all = await list();
    const byCategory = Object.fromEntries(MEMORY_CATEGORIES.map((c) => [c, 0])) as Record<MemoryFragmentCategory, number>;
    let newCount = 0;
    let reviewed = 0;
    let saved = 0;
    let dismissed = 0;
    for (const f of all) {
      byCategory[f.category] += 1;
      if (f.status === 'new') newCount += 1;
      else if (f.status === 'reviewed') reviewed += 1;
      else if (f.status === 'saved') saved += 1;
      else if (f.status === 'dismissed') dismissed += 1;
    }
    return { total: all.length, newCount, reviewed, saved, dismissed, byCategory };
  }

  async function upsert(fragment: Omit<MemoryFragment, 'discoveredAt' | 'updatedAt'> & { discoveredAt?: string }): Promise<void> {
    const now = nowIso();
    const discoveredAt = fragment.discoveredAt ?? now;
    const existing = await db.all<{ status: string }>('SELECT status FROM memory_fragments WHERE id = ?', [fragment.id]);
    if (existing.length === 0) {
      await db.run(
        `INSERT INTO memory_fragments(id, category, title, description, reason, note_ids, project_ids, tags, status, discovered_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          fragment.id,
          fragment.category,
          fragment.title,
          fragment.description,
          fragment.reason,
          JSON.stringify(fragment.noteIds),
          JSON.stringify(fragment.projectIds),
          JSON.stringify(fragment.tags),
          fragment.status,
          discoveredAt,
          now,
        ],
      );
      return;
    }
    const currentStatus = existing[0]!.status as MemoryFragmentStatus;
    if (currentStatus === 'dismissed') return; // never resurrect a dismissed suggestion
    await db.run(
      `UPDATE memory_fragments
          SET category = ?, title = ?, description = ?, reason = ?, note_ids = ?, project_ids = ?, tags = ?, updated_at = ?
        WHERE id = ?`,
      [
        fragment.category,
        fragment.title,
        fragment.description,
        fragment.reason,
        JSON.stringify(fragment.noteIds),
        JSON.stringify(fragment.projectIds),
        JSON.stringify(fragment.tags),
        now,
        fragment.id,
      ],
    );
  }

  interface NoteRow {
    id: string;
    title: string;
    content: string;
    word_count: number;
    folder_id: string | null;
    created_at: string;
    updated_at: string;
    tag_string: string;
  }

  interface ProjectRow {
    id: string;
    name: string;
    description: string;
    status: string;
    technologies: string;
    objectives: string;
    documentation: string;
    created_at: string;
    updated_at: string;
  }

  async function explore(): Promise<MemoryExplorationResult> {
    const now = nowIso();
    const steps: MemoryExplorationStep[] = [];
    const fragments: (Omit<MemoryFragment, 'discoveredAt' | 'updatedAt'> & { discoveredAt?: string })[] = [];

    // 1. Memory Echoes: notes not touched in ECHO_DAYS days.
    const cutoff = new Date(Date.now() - ECHO_DAYS * 86400000).toISOString();
    const echoRows = await db.all<NoteRow>(
      `SELECT id, title, content, word_count, folder_id, created_at, updated_at, tag_string
         FROM notes WHERE status = 'active' AND updated_at < ? ORDER BY updated_at ASC LIMIT 12`,
      [cutoff],
    );
    for (const note of echoRows) {
      const tagList = note.tag_string ? note.tag_string.split(',').map((t) => t.trim()).filter(Boolean) : [];
      fragments.push({
        id: `frag-echo-${note.id}`,
        category: 'echo',
        title: `Recuerdo: ${note.title}`,
        description: `Nota creada el ${note.created_at.slice(0, 10)} que lleva tiempo sin revisarse.`,
        reason: `No se ha actualizado desde hace ${daysBetween(note.updated_at, now)} días.`,
        noteIds: [note.id],
        projectIds: [],
        tags: tagList,
        status: 'new',
      });
    }
    steps.push({ label: 'Ecos de memoria', count: echoRows.length });

    // 2. Discoveries: tags that appear in several notes but have no dedicated note.
    const tagRows = await db.all<{ name: string; total: number }>(
      `SELECT t.name AS name, COUNT(nt.note_id) AS total
         FROM tags t JOIN note_tags nt ON nt.tag_id = t.id
         JOIN notes n ON n.id = nt.note_id
        WHERE n.status = 'active'
        GROUP BY t.name
        HAVING COUNT(nt.note_id) >= 2
        ORDER BY total DESC LIMIT 20`,
    );
    let discoveryCount = 0;
    for (const tag of tagRows) {
      const hasNote = await db.all<{ c: number }>(
        `SELECT COUNT(*) AS c FROM notes WHERE status = 'active' AND lower(title) LIKE ?`,
        [`%${tag.name.toLowerCase()}%`],
      );
      if ((hasNote[0]?.c ?? 0) > 0) continue;
      fragments.push({
        id: `frag-discovery-${slug(tag.name)}`,
        category: 'discovery',
        title: `Descubrimiento: ${tag.name}`,
        description: `El concepto «${tag.name}» aparece en ${tag.total} notas, pero no tiene una nota propia que lo documente.`,
        reason: 'Tema recurrente sin documentación dedicada.',
        noteIds: [],
        projectIds: [],
        tags: [tag.name],
        status: 'new',
      });
      discoveryCount += 1;
      if (discoveryCount >= 8) break;
    }
    steps.push({ label: 'Descubrimientos', count: discoveryCount });

    // 3. Connections: pairs of notes sharing >=2 tags without an existing link.
    const noteRows = await db.all<NoteRow>(
      `SELECT id, title, content, word_count, folder_id, created_at, updated_at, tag_string FROM notes WHERE status = 'active' LIMIT 400`,
    );
    const noteTags = new Map<string, Set<string>>();
    for (const note of noteRows) {
      const tags = new Set(
        note.tag_string ? note.tag_string.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) : [],
      );
      noteTags.set(note.id, tags);
    }
    const existingLinks = await db.all<{ source_id: string; target_id: string }>(
      'SELECT source_id, target_id FROM note_links',
    );
    const linkSet = new Set(existingLinks.map((l) => `${l.source_id}|${l.target_id}`));
    let connectionCount = 0;
    const seenPairs = new Set<string>();
    outer: for (let i = 0; i < noteRows.length; i += 1) {
      for (let j = i + 1; j < noteRows.length; j += 1) {
        const a = noteRows[i]!;
        const b = noteRows[j]!;
        const ta = noteTags.get(a.id)!;
        const tb = noteTags.get(b.id)!;
        const shared = [...ta].filter((t) => tb.has(t));
        if (shared.length < 2) continue;
        const key = [a.id, b.id].sort().join('|');
        if (seenPairs.has(key)) continue;
        if (linkSet.has(`${a.id}|${b.id}`) || linkSet.has(`${b.id}|${a.id}`)) continue;
        seenPairs.add(key);
        fragments.push({
          id: `frag-connection-${a.id}-${b.id}`.slice(0, 80),
          category: 'connection',
          title: `Conexión: ${a.title} ↔ ${b.title}`,
          description: `Comparten las etiquetas: ${shared.join(', ')}.`,
          reason: 'Relación potencial no registrada entre dos notas.',
          noteIds: [a.id, b.id],
          projectIds: [],
          tags: shared,
          status: 'new',
        });
        connectionCount += 1;
        if (connectionCount >= 8) break outer;
      }
    }
    steps.push({ label: 'Conexiones', count: connectionCount });

    // 4. Incomplete memories: notes with very little content (not quick refs).
    let incompleteCount = 0;
    for (const note of noteRows) {
      if (note.word_count >= QUICK_REFERENCE_WORDS) continue;
      const tagList = note.tag_string ? note.tag_string.split(',').map((t) => t.trim().toLowerCase()) : [];
      if (tagList.some((t) => t.includes('ref') || t.includes('quick') || t.includes('comando') || t.includes('cheat'))) continue;
      if (!note.title.trim() || note.title === 'Nota sin título') continue;
      fragments.push({
        id: `frag-incomplete-${note.id}`,
        category: 'incomplete',
        title: `Memoria incompleta: ${note.title}`,
        description: 'La nota tiene poco contenido y podría ampliarse.',
        reason: `Solo ${note.word_count} palabras.`,
        noteIds: [note.id],
        projectIds: [],
        tags: tagList,
        status: 'new',
      });
      incompleteCount += 1;
      if (incompleteCount >= 8) break;
    }
    steps.push({ label: 'Memorias incompletas', count: incompleteCount });

    // 5. Project memories.
    const projectRows = await db.all<ProjectRow>(
      `SELECT id, name, description, status, technologies, objectives, documentation, created_at, updated_at FROM projects ORDER BY updated_at DESC LIMIT 20`,
    );
    let projectCount = 0;
    for (const project of projectRows) {
      const noteLinks = await db.all<{ note_id: string }>('SELECT note_id FROM project_notes WHERE project_id = ?', [project.id]);
      const noteIds = noteLinks.map((r) => r.note_id);
      fragments.push({
        id: `frag-project-${project.id}`,
        category: 'project',
        title: `Proyecto: ${project.name}`,
        description: project.description || 'Sin descripción.',
        reason: `Estado: ${project.status}. ${noteIds.length} notas vinculadas.`,
        noteIds,
        projectIds: [project.id],
        tags: (() => {
          try {
            return JSON.parse(project.technologies) as string[];
          } catch {
            return [];
          }
        })(),
        status: 'new',
      });
      projectCount += 1;
      if (projectCount >= 8) break;
    }
    steps.push({ label: 'Memorias de proyecto', count: projectCount });

    // 6. Milestones.
    const firstNote = await db.all<{ id: string; title: string; created_at: string }>(
      `SELECT id, title, created_at FROM notes ORDER BY created_at ASC LIMIT 1`,
    );
    const firstLink = await db.all<{ source_id: string; target_id: string; created_at: string }>(
      `SELECT source_id, target_id, created_at FROM note_links ORDER BY created_at ASC LIMIT 1`,
    );
    const completedProjects = await db.all<{ id: string; name: string }>(
      `SELECT id, name FROM projects WHERE status = 'completed' LIMIT 5`,
    );
    let milestoneCount = 0;
    if (firstNote[0]) {
      fragments.push({
        id: 'frag-milestone-first-note',
        category: 'milestone',
        title: 'Primer conocimiento documentado',
        description: `La primera nota fue «${firstNote[0].title}».`,
        reason: `Creada el ${firstNote[0].created_at.slice(0, 10)}.`,
        noteIds: [firstNote[0].id],
        projectIds: [],
        tags: [],
        status: 'new',
      });
      milestoneCount += 1;
    }
    if (firstLink[0]) {
      fragments.push({
        id: 'frag-milestone-first-link',
        category: 'milestone',
        title: 'Primera conexión entre notas',
        description: 'Se registró la primera relación entre dos notas.',
        reason: `Creada el ${firstLink[0].created_at.slice(0, 10)}.`,
        noteIds: [firstLink[0].source_id, firstLink[0].target_id],
        projectIds: [],
        tags: [],
        status: 'new',
      });
      milestoneCount += 1;
    }
    for (const project of completedProjects) {
      fragments.push({
        id: `frag-milestone-project-${project.id}`,
        category: 'milestone',
        title: `Proyecto completado: ${project.name}`,
        description: 'Un proyecto marcado como completado.',
        reason: 'Hito de evolución de la biblioteca.',
        noteIds: [],
        projectIds: [project.id],
        tags: [],
        status: 'new',
      });
      milestoneCount += 1;
    }
    steps.push({ label: 'Hitos', count: milestoneCount });

    // Upsert all fragments.
    let newCount = 0;
    for (const fragment of fragments) {
      const before = await db.all<{ id: string }>('SELECT id FROM memory_fragments WHERE id = ?', [fragment.id]);
      const existed = before.length > 0;
      await upsert(fragment);
      if (!existed) newCount += 1;
    }

    await settings.set(MEMORY_LAST_EXPLORE_KEY, now);

    return {
      discovered: fragments.length,
      newCount,
      steps,
      exploredAt: now,
    };
  }

  async function clearDismissed(): Promise<void> {
    await db.run("DELETE FROM memory_fragments WHERE status = 'dismissed'");
  }

  async function create(input: {
    category: MemoryFragmentCategory;
    title: string;
    description: string;
    reason: string;
    noteIds: string[];
    projectIds: string[];
    tags: string[];
    status?: MemoryFragmentStatus;
  }): Promise<string> {
    const id = `frag-eagle-${uuid()}`;
    const now = nowIso();
    await db.run(
      `INSERT INTO memory_fragments(id, category, title, description, reason, note_ids, project_ids, tags, status, discovered_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.category,
        input.title,
        input.description,
        input.reason,
        JSON.stringify(input.noteIds),
        JSON.stringify(input.projectIds),
        JSON.stringify(input.tags),
        input.status ?? 'new',
        now,
        now,
      ],
    );
    return id;
  }

  return {
    list,
    get,
    setStatus,
    stats,
    explore,
    clearDismissed,
    create,
  };
}

export type MemoryFragmentsRepo = ReturnType<typeof memoryFragmentsRepo>;

