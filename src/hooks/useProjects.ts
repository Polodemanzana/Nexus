import { useMutation, useQuery } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import type { ProjectStatus } from '@/types';
import { useRefresh } from './useLibrary';

export function useProjects(options: { status?: ProjectStatus | 'all'; search?: string; sort?: 'updated' | 'name' } = {}) {
  return useQuery({
    queryKey: queryKeys.projects(options),
    queryFn: () => repos().projects.list(options),
    placeholderData: (previous) => previous,
  });
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.project(id ?? 'none'),
    queryFn: () => repos().projects.get(id as string),
    enabled: Boolean(id),
  });
}

export function useProjectMutations() {
  const refresh = useRefresh();
  const create = useMutation({
    mutationFn: (input: {
      name: string;
      description?: string;
      status?: ProjectStatus;
      technologies?: string[];
      objectives?: string;
      documentation?: string;
    }) => repos().projects.create(input),
    onSuccess: () => refresh({ graph: false }),
  });
  const update = useMutation({
    mutationFn: (input: {
      id: string;
      patch: {
        name?: string;
        description?: string;
        status?: ProjectStatus;
        technologies?: string[];
        objectives?: string;
        documentation?: string;
      };
    }) => repos().projects.update(input.id, input.patch),
    onSuccess: () => refresh(),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repos().projects.remove(id),
    onSuccess: () => refresh(),
  });
  const linkNote = useMutation({
    mutationFn: (input: { projectId: string; noteId: string }) =>
      repos().projects.linkNote(input.projectId, input.noteId),
    onSuccess: () => refresh(),
  });
  const unlinkNote = useMutation({
    mutationFn: (input: { projectId: string; noteId: string }) =>
      repos().projects.unlinkNote(input.projectId, input.noteId),
    onSuccess: () => refresh(),
  });

  return { create, update, remove, linkNote, unlinkNote };
}
