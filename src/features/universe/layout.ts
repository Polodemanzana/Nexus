import type { UniverseNode } from '@/types';

/**
 * Deterministic universe layout.
 *
 * Regions sit on a sunflower (golden-angle) arrangement, so their centres do
 * not fall into rows like a diagram. Inside a region, nodes spiral outward from
 * the centre, ordered by importance, and the region grows as it gains notes.
 * There is no force simulation: one pass, stable positions, cheap to recompute
 * and cheap to render. The same library always produces the same map.
 *
 * Positions are in "world" units; the canvas fits them to the window.
 */

export interface RegionGeometry {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface UniverseLayout {
  regions: RegionGeometry[];
  nodes: Map<string, { x: number; y: number }>;
}

/** Stable pseudo-random number in [0, 1) from a string. */
export function hashUnit(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 100000) / 100000;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MIN_REGION_RADIUS = 96;

export function computeLayout(nodes: UniverseNode[], regionIds: string[]): UniverseLayout {
  const buckets = new Map<string, UniverseNode[]>();
  for (const regionId of regionIds) buckets.set(regionId, []);
  for (const node of nodes) {
    const list = buckets.get(node.region) ?? buckets.get(regionIds[regionIds.length - 1]!)!;
    list.push(node);
  }

  const regions: RegionGeometry[] = [];
  const positions = new Map<string, { x: number; y: number }>();

  regionIds.forEach((id, index) => {
    const members = buckets.get(id) ?? [];

    // Sunflower: the first region is near the middle, the others ring outward
    // with an irregular but deterministic distance and angle.
    const distance = 235 * Math.sqrt(index + 0.42) + hashUnit(`${id}-d`) * 34;
    const angle = index * GOLDEN_ANGLE + 0.55;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance * 0.82;

    const ordered = [...members].sort((a, b) => b.degree - a.degree || a.id.localeCompare(b.id));
    let maxRadius = 0;
    ordered.forEach((node, nodeIndex) => {
      const radius = Math.min(
        290,
        22 + Math.sqrt(nodeIndex + 0.5) * 27 + hashUnit(node.id) * 14,
      );
      const spoke = nodeIndex * GOLDEN_ANGLE + hashUnit(node.id) * 1.1;
      maxRadius = Math.max(maxRadius, radius);
      positions.set(node.id, { x: x + Math.cos(spoke) * radius, y: y + Math.sin(spoke) * radius });
    });

    // A region with few items keeps a readable footprint instead of a dot.
    const pad = 32 + hashUnit(`${id}-p`) * 22;
    regions.push({
      id,
      x,
      y,
      radius: Math.max(MIN_REGION_RADIUS, maxRadius + pad),
    });
  });

  return { regions, nodes: positions };
}

/** Screen position of a world point for an overlay (pan + zoom from Cytoscape). */
export function toScreen(
  point: { x: number; y: number },
  pan: { x: number; y: number },
  zoom: number,
): { x: number; y: number } {
  return { x: point.x * zoom + pan.x, y: point.y * zoom + pan.y };
}

/**
 * A closed, smoothed blob around a region centre. The shape is derived from
 * the region id, so it never moves between renders, and it looks like a
 * territory rather than a circle drawn by a layout engine.
 */
export function blobPath(seed: string, cx: number, cy: number, radius: number): string {
  const count = 9;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (hashUnit(`${seed}-a`) - 0.5) * 0.22;
    const stretch = 0.82 + hashUnit(`${seed}-${i}`) * 0.3;
    points.push({
      x: cx + Math.cos(angle) * radius * stretch,
      y: cy + Math.sin(angle) * radius * stretch * 0.92,
    });
  }

  const round = (value: number) => Math.round(value * 10) / 10;
  let path = `M ${round(points[0]!.x)} ${round(points[0]!.y)}`;
  for (let i = 0; i < count; i += 1) {
    const current = points[i]!;
    const next = points[(i + 1) % count]!;
    const before = points[(i - 1 + count) % count]!;
    const after = points[(i + 2) % count]!;
    const c1x = current.x + (next.x - before.x) / 7;
    const c1y = current.y + (next.y - before.y) / 7;
    const c2x = next.x - (after.x - current.x) / 7;
    const c2y = next.y - (after.y - current.y) / 7;
    path += ` C ${round(c1x)} ${round(c1y)}, ${round(c2x)} ${round(c2y)}, ${round(next.x)} ${round(next.y)}`;
  }
  return `${path} Z`;
}

/** Small deterministic specks inside a region, for depth. */
export function dustPoints(
  seed: string,
  cx: number,
  cy: number,
  radius: number,
  count = 10,
): { x: number; y: number; r: number; o: number }[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = hashUnit(`${seed}-d${index}`) * Math.PI * 2;
    const distance = Math.sqrt(hashUnit(`${seed}-r${index}`)) * radius * 0.92;
    return {
      x: cx + Math.cos(angle) * distance,
      y: cy + Math.sin(angle) * distance,
      r: 0.9 + hashUnit(`${seed}-s${index}`) * 1.8,
      o: 0.12 + hashUnit(`${seed}-o${index}`) * 0.3,
    };
  });
}
