import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { queryKeys } from '@/services/repos';
import type { AnimusGoals } from '@/types';

export function useAnimus() {
  return useQuery({
    queryKey: queryKeys.animus,
    queryFn: () => api.animus.snapshot(),
    staleTime: 15_000,
  });
}

export function useAnimusGoals() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (goals: Partial<AnimusGoals>) => api.animus.setGoals(goals),
    onSuccess: (snapshot) => client.setQueryData(queryKeys.animus, snapshot),
  });
}

export function useAcknowledgeMilestones() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (keys: string[]) => api.animus.acknowledge(keys),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.animus }),
  });
}
