import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { queryKeys } from '@/services/repos';

export function useMemoryFragments(status?: string) {
  return useQuery({
    queryKey: [...queryKeys.memoryFragments, status ?? 'all'],
    queryFn: () => api.memoryFragments.list(status),
    select: (data) => data.fragments,
  });
}

export function useMemoryFragmentStats() {
  return useQuery({
    queryKey: [...queryKeys.memoryFragments, 'stats'],
    queryFn: () => api.memoryFragments.stats(),
  });
}

export function useExploreMemoryFragments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.memoryFragments.explore(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.memoryFragments });
    },
  });
}

export function useSetMemoryFragmentStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.memoryFragments.setStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.memoryFragments });
    },
  });
}

