import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import type { InfraAsset, InfraAssetKind } from '@/types';

/** Every inventory write invalidates the maps and Animus: their numbers move. */
function useInvalidate() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ['infra'] });
    void client.invalidateQueries({ queryKey: queryKeys.universe });
    void client.invalidateQueries({ queryKey: queryKeys.graph });
    void client.invalidateQueries({ queryKey: queryKeys.animus });
    void client.invalidateQueries({ queryKey: queryKeys.dashboard });
  };
}

export function useInfraOverview() {
  return useQuery({
    queryKey: queryKeys.infraOverview,
    queryFn: () => repos().infra.overview(),
    staleTime: 5_000,
  });
}

export function useInfraAssets(filter: { search?: string; kind?: InfraAssetKind | 'all' } = {}) {
  return useQuery({
    queryKey: queryKeys.infra(filter),
    queryFn: () => repos().infra.list(filter),
    staleTime: 5_000,
  });
}

export function useInfraAsset(id: string | null) {
  return useQuery({
    queryKey: queryKeys.infraAsset(id ?? 'none'),
    queryFn: () => repos().infra.detail(id as string),
    enabled: Boolean(id),
  });
}

export function useInfraImports() {
  return useQuery({
    queryKey: queryKeys.infraImports,
    queryFn: () => repos().infra.sessions(15),
    staleTime: 5_000,
  });
}

export function useInfraImport(id: string | null) {
  return useQuery({
    queryKey: queryKeys.infraImport(id ?? 'none'),
    queryFn: () => repos().infra.session(id as string),
    enabled: Boolean(id),
  });
}

export function useInfraMerges() {
  return useQuery({
    queryKey: queryKeys.infraMerges,
    queryFn: () => repos().infra.merges(20),
  });
}

export function useInfraMutations() {
  const invalidate = useInvalidate();
  return {
    analyze: useMutation({
      mutationFn: (files: { name: string; content: string }[]) => repos().infra.analyze(files),
      onSuccess: invalidate,
    }),
    acceptItem: useMutation({
      mutationFn: (input: { id: string; createNewInstead?: boolean }) =>
        repos().infra.acceptItem(input.id, { createNewInstead: input.createNewInstead }),
      onSuccess: invalidate,
    }),
    rejectItem: useMutation({
      mutationFn: (id: string) => repos().infra.rejectItem(id),
      onSuccess: invalidate,
    }),
    cancelSession: useMutation({
      mutationFn: (id: string) => repos().infra.cancelSession(id),
      onSuccess: invalidate,
    }),
    createAsset: useMutation({
      mutationFn: (input: Parameters<ReturnType<typeof repos>['infra']['create']>[0]) => repos().infra.create(input),
      onSuccess: invalidate,
    }),
    updateAsset: useMutation({
      mutationFn: (input: { id: string; patch: Partial<InfraAsset> }) => repos().infra.update(input.id, input.patch),
      onSuccess: invalidate,
    }),
    removeAsset: useMutation({
      mutationFn: (id: string) => repos().infra.remove(id),
      onSuccess: invalidate,
    }),
    setRelationStatus: useMutation({
      mutationFn: (input: { id: string; status: 'confirmed' | 'rejected' }) =>
        repos().infra.setRelationStatus(input.id, input.status),
      onSuccess: invalidate,
    }),
    createRelation: useMutation({
      mutationFn: (input: {
        sourceId: string;
        targetId: string;
        kind: string;
        evidence?: string;
      }) => repos().infra.createRelation(input),
      onSuccess: invalidate,
    }),
    linkEntity: useMutation({
      mutationFn: (input: { assetId: string; entityType: 'note' | 'project'; entityId: string }) =>
        repos().infra.linkEntity(input.assetId, input.entityType, input.entityId),
      onSuccess: invalidate,
    }),
    unlinkEntity: useMutation({
      mutationFn: (input: { assetId: string; entityType: 'note' | 'project'; entityId: string }) =>
        repos().infra.unlinkEntity(input.assetId, input.entityType, input.entityId),
      onSuccess: invalidate,
    }),
    merge: useMutation({
      mutationFn: (input: { targetId: string; sourceIds: string[]; fields?: Record<string, string> }) =>
        repos().infra.merge(input),
      onSuccess: invalidate,
    }),
    undoMerge: useMutation({
      mutationFn: (id: string) => repos().infra.undoMerge(id),
      onSuccess: invalidate,
    }),
  };
}
