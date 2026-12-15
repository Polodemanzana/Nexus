import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { repos, queryKeys } from '@/services/repos';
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

export function useAnimusHistory() {
  return useQuery({
    queryKey: queryKeys.animusHistory,
    queryFn: () => repos().animus.history(30),
  });
}

export function useAnimusSync() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => repos().animus.runSync(),
    onSuccess: (result) => {
      client.setQueryData(queryKeys.animus, result.snapshot);
      void client.invalidateQueries({ queryKey: queryKeys.animusHistory });
      void client.invalidateQueries({ queryKey: queryKeys.memorySequences });
      void client.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
  });
}
