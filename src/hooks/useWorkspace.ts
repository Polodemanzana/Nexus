import { useQuery } from '@tanstack/react-query';
import { repos, queryKeys } from '@/services/repos';
import { api } from '@/services/api';

export function useDashboard() {
  return useQuery({ queryKey: queryKeys.dashboard, queryFn: () => repos().dashboard.load() });
}

export function useGraph() {
  return useQuery({ queryKey: queryKeys.graph, queryFn: () => repos().graph.load() });
}

export function useGlobalSearch(term: string) {
  const clean = term.trim();
  return useQuery({
    queryKey: queryKeys.search(clean),
    queryFn: () => repos().search.query(clean, 6),
    enabled: clean.length >= 2,
    staleTime: 10_000,
  });
}

export function useMeta() {
  return useQuery({ queryKey: queryKeys.meta, queryFn: () => api.meta(), staleTime: 60_000 });
}

export function useBackups() {
  return useQuery({ queryKey: queryKeys.backups, queryFn: () => api.backups.list() });
}

export function useMaintenanceReport() {
  return useQuery({ queryKey: queryKeys.maintenance, queryFn: () => api.maintenance.report() });
}
