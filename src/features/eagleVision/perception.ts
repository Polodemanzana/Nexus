import type {
  AnimusSnapshot,
  EagleItem,
  EagleVisionMode,
  MemoryFragment,
  UniverseData,
} from '@/types';

export interface EagleVisionInput {
  universe: UniverseData | null;
  notes: { id: string; title: string; content: string; word_count: number }[];
  projects: {
    id: string;
    name: string;
    description: string;
    status: string;
    technologies: string[];
    objectives: string;
    documentation: string;
  }[];
  memoryFragments: MemoryFragment[];
  animus: AnimusSnapshot | null;
  noteLinks?: { source_id: string; target_id: string }[];
}

const MODE_LABEL: Record<EagleVisionMode, string> = {
  connections: 'CONNECTIONS',
  discoveries: 'DISCOVERIES',
  anomalies: 'ANOMALIES',
  memories: 'MEMORIES',
  objectives: 'OBJECTIVES',
};

export function modeLabel(mode: EagleVisionMode): string {
  return MODE_LABEL[mode];
}

export const EAGLE_MODES: EagleVisionMode[] = [
  'connections',
  'discoveries',
  'anomalies',
  'memories',
  'objectives',
];

export const MODE_COLOR: Record<EagleVisionMode, string> = {
  connections: '#5fb3ff',
  discoveries: '#9db08c',
  anomalies: '#e07a5f',
  memories: '#d9b36c',
  objectives: '#b8a9e8',
};

/**
 * CONNECTIONS: every node that has at least one real relation, with its
 * related ids taken straight from the universe edges (filtered to existing
 * nodes by the universe loader).
 */
function connections(input: EagleVisionInput): EagleItem[] {
  const data = input.universe;
  if (!data) return [];
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const adjacency = new Map<string, Set<string>>();
  for (const edge of data.edges) {
    if (edge.kind === 'suggestion') continue;
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    const a = adjacency.get(edge.source) ?? new Set();
    a.add(edge.target);
    adjacency.set(edge.source, a);
    const b = adjacency.get(edge.target) ?? new Set();
    b.add(edge.source);
    adjacency.set(edge.target, b);
  }
  const items: EagleItem[] = [];
  for (const node of data.nodes) {
    const related = adjacency.get(node.id);
    if (!related || related.size === 0) continue;
    items.push({
      id: `conn:${node.id}`,
      mode: 'connections',
      kind: node.kind,
      title: node.label,
      subtitle: `${related.size} conexión${related.size === 1 ? '' : 'es'} real${related.size === 1 ? '' : 'es'}`,
      description: node.excerpt,
      connections: [...related],
      noteId: node.kind === 'note' ? node.id : undefined,
      projectId: node.kind === 'project' ? node.id : undefined,
    });
  }
  // Most connected first, capped to keep the panel usable.
  items.sort((a, b) => b.connections.length - a.connections.length);
  return items.slice(0, 200);
}

/**
 * DISCOVERIES: concepts with few or no links, regions with little activity,
 * and isolated nodes. Nothing is invented: every entry points at real rows.
 */
function discoveries(input: EagleVisionInput): EagleItem[] {
  const data = input.universe;
  if (!data) return [];
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const degree = new Map<string, number>();
  for (const node of data.nodes) degree.set(node.id, 0);
  for (const edge of data.edges) {
    if (edge.kind === 'suggestion') continue;
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }

  const items: EagleItem[] = [];

  // Concepts without development: degree <= 1.
  for (const node of data.nodes) {
    if (node.kind !== 'concept') continue;
    const d = degree.get(node.id) ?? 0;
    if (d > 1) continue;
    items.push({
      id: `disc:concept:${node.id}`,
      mode: 'discoveries',
      kind: 'concept',
      title: node.label,
      subtitle: d === 0 ? 'Concepto sin relaciones' : 'Concepto con una sola relación',
      description: node.excerpt,
      connections: [],
      noteId: undefined,
      projectId: undefined,
    });
  }

  // Isolated nodes (degree 0) of any kind.
  for (const node of data.nodes) {
    if ((degree.get(node.id) ?? 0) !== 0) continue;
    items.push({
      id: `disc:isolated:${node.id}`,
      mode: 'discoveries',
      kind: node.kind,
      title: node.label,
      subtitle: 'Elemento aislado (sin relaciones)',
      description: node.excerpt,
      connections: [],
      noteId: node.kind === 'note' ? node.id : undefined,
      projectId: node.kind === 'project' ? node.id : undefined,
    });
  }

  // Regions with little activity: fewer than 3 nodes.
  const counts = new Map<string, number>();
  for (const region of data.regions) counts.set(region.id, region.count);
  for (const region of data.regions) {
    if (region.id === 'general') continue;
    if (region.count >= 3) continue;
    items.push({
      id: `disc:region:${region.id}`,
      mode: 'discoveries',
      kind: 'region',
      title: region.name,
      subtitle: `${region.count} elemento${region.count === 1 ? '' : 's'} en esta región`,
      description: 'Región con poca actividad documentada.',
      connections: [],
    });
  }

  return items.slice(0, 200);
}

/**
 * ANOMALIES: empty notes, broken references (links pointing at missing
 * notes), inconsistent relations, and projects without enough documentation.
 */
function anomalies(input: EagleVisionInput): EagleItem[] {
  const items: EagleItem[] = [];
  const noteIds = new Set(input.notes.map((n) => n.id));

  // Empty / near-empty notes.
  for (const note of input.notes) {
    if ((note.word_count ?? 0) < 5 && (note.content ?? '').trim().length < 20) {
      items.push({
        id: `anom:empty:${note.id}`,
        mode: 'anomalies',
        kind: 'note',
        title: note.title || 'Nota sin título',
        subtitle: 'Nota vacía o casi vacía',
        description: 'Contiene muy poco texto.',
        connections: [],
        severity: 'high',
        noteId: note.id,
      });
    }
  }

  // Broken references: note_links whose endpoints do not exist.
  const links = input.noteLinks ?? [];
  const seenBroken = new Set<string>();
  for (const link of links) {
    const broken = !noteIds.has(link.source_id) || !noteIds.has(link.target_id);
    if (!broken) continue;
    const key = `${link.source_id}->${link.target_id}`;
    if (seenBroken.has(key)) continue;
    seenBroken.add(key);
    items.push({
      id: `anom:broken:${key}`,
      mode: 'anomalies',
      kind: 'broken-reference',
      title: 'Referencia rota',
      subtitle: `${link.source_id} → ${link.target_id}`,
      description: 'Un enlace apunta a una nota que no existe.',
      connections: [],
      severity: 'high',
    });
  }

  // Inconsistent relations: duplicate edges between same pair (both directions).
  const data = input.universe;
  if (data) {
    const pairCount = new Map<string, number>();
    for (const edge of data.edges) {
      if (edge.kind === 'suggestion') continue;
      const key = [edge.source, edge.target].sort().join('|');
      pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
    }
    for (const [key, count] of pairCount) {
      if (count < 2) continue;
      const [a, b] = key.split('|');
      items.push({
        id: `anom:dup:${key}`,
        mode: 'anomalies',
        kind: 'inconsistent',
        title: 'Relación duplicada',
        subtitle: `${a} ↔ ${b}`,
        description: `${count} enlaces entre el mismo par de elementos.`,
        connections: [a!, b!],
        severity: 'medium',
      });
    }
  }

  // Projects without enough documentation.
  for (const project of input.projects) {
    const docs = (project.documentation ?? '').trim();
    const notesLinked = data
      ? data.edges.filter(
          (e) => e.kind === 'project' && (e.source === project.id || e.target === project.id),
        ).length
      : 0;
    if (docs.length < 40 && notesLinked === 0) {
      items.push({
        id: `anom:project:${project.id}`,
        mode: 'anomalies',
        kind: 'project',
        title: project.name,
        subtitle: 'Proyecto sin documentación suficiente',
        description: 'Sin documentación ni notas vinculadas.',
        connections: [],
        severity: 'medium',
        projectId: project.id,
      });
    }
  }

  return items.slice(0, 200);
}

/**
 * MEMORIES: Memory Fragments and their related notes/projects.
 */
function memories(input: EagleVisionInput): EagleItem[] {
  const items: EagleItem[] = [];
  for (const fragment of input.memoryFragments) {
    const connections = [...fragment.noteIds, ...fragment.projectIds];
    items.push({
      id: `mem:${fragment.id}`,
      mode: 'memories',
      kind: 'memory',
      title: fragment.title,
      subtitle: fragment.category,
      description: fragment.description || fragment.reason,
      connections,
      memoryId: fragment.id,
      noteId: fragment.noteIds[0],
      projectId: fragment.projectIds[0],
    });
  }
  return items.slice(0, 200);
}

/**
 * OBJECTIVES: pending Animus milestones and project objectives.
 */
function objectives(input: EagleVisionInput): EagleItem[] {
  const items: EagleItem[] = [];

  const snapshot = input.animus;
  if (snapshot) {
    for (const milestone of snapshot.milestones) {
      if (milestone.unlockedAt) continue;
      items.push({
        id: `obj:milestone:${milestone.key}`,
        mode: 'objectives',
        kind: 'milestone',
        title: milestone.label,
        subtitle: `${milestone.percent}%`,
        description: milestone.description,
        connections: [],
        severity: 'low',
      });
    }
    if (snapshot.nextMilestone && !snapshot.milestones.find((m) => m.key === snapshot.nextMilestone!.key)?.unlockedAt) {
      // avoid duplicate if already added
      if (!items.some((i) => i.id === `obj:milestone:${snapshot.nextMilestone!.key}`)) {
        items.push({
          id: `obj:milestone:${snapshot.nextMilestone.key}`,
          mode: 'objectives',
          kind: 'milestone',
          title: snapshot.nextMilestone.label,
          subtitle: `${snapshot.nextMilestone.percent}%`,
          description: snapshot.nextMilestone.description,
          connections: [],
        });
      }
    }
  }

  for (const project of input.projects) {
    if (project.status !== 'planning' && project.status !== 'in_progress' && project.status !== 'on_hold') continue;
    if (!project.objectives || !project.objectives.trim()) continue;
    items.push({
      id: `obj:project:${project.id}`,
      mode: 'objectives',
      kind: 'project',
      title: project.name,
      subtitle: project.status,
      description: project.objectives,
      connections: [],
      projectId: project.id,
    });
  }

  return items.slice(0, 200);
}

export function computeEagleVision(input: EagleVisionInput): Record<EagleVisionMode, EagleItem[]> {
  return {
    connections: connections(input),
    discoveries: discoveries(input),
    anomalies: anomalies(input),
    memories: memories(input),
    objectives: objectives(input),
  };
}

export function modeColor(mode: EagleVisionMode): string {
  return MODE_COLOR[mode];
}

/* ------------------------------------------------------------------ highlight */
export interface EagleHighlight {
  focusId: string | null;
  direct: string[];
  indirect: string[];
  modeNodes: string[];
}

export function computeEagleHighlights(
  data: { nodes: { id: string }[]; edges: { source: string; target: string }[] } | null,
  modeItems: EagleItem[],
  selectedItem: string | null,
  selectedNodeId: string | null = null,
  isRelation: (edge: { source: string; target: string }) => boolean = () => true,
): EagleHighlight {
  if (!data) {
    return { focusId: null, direct: [], indirect: [], modeNodes: [] };
  }
  const nodeIds = new Set(data.nodes.map((n) => n.id));
  const adjacency = new Map<string, Set<string>>();
  for (const edge of data.edges) {
    if (!isRelation(edge)) continue;
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    const a = adjacency.get(edge.source) ?? new Set<string>();
    a.add(edge.target);
    adjacency.set(edge.source, a);
    const b = adjacency.get(edge.target) ?? new Set<string>();
    b.add(edge.source);
    adjacency.set(edge.target, b);
  }

  const modeNodeSet = new Set<string>();
  for (const item of modeItems) {
    const candidate = item.id.split(':').pop();
    if (candidate && nodeIds.has(candidate)) modeNodeSet.add(candidate);
    if (item.noteId && nodeIds.has(item.noteId)) modeNodeSet.add(item.noteId);
    if (item.projectId && nodeIds.has(item.projectId)) modeNodeSet.add(item.projectId);
    for (const c of item.connections ?? []) {
      if (nodeIds.has(c)) modeNodeSet.add(c);
    }
  }

  let focusId: string | null = null;
  if (selectedItem) {
    const candidate = selectedItem.split(':').pop() ?? null;
    if (candidate && nodeIds.has(candidate)) focusId = candidate;
  }
  if (!focusId && selectedNodeId && nodeIds.has(selectedNodeId)) focusId = selectedNodeId;

  const directSet = new Set<string>();
  const indirectSet = new Set<string>();
  if (focusId) {
    for (const n of adjacency.get(focusId) ?? []) directSet.add(n);
    for (const n of directSet) {
      for (const m of adjacency.get(n) ?? []) {
        if (m !== focusId && !directSet.has(m)) indirectSet.add(m);
      }
    }
  }

  return {
    focusId,
    direct: [...directSet],
    indirect: [...indirectSet],
    modeNodes: [...modeNodeSet],
  };
}
