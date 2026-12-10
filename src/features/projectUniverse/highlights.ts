import type { ProjectUniverseData } from '@/types';

export interface ProjectEagleHighlight {
  focusId: string | null;
  direct: string[];
  indirect: string[];
  modeNodes: string[];
}

export function computeProjectEagleHighlights(
  data: ProjectUniverseData,
  mode: string,
  selectedId: string | null,
): ProjectEagleHighlight {
  const elements = data.elements;
  const adjacency = new Map<string, Set<string>>();
  for (const e of elements) adjacency.set(e.id, new Set());
  for (const r of data.relations) {
    adjacency.get(r.source_id)?.add(r.target_id);
    adjacency.get(r.target_id)?.add(r.source_id);
  }

  const focusId = selectedId;

  const direct = new Set<string>();
  const indirect = new Set<string>();
  if (focusId && adjacency.has(focusId)) {
    for (const n of adjacency.get(focusId) ?? []) direct.add(n);
    for (const n of direct) {
      for (const m of adjacency.get(n) ?? []) {
        if (m !== focusId && !direct.has(m)) indirect.add(m);
      }
    }
  }

  const modeNodes = new Set<string>();
  switch (mode) {
    case 'discoveries':
      // isolated or incomplete elements
      for (const e of elements) {
        if ((adjacency.get(e.id)?.size ?? 0) === 0 || e.status === 'incomplete' || e.status === 'blocked') {
          modeNodes.add(e.id);
        }
      }
      break;
    case 'anomalies':
      for (const e of elements) {
        if (e.status === 'blocked' || e.status === 'incomplete') modeNodes.add(e.id);
      }
      // incomplete dependencies: elements that depend on non-implemented targets
      for (const r of data.relations) {
        if (r.kind !== 'depends_on') continue;
        const target = elements.find((e) => e.id === r.target_id);
        if (target && target.status !== 'implemented') modeNodes.add(r.source_id);
      }
      break;
    case 'memories':
      for (const e of elements) {
        if (e.note_id) modeNodes.add(e.id);
      }
      break;
    case 'objectives':
      for (const g of data.goals) {
        if (g.element_id) modeNodes.add(g.element_id);
      }
      break;
    case 'connections':
    default:
      for (const e of elements) modeNodes.add(e.id);
      break;
  }

  return {
    focusId,
    direct: [...direct],
    indirect: [...indirect],
    modeNodes: [...modeNodes],
  };
}
