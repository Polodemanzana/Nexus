import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import type { Template } from '@/types';

/** Shared invalidation: library writes touch several views at once. */
export function useRefresh() {
  const queryClient = useQueryClient();
  return (options: {
    notes?: boolean;
    graph?: boolean;
    dashboard?: boolean;
    projects?: boolean;
    ai?: boolean;
  } = {}) => {
    void queryClient.invalidateQueries({ queryKey: ['notes'] });
    void queryClient.invalidateQueries({ queryKey: ['note'] });
    void queryClient.invalidateQueries({ queryKey: ['note-titles'] });
    void queryClient.invalidateQueries({ queryKey: ['folders'] });
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
    void queryClient.invalidateQueries({ queryKey: ['search'] });
    if (options.projects !== false) void queryClient.invalidateQueries({ queryKey: ['projects'] });
    if (options.projects !== false) void queryClient.invalidateQueries({ queryKey: ['project'] });
    if (options.graph !== false) void queryClient.invalidateQueries({ queryKey: queryKeys.graph });
    if (options.graph !== false) void queryClient.invalidateQueries({ queryKey: queryKeys.universe });
    void queryClient.invalidateQueries({ queryKey: ['project-universe'] });
    if (options.dashboard !== false) void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    if (options.ai) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.aiStatus });
      void queryClient.invalidateQueries({ queryKey: ['ai-messages'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.aiConversations });
    }
  };
}

export function useFolders() {
  return useQuery({ queryKey: queryKeys.folders, queryFn: () => repos().folders.tree() });
}

export function useFlatFolders() {
  return useQuery({ queryKey: [...queryKeys.folders, 'flat'], queryFn: () => repos().folders.all() });
}

export function useTags() {
  return useQuery({ queryKey: queryKeys.tags, queryFn: () => repos().tags.all() });
}

export function useNoteTitles() {
  return useQuery({ queryKey: queryKeys.noteTitles, queryFn: () => repos().notes.titles() });
}

export function useTemplates() {
  return useQuery({ queryKey: queryKeys.templates, queryFn: () => repos().templates.list() });
}

export function useFolderMutations() {
  const refresh = useRefresh();
  const client = useQueryClient();

  const create = useMutation({
    mutationFn: (input: { name: string; parentId?: string | null }) => repos().folders.create(input),
    onSuccess: () => {
      refresh({ graph: false });
      void client.invalidateQueries({ queryKey: queryKeys.folders });
    },
  });
  const rename = useMutation({
    mutationFn: (input: { id: string; name: string }) => repos().folders.rename(input.id, input.name),
    onSuccess: () => refresh({ graph: false, notes: false }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repos().folders.remove(id),
    onSuccess: () => refresh(),
  });

  return { create, rename, remove };
}

export function useTemplateMutations() {
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: (input: { name: string; description?: string; content: string; icon?: string }) =>
      repos().templates.create(input),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.templates }),
  });
  const update = useMutation({
    mutationFn: (input: { id: string; patch: Partial<Template> }) =>
      repos().templates.update(input.id, {
        name: input.patch.name,
        description: input.patch.description,
        content: input.patch.content,
        icon: input.patch.icon,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.templates }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repos().templates.remove(id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.templates }),
  });
  const duplicate = useMutation({
    mutationFn: (id: string) => repos().templates.duplicate(id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.templates }),
  });

  return { create, update, remove, duplicate };
}
