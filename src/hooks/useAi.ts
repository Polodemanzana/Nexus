import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { repos, queryKeys } from '@/services/repos';
import type { AiProviderConfig } from '@/types';

export function useAiStatus() {
  return useQuery({
    queryKey: queryKeys.aiStatus,
    queryFn: () => api.ai.status(),
    refetchInterval: 60_000,
  });
}

export function useAiConfigMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<AiProviderConfig> & { apiKey?: string | null }) => api.ai.saveConfig(patch),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.aiStatus }),
  });
}

export function useAiIndexMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.ai.index(),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.aiStatus }),
  });
}

export function useConversations() {
  return useQuery({
    queryKey: queryKeys.aiConversations,
    queryFn: () => repos().ai.conversations(),
  });
}

export function useMessages(conversationId: string | null) {
  return useQuery({
    queryKey: queryKeys.aiMessages(conversationId ?? 'none'),
    queryFn: () => repos().ai.messages(conversationId as string),
    enabled: Boolean(conversationId),
  });
}

export function useAiChat() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { question: string; conversationId?: string }) => api.ai.chat(input),
    onSuccess: (data) => {
      void client.invalidateQueries({ queryKey: queryKeys.aiConversations });
      void client.invalidateQueries({ queryKey: queryKeys.aiMessages(data.conversationId) });
    },
  });
}

export function useAiInsight() {
  return useMutation({
    mutationFn: (input: { mode: 'summarize' | 'tags' | 'related' | 'duplicates'; noteId?: string }) =>
      api.ai.insight(input),
  });
}
