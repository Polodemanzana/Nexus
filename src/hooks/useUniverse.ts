import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import { api } from '@/services/api';
import type { Concept } from '@/types';

export function useUniverse() {
  return useQuery({
    queryKey: queryKeys.universe,
    queryFn: () => repos().universe.load(),
    staleTime: 10_000,
  });
}

export function useConcepts() {
  return useQuery({
    queryKey: queryKeys.universeConcepts,
    queryFn: () => repos().universe.concepts(),
    staleTime: 30_000,
  });
}

/**
 * Every mutation here invalidates both maps, so a new link, concept or note
 * shows up in the Universe and in the classic Knowledge Graph at once.
 */
export function useUniverseMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.universe });
    void queryClient.invalidateQueries({ queryKey: queryKeys.graph });
    void queryClient.invalidateQueries({ queryKey: ['notes'] });
    void queryClient.invalidateQueries({ queryKey: ['note'] });
    void queryClient.invalidateQueries({ queryKey: ['note-titles'] });
  };

  const createConcept = useMutation({
    mutationFn: (input: { name: string; description?: string; region?: string }) =>
      repos().universe.createConcept(input),
    onSuccess: invalidate,
  });
  const updateConcept = useMutation({
    mutationFn: (input: { id: string; patch: { name?: string; description?: string; region?: string } }) =>
      repos().universe.updateConcept(input.id, input.patch),
    onSuccess: invalidate,
  });
  const removeConcept = useMutation({
    mutationFn: (id: string) => repos().universe.removeConcept(id),
    onSuccess: invalidate,
  });
  const linkNotes = useMutation({
    mutationFn: (input: { sourceId: string; targetId: string }) =>
      repos().universe.linkNotes(input.sourceId, input.targetId, 'manual'),
    onSuccess: invalidate,
  });
  const removeNoteLink = useMutation({
    mutationFn: (input: { sourceId: string; targetId: string }) =>
      repos().universe.removeNoteLink(input.sourceId, input.targetId),
    onSuccess: invalidate,
  });
  const linkConceptNote = useMutation({
    mutationFn: (input: { conceptId: string; noteId: string }) =>
      repos().universe.linkConceptNote(input.conceptId, input.noteId),
    onSuccess: invalidate,
  });
  const unlinkConceptNote = useMutation({
    mutationFn: (input: { conceptId: string; noteId: string }) =>
      repos().universe.unlinkConceptNote(input.conceptId, input.noteId),
    onSuccess: invalidate,
  });
  const linkConcepts = useMutation({
    mutationFn: (input: { sourceId: string; targetId: string }) =>
      repos().universe.linkConcepts(input.sourceId, input.targetId),
    onSuccess: invalidate,
  });
  const unlinkConcepts = useMutation({
    mutationFn: (input: { sourceId: string; targetId: string }) =>
      repos().universe.unlinkConcepts(input.sourceId, input.targetId),
    onSuccess: invalidate,
  });
  const acceptSuggestion = useMutation({
    mutationFn: (id: string) => repos().universe.acceptSuggestion(id),
    onSuccess: invalidate,
  });
  const dismissSuggestion = useMutation({
    mutationFn: (id: string) => repos().universe.dismissSuggestion(id),
    onSuccess: invalidate,
  });
  const suggest = useMutation({
    mutationFn: () => api.universe.suggest(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.universe }),
  });

  return {
    createConcept,
    updateConcept,
    removeConcept,
    linkNotes,
    removeNoteLink,
    linkConceptNote,
    unlinkConceptNote,
    linkConcepts,
    unlinkConcepts,
    acceptSuggestion,
    dismissSuggestion,
    suggest,
  };
}

export type UniverseConcept = Concept;
