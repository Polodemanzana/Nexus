import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import type { MemoryEventEntityType, MemorySequenceCategory, MemorySequenceStatus } from '@/types';

export function useMemorySequences(options: {
  category?: MemorySequenceCategory | 'all';
  status?: MemorySequenceStatus | 'all';
} = {}) {
  return useQuery({
    queryKey: [...queryKeys.memorySequences, options],
    queryFn: () => repos().memorySequences.list(options),
  });
}

export function useMemorySequence(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.memorySequence(id ?? 'none'),
    queryFn: () => repos().memorySequences.get(id as string),
    enabled: Boolean(id),
  });
}

export function useMemorySequenceMutations() {
  const client = useQueryClient();
  const invalidate = (id?: string) => {
    void client.invalidateQueries({ queryKey: queryKeys.memorySequences });
    if (id) void client.invalidateQueries({ queryKey: queryKeys.memorySequence(id) });
    void client.invalidateQueries({ queryKey: queryKeys.animus });
    void client.invalidateQueries({ queryKey: queryKeys.animusHistory });
    void client.invalidateQueries({ queryKey: queryKeys.dashboard });
  };

  const create = useMutation({
    mutationFn: (input: {
      name: string;
      description?: string;
      category: MemorySequenceCategory;
      status?: MemorySequenceStatus;
      startedAt?: string;
      projectIds?: string[];
    }) => repos().memorySequences.create(input),
    onSuccess: () => invalidate(),
  });

  const update = useMutation({
    mutationFn: (input: {
      id: string;
      patch: {
        name?: string;
        description?: string;
        category?: MemorySequenceCategory;
        status?: MemorySequenceStatus;
        startedAt?: string;
      };
    }) => repos().memorySequences.update(input.id, input.patch),
    onSuccess: (_data, variables) => invalidate(variables.id),
  });

  const archive = useMutation({
    mutationFn: (id: string) => repos().memorySequences.archive(id),
    onSuccess: (_data, id) => invalidate(id),
  });

  const remove = useMutation({
    mutationFn: (id: string) => repos().memorySequences.remove(id),
    onSuccess: (_data, id) => invalidate(id),
  });

  const linkProject = useMutation({
    mutationFn: (input: { sequenceId: string; projectId: string }) =>
      repos().memorySequences.linkProject(input.sequenceId, input.projectId),
    onSuccess: (_data, variables) => invalidate(variables.sequenceId),
  });

  const unlinkProject = useMutation({
    mutationFn: (input: { sequenceId: string; projectId: string }) =>
      repos().memorySequences.unlinkProject(input.sequenceId, input.projectId),
    onSuccess: (_data, variables) => invalidate(variables.sequenceId),
  });

  const linkElement = useMutation({
    mutationFn: (input: {
      sequenceId: string;
      entityType: MemoryEventEntityType;
      entityId: string;
      label: string;
    }) => repos().memorySequences.linkElement(input),
    onSuccess: (_data, variables) => invalidate(variables.sequenceId),
  });

  const unlinkElement = useMutation({
    mutationFn: (input: { sequenceId: string; elementId: string }) =>
      repos().memorySequences.unlinkElement(input.sequenceId, input.elementId),
    onSuccess: (_data, variables) => invalidate(variables.sequenceId),
  });

  const addMilestone = useMutation({
    mutationFn: (input: {
      sequenceId: string;
      title: string;
      description?: string;
      occurredAt?: string;
      sourceEventId?: string | null;
    }) => repos().memorySequences.addMilestone(input),
    onSuccess: (_data, variables) => invalidate(variables.sequenceId),
  });

  const removeMilestone = useMutation({
    mutationFn: (input: { sequenceId: string; id: string }) =>
      repos().memorySequences.removeMilestone(input.id),
    onSuccess: (_data, variables) => invalidate(variables.sequenceId),
  });

  return {
    create,
    update,
    archive,
    remove,
    linkProject,
    unlinkProject,
    linkElement,
    unlinkElement,
    addMilestone,
    removeMilestone,
  };
}
