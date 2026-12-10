import { describe, expect, it } from 'vitest';
import { computeEagleHighlights } from '@/features/eagleVision/perception';
import type { EagleItem } from '@/types';

const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
const edges = [
  { source: 'a', target: 'b', kind: 'link' },
  { source: 'b', target: 'c', kind: 'link' },
];

describe('computeEagleHighlights', () => {
  it('highlights direct and indirect relations for a selected node', () => {
    const items: EagleItem[] = [];
    const result = computeEagleHighlights(
      { nodes, edges },
      items,
      'conn:a',
      null,
      (e) => (e as { kind?: string }).kind !== 'suggestion',
    );
    expect(result.focusId).toBe('a');
    expect(result.direct).toEqual(['b']);
    expect(result.indirect).toEqual(['c']);
  });

  it('dims nodes without relation to the selection', () => {
    const result = computeEagleHighlights(
      { nodes, edges },
      [],
      'conn:a',
      null,
    );
    const highlighted = new Set([result.focusId, ...result.direct, ...result.indirect].filter(Boolean) as string[]);
    expect(highlighted.has('d')).toBe(false);
  });

  it('changes highlighted nodes when mode items change', () => {
    const itemsA: EagleItem[] = [{ id: 'conn:b', mode: 'connections', kind: 'note', title: 'B', connections: ['a', 'c'] } as EagleItem];
    const itemsB: EagleItem[] = [{ id: 'conn:c', mode: 'discoveries', kind: 'note', title: 'C', connections: ['b'] } as EagleItem];
    const rA = computeEagleHighlights({ nodes, edges }, itemsA, null, null);
    const rB = computeEagleHighlights({ nodes, edges }, itemsB, null, null);
    expect(rA.modeNodes).toContain('b');
    expect(rB.modeNodes).toContain('c');
    expect(rA.modeNodes).not.toEqual(rB.modeNodes);
  });

  it('supports node selection without an Eagle item', () => {
    const result = computeEagleHighlights({ nodes, edges }, [], null, 'b');
    expect(result.focusId).toBe('b');
    expect(result.direct).toContain('a');
    expect(result.direct).toContain('c');
  });

  it('returns empty sets for a library without relations', () => {
    const isolatedNodes = [{ id: 'x' }, { id: 'y' }];
    const result = computeEagleHighlights({ nodes: isolatedNodes, edges: [] }, [], null, null);
    expect(result.direct).toEqual([]);
    expect(result.indirect).toEqual([]);
    expect(result.focusId).toBeNull();
  });

  it('returns empty result for null data', () => {
    const result = computeEagleHighlights(null, [], null, null);
    expect(result).toEqual({ focusId: null, direct: [], indirect: [], modeNodes: [] });
  });
});
