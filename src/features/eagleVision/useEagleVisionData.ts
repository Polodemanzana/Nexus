import * as React from 'react';
import { useUniverse } from '@/hooks/useUniverse';
import { useNotes } from '@/hooks/useNotes';
import { useProjects } from '@/hooks/useProjects';
import { useMemoryFragments } from '@/hooks/useMemoryFragments';
import { useAnimus } from '@/hooks/useAnimus';
import { computeEagleVision, type EagleVisionInput } from './perception';
import type { EagleItem, EagleVisionMode } from '@/types';

export function useEagleVisionData(enabled: boolean) {
  const universe = useUniverse();
  const notes = useNotes({});
  const projects = useProjects({ status: 'all' });
  const fragments = useMemoryFragments();
  const animus = useAnimus();

  const items = React.useMemo<Record<EagleVisionMode, EagleItem[]>>(() => {
    const empty: Record<EagleVisionMode, EagleItem[]> = {
      connections: [],
      discoveries: [],
      anomalies: [],
      memories: [],
      objectives: [],
    };
    if (!enabled) return empty;
    const input: EagleVisionInput = {
      universe: universe.data ?? null,
      notes: (notes.data ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        content: n.content,
        word_count: n.word_count,
      })),
      projects: (projects.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        status: p.status,
        technologies: p.technologies,
        objectives: p.objectives,
        documentation: p.documentation,
      })),
      memoryFragments: fragments.data ?? [],
      animus: animus.data ?? null,
    };
    try {
      return computeEagleVision(input);
    } catch {
      return empty;
    }
  }, [enabled, universe.data, notes.data, projects.data, fragments.data, animus.data]);

  return { items, loading: universe.isPending || notes.isPending || projects.isPending };
}
