import { useMutation, useQuery } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import { useRefresh } from './useLibrary';
import type { ProjectElementStatus, ProjectGoalStatus, ProjectRelationKind } from '@/types';

export function useProjectUniverse(projectId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.projectUniverse(projectId ?? 'none'),
    queryFn: () => repos().projectUniverse.load(projectId as string),
    enabled: Boolean(projectId),
  });
}

export function useProjectUniverseMutations(projectId: string) {
  const refresh = useRefresh();
  const invalidate = () => refresh({ graph: false });

  const createElement = useMutation({
    mutationFn: (input: {
      name: string;
      description?: string;
      category?: string;
      type?: string;
      status?: ProjectElementStatus;
      technologies?: string[];
      tags?: string[];
      noteId?: string | null;
    }) => repos().projectUniverse.createElement({ projectId, ...input }),
    onSuccess: invalidate,
  });

  const updateElement = useMutation({
    mutationFn: (input: {
      id: string;
      patch: Parameters<ReturnType<typeof repos>['projectUniverse']['updateElement']>[1];
    }) => repos().projectUniverse.updateElement(input.id, input.patch),
    onSuccess: invalidate,
  });

  const removeElement = useMutation({
    mutationFn: (id: string) => repos().projectUniverse.removeElement(id),
    onSuccess: invalidate,
  });

  const addRelation = useMutation({
    mutationFn: (input: { sourceId: string; targetId: string; kind: ProjectRelationKind }) =>
      repos().projectUniverse.addRelation(input.sourceId, input.targetId, input.kind),
    onSuccess: invalidate,
  });

  const removeRelation = useMutation({
    mutationFn: (input: { sourceId: string; targetId: string }) =>
      repos().projectUniverse.removeRelation(input.sourceId, input.targetId),
    onSuccess: invalidate,
  });

  const createGoal = useMutation({
    mutationFn: (input: { title: string; elementId?: string | null; status?: ProjectGoalStatus }) =>
      repos().projectUniverse.createGoal({ projectId, ...input }),
    onSuccess: invalidate,
  });

  const updateGoal = useMutation({
    mutationFn: (input: { id: string; patch: Parameters<ReturnType<typeof repos>['projectUniverse']['updateGoal']>[1] }) =>
      repos().projectUniverse.updateGoal(input.id, input.patch),
    onSuccess: invalidate,
  });

  const removeGoal = useMutation({
    mutationFn: (id: string) => repos().projectUniverse.removeGoal(id),
    onSuccess: invalidate,
  });

  return {
    createElement,
    updateElement,
    removeElement,
    addRelation,
    removeRelation,
    createGoal,
    updateGoal,
    removeGoal,
  };
}
