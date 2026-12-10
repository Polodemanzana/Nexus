import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import type { ListNotesOptions } from '@/data/repos/notes';
import { useRefresh } from './useLibrary';

export function useNotes(options: ListNotesOptions = {}) {
  return useQuery({
    queryKey: queryKeys.notes(options),
    queryFn: () => repos().notes.list(options),
    placeholderData: (previous) => previous,
  });
}

export function useNote(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.note(id ?? 'none'),
    queryFn: () => repos().notes.get(id as string),
    enabled: Boolean(id),
  });
}

export function useNoteMutations() {
  const refresh = useRefresh();
  const client = useQueryClient();

  const create = useMutation({
    mutationFn: (input: {
      title?: string;
      content?: string;
      folderId?: string | null;
      tags?: string[];
      status?: 'active' | 'archived';
    }) => repos().notes.create(input),
    onSuccess: () => refresh(),
  });

  const update = useMutation({
    mutationFn: (input: {
      id: string;
      patch: {
        title?: string;
        content?: string;
        folderId?: string | null;
        tags?: string[];
        status?: 'active' | 'archived';
        isFavorite?: boolean;
      };
    }) => repos().notes.update(input.id, input.patch),
    onSuccess: (_data, variables) => {
      void client.invalidateQueries({ queryKey: queryKeys.note(variables.id) });
      refresh({ graph: true, dashboard: true });
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => repos().notes.remove(id),
    onSuccess: () => refresh(),
  });

  const removeMany = useMutation({
    mutationFn: (ids: string[]) => repos().notes.removeMany(ids),
    onSuccess: () => refresh(),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => repos().notes.duplicate(id),
    onSuccess: () => refresh(),
  });

  const archive = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      repos().notes.setStatus(input.id, input.archived ? 'archived' : 'active'),
    onSuccess: () => refresh(),
  });

  const favorite = useMutation({
    mutationFn: (input: { id: string; favorite: boolean }) =>
      repos().notes.setFavorite(input.id, input.favorite),
    onSuccess: () => refresh({ graph: false }),
  });

  const move = useMutation({
    mutationFn: (input: { id: string; folderId: string | null }) =>
      repos().notes.move(input.id, input.folderId),
    onSuccess: () => refresh(),
  });

  const moveMany = useMutation({
    mutationFn: (input: { ids: string[]; folderId: string | null }) =>
      repos().notes.moveMany(input.ids, input.folderId),
    onSuccess: () => refresh(),
  });

  return { create, update, remove, removeMany, duplicate, archive, favorite, move, moveMany };
}
