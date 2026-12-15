import type { DbClient } from '../db/driver';
import type {
  Concept,
  LinkSuggestion,
  UniverseData,
  UniverseEdge,
  UniverseNode,
  UniverseRegion,
} from '@/types';
import { nowIso, uuid } from '@/lib/utils';
import { REGIONS, regionFor, shortLabel } from '@/features/universe/regions';

/**
 * The Knowledge Universe reads the same relations the Knowledge Graph uses
 * (note links, project notes, resource notes, vault snippets) plus two new
 * things: user concepts and pending AI link proposals.
 *
 * Rules that keep the map honest:
 * - No edge is drawn without a row in SQLite.
 * - Wiki links are derived from note text; manual and approved links are
 *   stored with `note_links.kind`.
 * - An AI suggestion is a proposal row. It becomes a link only when the user
 *   accepts it (`acceptSuggestion`).
 */

interface NoteRow {
  id: string;
  title: string;
  excerpt: string | null;
  folder_name: string | null;
}

interface EdgeRow {
  source_id: string;
  target_id: string;
  kind: string;
}

const EXCERPT = 900;

function pushEdge(
  edges: UniverseEdge[],
  source: string,
  target: string,
  kind: UniverseEdge['kind'],
  extra: Partial<UniverseEdge> = {},
) {
  if (!source || !target || source === target) return;
  edges.push({ id: `${kind}:${source}:${target}`, source, target, kind, ...extra });
}

export function universeRepo(db: DbClient) {
  const repo = {
    async load(): Promise<UniverseData> {
      const [
        notes,
        noteTags,
        projects,
        resources,
        snippets,
        concepts,
        noteLinks,
        projectNotes,
        resourceNotes,
        noteSnippets,
        conceptNotes,
        conceptLinks,
        suggestions,
        infraAssets,
        infraRelations,
      ] = await Promise.all([
        db.all<NoteRow>(
          `SELECT n.id, n.title, substr(n.content, 1, ${EXCERPT}) AS excerpt, f.name AS folder_name
             FROM notes n LEFT JOIN folders f ON f.id = n.folder_id
            WHERE n.status = 'active'`,
        ),
        db.all<{ note_id: string; name: string }>(
          `SELECT nt.note_id, t.name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id`,
        ),
        db.all<{ id: string; name: string; description: string; technologies: string }>(
          'SELECT id, name, description, technologies FROM projects',
        ),
        db.all<{ id: string; title: string; description: string; category: string }>(
          'SELECT id, title, description, category FROM resources',
        ),
        db.all<{ id: string; name: string; description: string; category: string; language: string }>(
          'SELECT id, name, description, category, language FROM snippets',
        ),
        db.all<{ id: string; name: string; description: string; region: string }>(
          'SELECT id, name, description, region FROM concepts ORDER BY name COLLATE NOCASE',
        ),
        db.all<EdgeRow>('SELECT source_id, target_id, kind FROM note_links'),
        db.all<EdgeRow>('SELECT project_id AS source_id, note_id AS target_id, \'project\' AS kind FROM project_notes'),
        db.all<EdgeRow>('SELECT resource_id AS source_id, note_id AS target_id, \'resource\' AS kind FROM resource_notes'),
        db.all<EdgeRow>('SELECT note_id AS source_id, snippet_id AS target_id, \'snippet\' AS kind FROM note_snippets'),
        db.all<EdgeRow>('SELECT concept_id AS source_id, note_id AS target_id, \'concept\' AS kind FROM concept_notes'),
        db.all<EdgeRow>('SELECT source_id, target_id, \'concept\' AS kind FROM concept_links'),
        db.all<{
          id: string;
          source_id: string;
          target_id: string;
          score: number;
          reason: string;
        }>(
          `SELECT id, source_id, target_id, score, reason FROM link_suggestions
            WHERE status = 'pending' ORDER BY score DESC LIMIT 400`,
        ),
        db.all<{ id: string; name: string; kind: string; os: string; description: string; domain: string; tags: string }>(
          `SELECT id, name, kind, os, description, domain, tags FROM infra_assets WHERE merged_into IS NULL`,
        ),
        db.all<EdgeRow>(
          "SELECT source_id, target_id, 'infra' AS kind FROM infra_relations WHERE status = 'confirmed'",
        ),
      ]);

      const tagsByNote = new Map<string, string[]>();
      for (const row of noteTags) {
        const list = tagsByNote.get(row.note_id) ?? [];
        list.push(row.name);
        tagsByNote.set(row.note_id, list);
      }

      const nodes: UniverseNode[] = [];
      const add = (node: Omit<UniverseNode, 'degree'>) => {
        nodes.push({ ...node, degree: 0 });
      };

      for (const note of notes) {
        const tags = tagsByNote.get(note.id) ?? [];
        add({
          id: note.id,
          label: shortLabel(note.title),
          kind: 'note',
          region: regionFor({ kind: 'note', title: note.title, tags, folder: note.folder_name }),
          excerpt: (note.excerpt ?? '').trim().slice(0, 240),
          tags,
        });
      }

      for (const project of projects) {
        add({
          id: project.id,
          label: shortLabel(project.name),
          kind: 'project',
          region: regionFor({
            kind: 'project',
            title: project.name,
            technologies: safeList(project.technologies),
          }),
          excerpt: project.description.slice(0, 240),
          tags: safeList(project.technologies),
        });
      }

      for (const resource of resources) {
        add({
          id: resource.id,
          label: shortLabel(resource.title),
          kind: 'resource',
          region: regionFor({
            kind: 'resource',
            title: resource.title,
            category: resource.category,
          }),
          excerpt: resource.description.slice(0, 240),
          tags: [],
        });
      }

      for (const snippet of snippets) {
        add({
          id: snippet.id,
          label: shortLabel(snippet.name),
          kind: 'snippet',
          region: regionFor({ kind: 'snippet', title: snippet.name, category: snippet.category }),
          excerpt: snippet.description.slice(0, 240),
          tags: [snippet.category, snippet.language].filter(Boolean),
        });
      }

      for (const concept of concepts) {
        add({
          id: concept.id,
          // Concept names are short by design and the panel uses them for the
          // edit form, so they are not clipped.
          label: concept.name,
          kind: 'concept',
          region: regionFor({ kind: 'concept', title: concept.name, region: concept.region }),
          excerpt: concept.description.slice(0, 1000),
          tags: [],
        });
      }

      for (const asset of infraAssets) {
        add({
          id: asset.id,
          label: shortLabel(asset.name),
          kind: 'asset',
          region: infraRegion(asset.kind, asset.tags),
          excerpt: [asset.os, asset.domain, asset.description].filter(Boolean).join(' · ').slice(0, 240),
          tags: safeList(asset.tags),
        });
      }

      const edges: UniverseEdge[] = [];
      for (const link of noteLinks) {
        const kind = link.kind === 'manual' ? 'manual' : link.kind === 'ai-approved' ? 'ai' : 'link';
        pushEdge(edges, link.source_id, link.target_id, kind);
      }
      for (const row of projectNotes) pushEdge(edges, row.source_id, row.target_id, 'project');
      for (const row of resourceNotes) pushEdge(edges, row.source_id, row.target_id, 'resource');
      for (const row of noteSnippets) pushEdge(edges, row.source_id, row.target_id, 'snippet');
      for (const row of conceptNotes) pushEdge(edges, row.source_id, row.target_id, 'concept');
      for (const row of conceptLinks) pushEdge(edges, row.source_id, row.target_id, 'concept');
      for (const row of infraRelations) pushEdge(edges, row.source_id, row.target_id, 'infra');

      const byId = new Map(nodes.map((node) => [node.id, node]));
      const kept = edges.filter((edge) => byId.has(edge.source) && byId.has(edge.target));
      for (const edge of kept) {
        byId.get(edge.source)!.degree += 1;
        byId.get(edge.target)!.degree += 1;
      }

      // Pending proposals are drawn as an extra layer; they are not relations.
      for (const suggestion of suggestions) {
        if (!byId.has(suggestion.source_id) || !byId.has(suggestion.target_id)) continue;
        pushEdge(kept, suggestion.source_id, suggestion.target_id, 'suggestion', {
          score: suggestion.score,
          reason: suggestion.reason,
          suggestionId: suggestion.id,
        });
      }

      const counts = new Map<string, number>();
      for (const node of nodes) counts.set(node.region, (counts.get(node.region) ?? 0) + 1);

      const regions: UniverseRegion[] = REGIONS.map((region) => ({
        id: region.id,
        name: region.name,
        color: region.color,
        description: region.description,
        count: counts.get(region.id) ?? 0,
      })).sort((a, b) => {
        if (a.id === 'general') return 1;
        if (b.id === 'general') return -1;
        return b.count - a.count;
      });

      return {
        regions,
        nodes,
        edges: kept,
        totals: {
          nodes: nodes.length,
          edges: kept.filter((edge) => edge.kind !== 'suggestion').length,
          suggestions: kept.filter((edge) => edge.kind === 'suggestion').length,
          concepts: concepts.length,
        },
      };
    },

    /* -------------------------------------------------------------- concepts */

    async concepts(): Promise<Concept[]> {
      return db.all<Concept>('SELECT * FROM concepts ORDER BY name COLLATE NOCASE');
    },

    async createConcept(input: { name: string; description?: string; region?: string }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('Un concepto necesita un nombre.');
      if (name.length > 80) throw new Error('Los nombres de concepto están limitados a 80 caracteres.');
      const duplicate = await db.all<{ id: string }>('SELECT id FROM concepts WHERE name = ?', [name]);
      if (duplicate.length) throw new Error('Ya existe un concepto con ese nombre.');
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO concepts(id, name, description, region, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, name, (input.description ?? '').slice(0, 2000), input.region ?? 'general', timestamp, timestamp],
      );
      return id;
    },

    async updateConcept(
      id: string,
      patch: { name?: string; description?: string; region?: string },
    ): Promise<void> {
      const rows = await db.all<Concept>('SELECT * FROM concepts WHERE id = ?', [id]);
      const current = rows[0];
      if (!current) throw new Error('Concepto no encontrado.');
      const name = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!name) throw new Error('Un concepto necesita un nombre.');
      if (patch.name !== undefined) {
        const duplicate = await db.all<{ id: string }>(
          'SELECT id FROM concepts WHERE name = ? AND id <> ?',
          [name, id],
        );
        if (duplicate.length) throw new Error('Ya existe un concepto con ese nombre.');
      }
      await db.run(
        'UPDATE concepts SET name = ?, description = ?, region = ?, updated_at = ? WHERE id = ?',
        [
          name,
          patch.description !== undefined ? patch.description.slice(0, 2000) : current.description,
          patch.region ?? current.region,
          nowIso(),
          id,
        ],
      );
    },

    async removeConcept(id: string): Promise<void> {
      await db.run('DELETE FROM concepts WHERE id = ?', [id]);
    },

    async linkConceptNote(conceptId: string, noteId: string): Promise<void> {
      await db.run(
        'INSERT OR IGNORE INTO concept_notes(concept_id, note_id, created_at) VALUES (?, ?, ?)',
        [conceptId, noteId, nowIso()],
      );
    },

    async unlinkConceptNote(conceptId: string, noteId: string): Promise<void> {
      await db.run('DELETE FROM concept_notes WHERE concept_id = ? AND note_id = ?', [conceptId, noteId]);
    },

    async linkConcepts(sourceId: string, targetId: string): Promise<void> {
      if (sourceId === targetId) throw new Error('Un concepto no puede enlazarse a sí mismo.');
      await db.run(
        'INSERT OR IGNORE INTO concept_links(source_id, target_id, created_at) VALUES (?, ?, ?)',
        [sourceId, targetId, nowIso()],
      );
    },

    async unlinkConcepts(sourceId: string, targetId: string): Promise<void> {
      await db.run('DELETE FROM concept_links WHERE source_id = ? AND target_id = ?', [sourceId, targetId]);
    },

    /* ---------------------------------------------------------- manual links */

    async linkNotes(sourceId: string, targetId: string, kind: 'manual' | 'ai-approved' = 'manual'): Promise<void> {
      if (!sourceId || !targetId) throw new Error('Elige dos notas.');
      if (sourceId === targetId) throw new Error('Una nota no puede enlazarse a sí misma.');
      const found = await db.all<{ id: string }>(
        'SELECT id FROM notes WHERE id IN (?, ?)',
        [sourceId, targetId],
      );
      if (found.length < 2) throw new Error('Una de las notas no existe.');
      const existing = await db.all<{ kind: string }>(
        'SELECT kind FROM note_links WHERE source_id = ? AND target_id = ?',
        [sourceId, targetId],
      );
      if (existing.length) {
        // A wiki link already exists in the text: keep it as the source of
        // truth instead of rewriting its origin.
        if (existing[0]!.kind !== kind) return;
        return;
      }
      await db.run(
        'INSERT INTO note_links(source_id, target_id, created_at, kind) VALUES (?, ?, ?, ?)',
        [sourceId, targetId, nowIso(), kind],
      );
    },

    async removeNoteLink(sourceId: string, targetId: string): Promise<void> {
      const rows = await db.all<{ kind: string }>(
        'SELECT kind FROM note_links WHERE source_id = ? AND target_id = ?',
        [sourceId, targetId],
      );
      if (!rows.length) return;
      if (rows[0]!.kind === 'wiki') {
        throw new Error('Esta conexión viene de un [[enlace wiki]] de la nota. Edita la nota para quitarla.');
      }
      await db.run('DELETE FROM note_links WHERE source_id = ? AND target_id = ?', [sourceId, targetId]);
    },

    /* ------------------------------------------------------ AI suggestions */

    async suggestions(): Promise<LinkSuggestion[]> {
      return db.all<LinkSuggestion>(
        `SELECT s.id, s.source_id, s.target_id, a.title AS source_title, b.title AS target_title,
                s.score, s.reason, s.created_at
           FROM link_suggestions s
           JOIN notes a ON a.id = s.source_id
           JOIN notes b ON b.id = s.target_id
          WHERE s.status = 'pending'
          ORDER BY s.score DESC`,
      );
    },

    /**
     * Proposes related-note links from the embeddings already stored for the
     * AI index. It writes only `link_suggestions` rows: no note link is created
     * until the user accepts a proposal.
     */
    async suggest(limit = 20): Promise<{ created: number; scanned: number; message?: string }> {
      const chunks = await db.all<{
        note_id: string;
        embedding: string | null;
        model: string | null;
        title: string;
      }>(
        `SELECT c.note_id, c.embedding, c.model, n.title
           FROM note_chunks c JOIN notes n ON n.id = c.note_id
          WHERE c.embedding IS NOT NULL AND n.status = 'active'`,
      );

      const byNote = new Map<string, { title: string; model: string; vectors: number[][] }>();
      for (const chunk of chunks) {
        if (!chunk.embedding) continue;
        let vector: number[];
        try {
          vector = JSON.parse(chunk.embedding) as number[];
        } catch {
          continue;
        }
        if (!Array.isArray(vector) || !vector.length) continue;
        const entry = byNote.get(chunk.note_id) ?? {
          title: chunk.title,
          model: chunk.model ?? 'unknown',
          vectors: [],
        };
        if (entry.vectors.length < 6) entry.vectors.push(vector);
        byNote.set(chunk.note_id, entry);
      }

      if (byNote.size < 2) {
        return {
          created: 0,
          scanned: byNote.size,
          message: 'Index the library in Settings → AI first, or add more notes.',
        };
      }

      const centroid = (vectors: number[][]): number[] => {
        const dim = vectors[0]?.length ?? 0;
        const sum = new Array<number>(dim).fill(0);
        for (const vector of vectors) {
          for (let i = 0; i < dim; i += 1) sum[i] = (sum[i] ?? 0) + (vector[i] ?? 0);
        }
        let norm = 0;
        for (const value of sum) norm += value * value;
        norm = Math.sqrt(norm) || 1;
        return sum.map((value) => value / norm);
      };

      const ids = [...byNote.keys()];
      const vectors = new Map(ids.map((id) => [id, centroid(byNote.get(id)!.vectors)]));
      const notesTags = await db.all<{ note_id: string; name: string }>(
        'SELECT nt.note_id, t.name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id',
      );
      const tagsByNote = new Map<string, string[]>();
      for (const row of notesTags) {
        const list = tagsByNote.get(row.note_id) ?? [];
        list.push(row.name);
        tagsByNote.set(row.note_id, list);
      }

      const existing = new Set<string>();
      for (const row of await db.all<{ source_id: string; target_id: string }>(
        'SELECT source_id, target_id FROM note_links',
      )) {
        existing.add(`${row.source_id}:${row.target_id}`);
        existing.add(`${row.target_id}:${row.source_id}`);
      }
      const decided = new Set<string>();
      for (const row of await db.all<{ source_id: string; target_id: string }>(
        "SELECT source_id, target_id FROM link_suggestions WHERE status <> 'pending'",
      )) {
        decided.add(`${row.source_id}:${row.target_id}`);
        decided.add(`${row.target_id}:${row.source_id}`);
      }

      const lexical = [...byNote.values()].every((entry) => entry.model === 'lexical-local');
      const threshold = lexical ? 0.34 : 0.72;

      const candidates: { a: string; b: string; score: number; reason: string }[] = [];
      for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
          const a = ids[i]!;
          const b = ids[j]!;
          if (existing.has(`${a}:${b}`) || decided.has(`${a}:${b}`)) continue;
          const va = vectors.get(a)!;
          const vb = vectors.get(b)!;
          if (va.length !== vb.length) continue;
          let dot = 0;
          for (let k = 0; k < va.length; k += 1) dot += (va[k] ?? 0) * (vb[k] ?? 0);
          if (dot < threshold) continue;
          const shared = (tagsByNote.get(a) ?? []).filter((tag) => (tagsByNote.get(b) ?? []).includes(tag));
          const reason = shared.length
            ? `Shares ${shared.slice(0, 3).map((tag) => `#${tag}`).join(', ')} and similar text`
            : 'Similar text in both notes';
          candidates.push({ a, b, score: Number(dot.toFixed(3)), reason });
        }
      }

      candidates.sort((x, y) => y.score - x.score);
      const chosen = candidates.slice(0, Math.min(Math.max(limit, 1), 50));

      await db.run("DELETE FROM link_suggestions WHERE status = 'pending'");
      if (!chosen.length) {
        return { created: 0, scanned: ids.length, message: 'No hay notas relacionadas nuevas por encima del umbral de similitud.' };
      }

      const timestamp = nowIso();
      await db.batch(
        chosen.map((candidate) => ({
          sql: `INSERT INTO link_suggestions(id, source_id, target_id, score, reason, status, created_at)
                VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
          params: [uuid(), candidate.a, candidate.b, candidate.score, candidate.reason, timestamp],
        })),
      );
      return { created: chosen.length, scanned: ids.length };
    },

    async acceptSuggestion(id: string): Promise<void> {
      const rows = await db.all<{ source_id: string; target_id: string; status: string }>(
        'SELECT source_id, target_id, status FROM link_suggestions WHERE id = ?',
        [id],
      );
      const row = rows[0];
      if (!row) throw new Error('Propuesta no encontrada.');
      if (row.status !== 'pending') return;
      await db.batch([
        {
          sql: `INSERT OR IGNORE INTO note_links(source_id, target_id, created_at, kind)
                VALUES (?, ?, ?, 'ai-approved')`,
          params: [row.source_id, row.target_id, nowIso()],
        },
        {
          sql: "UPDATE link_suggestions SET status = 'accepted', decided_at = ? WHERE id = ?",
          params: [nowIso(), id],
        },
      ]);
    },

    async dismissSuggestion(id: string): Promise<void> {
      await db.run(
        "UPDATE link_suggestions SET status = 'dismissed', decided_at = ? WHERE id = ? AND status = 'pending'",
        [nowIso(), id],
      );
    },
  };

  return repo;
}

/** Region of an infrastructure ficha, from its kind. Never random. */
function infraRegion(kind: string, tags: string): string {
  switch (kind) {
    case 'database':
      return 'databases';
    case 'network':
    case 'domain':
      return 'networking';
    case 'tool':
    case 'agent':
      return 'cybersecurity';
    case 'vm':
      return 'virtualization';
    case 'operating_system':
      return 'systems';
    case 'service':
    case 'application':
      return 'systems';
    default: {
      const list = safeList(tags);
      if (list.some((tag) => tag.includes('windows'))) return 'windows';
      if (list.some((tag) => tag.includes('linux') || tag.includes('ubuntu') || tag.includes('debian'))) return 'linux';
      return 'systems';
    }
  }
}

function safeList(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export type UniverseRepo = ReturnType<typeof universeRepo>;
