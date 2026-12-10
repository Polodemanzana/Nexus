import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import { useRefresh } from './useLibrary';

export function useSnippets(options: { category?: string; language?: string; kind?: string; search?: string; tag?: string } = {}) {
  return useQuery({
    queryKey: queryKeys.snippets(options),
    queryFn: () => repos().snippets.list(options),
    placeholderData: (previous) => previous,
  });
}

export function useSnippetMutations() {
  const refresh = useRefresh();
  const client = useQueryClient();
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: ['snippets'] });
    refresh();
  };

  const create = useMutation({
    mutationFn: (input: {
      name: string;
      description?: string;
      language?: string;
      category?: string;
      kind?: string;
      code?: string;
      tags?: string[];
    }) => repos().snippets.create(input),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; patch: Record<string, unknown> }) =>
      repos().snippets.update(input.id, input.patch as never),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => repos().snippets.remove(id),
    onSuccess: invalidate,
  });
  return { create, update, remove };
}

export function useResources(options: { category?: string; search?: string; tag?: string } = {}) {
  return useQuery({
    queryKey: queryKeys.resources(options),
    queryFn: () => repos().resources.list(options),
    placeholderData: (previous) => previous,
  });
}

export function useResourceMutations() {
  const refresh = useRefresh();
  const client = useQueryClient();
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: ['resources'] });
    refresh();
  };

  const create = useMutation({
    mutationFn: (input: {
      title: string;
      url: string;
      description?: string;
      category?: string;
      tags?: string[];
      noteId?: string | null;
    }) => repos().resources.create(input),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (input: {
      id: string;
      patch: { title?: string; url?: string; description?: string; category?: string; tags?: string[] };
    }) => repos().resources.update(input.id, input.patch),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => repos().resources.remove(id),
    onSuccess: invalidate,
  });
  const linkNote = useMutation({
    mutationFn: (input: { resourceId: string; noteId: string }) =>
      repos().resources.linkNote(input.resourceId, input.noteId),
    onSuccess: invalidate,
  });

  return { create, update, remove, linkNote };
}
