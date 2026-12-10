import type {
  AiStatus,
  AiProviderConfig,
  AnimusGoals,
  AnimusSnapshot,
  BackupInfo,
  CompanionConfig,
  CompanionIntent,
  CompanionMessage,
  CompanionReply,
  MemoryExplorationResult,
  MemoryFragment,
  MemoryFragmentStats,
} from '@/types';

/**
 * Thin client for the loopback NEXUS API. The header below is required by the
 * server for writes: it forces a CORS preflight, so a random web page in a
 * browser cannot drive the local API.
 */

declare global {
  interface Window {
    /** Absolute origin of the local service. The desktop shell sets it. */
    __NEXUS_API_BASE__?: string;
  }
}

/**
 * Empty in the browser (the page and the API share an origin). In the desktop
 * shell the interface comes from the Tauri scheme, so the shell injects the
 * loopback origin before the app starts.
 */
export const API_BASE: string =
  typeof window !== 'undefined' && typeof window.__NEXUS_API_BASE__ === 'string'
    ? window.__NEXUS_API_BASE__.replace(/\/+$/, '')
    : '';

function apiUrl(path: string): string {
  return `${API_BASE}/api${path}`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers: {
        'x-nexus-client': 'web',
        ...(init.body && typeof init.body === 'string' ? { 'content-type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error('No se puede conectar con el servicio local de NEXUS.');
  }
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  const body = payload as { ok?: boolean; data?: T; error?: { message?: string } } | null;
  if (!response.ok || body?.ok === false) {
    throw new Error(body?.error?.message ?? `Request failed (${response.status}).`);
  }
  return (body?.data ?? ({} as T)) as T;
}

function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body) };
}

export const api = {
  health: () => request<{ status: string; version: string; ready: boolean }>('/health'),
  meta: () => request<{ version: string; dataDir: string; schemaVersion: number; platform: string }>('/meta'),

  files: {
    async upload(file: File, noteId: string | null): Promise<{ id: string; filename: string; size: number; mime: string }> {
      return request(`/files${noteId ? `?noteId=${encodeURIComponent(noteId)}` : ''}`, {
        method: 'POST',
        body: file,
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-filename': encodeURIComponent(file.name),
        },
      });
    },
    url: (id: string, download = false) => `${API_BASE}/api/files/${id}/${download ? 'download' : 'raw'}`,
    remove: (id: string) => request<{ done: boolean }>(`/files/${id}`, { method: 'DELETE' }),
    missing: () => request<{ missing: string[] }>('/maintenance/missing-files'),
  },

  import: {
    markdown: (files: { name: string; content: string }[], folderName: string | null) =>
      request<{ imported: number; skipped: number; errors: string[] }>(
        '/import/markdown',
        json('POST', { files, folderName }),
      ),
    folder: (path: string, folderName?: string) =>
      request<{ imported: number; skipped: number; errors: string[] }>(
        '/import/folder',
        json('POST', { path, folderName }),
      ),
  },

  exportLibrary: () =>
    request<{ path: string; notes: number; files: number }>('/export', json('POST', {})),
  exportDownloadUrl: () => `${API_BASE}/api/export/latest.json`,

  backups: {
    list: () =>
      request<{
        backups: BackupInfo[];
        auto: { enabled: boolean; intervalHours: number; keep: number } | null;
      }>('/backups'),
    create: () => request<BackupInfo>('/backups', json('POST', {})),
    validate: (id: string) =>
      request<{ valid: boolean; problems: string[] }>(`/backups/${encodeURIComponent(id)}/validate`, json('POST', {})),
    restore: (id: string) =>
      request<{ restored: BackupInfo; safety: BackupInfo }>(
        `/backups/${encodeURIComponent(id)}/restore`,
        json('POST', { confirm: true }),
      ),
    remove: (id: string) => request<{ done: boolean }>(`/backups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    setAuto: (config: { enabled: boolean; intervalHours: number; keep: number }) =>
      request<{ enabled: boolean; intervalHours: number; keep: number }>('/backups/auto', json('POST', config)),
  },

  maintenance: {
    report: () =>
      request<{
        integrity: string;
        foreignKeyErrors: number;
        notes: number;
        searchEntries: number;
        indexedChunks: number;
        missingAttachments: string[];
        orphanFiles: string[];
        dataDir: string;
        lastBackup: string | null;
      }>('/maintenance/report'),
    rebuild: () => request<{ rebuilt: boolean; mirrorsWritten: number }>('/maintenance/rebuild', json('POST', {})),
  },

  demo: {
    status: () =>
      request<{
        loaded: boolean;
        notes: number;
        projects: number;
        snippets: number;
        resources: number;
        concepts: number;
        totalNotes: number;
      }>('/demo'),
    load: () =>
      request<{ notes: number; projects: number; snippets: number; resources: number; concepts: number }>(
        '/demo/load',
        json('POST', {}),
      ),
    remove: () => request<{ removed: number; totalNotes: number }>('/demo/remove', json('POST', { confirm: true })),
  },

  universe: {
    /** Proposes note links from the AI index. Writes proposals only. */
    suggest: () =>
      request<{ created: number; scanned: number; message?: string }>('/universe/suggest', json('POST', {})),
  },

  /** Global synchronisation. The server computes it from SQLite on each read. */
  animus: {
    snapshot: () => request<AnimusSnapshot>('/animus'),
    setGoals: (goals: Partial<AnimusGoals>) => request<AnimusSnapshot>('/animus/goals', json('PUT', goals)),
    acknowledge: (keys: string[]) =>
      request<{ acknowledged: number }>('/animus/milestones/ack', json('POST', { keys })),
  },

  /** The companion: config, transcript and answers (RAG or limited mode). */
  companion: {
    config: () => request<CompanionConfig>('/companion/config'),
    saveConfig: (patch: Partial<CompanionConfig>) =>
      request<CompanionConfig>('/companion/config', json('PUT', patch)),
    messages: (limit = 60) =>
      request<{ messages: CompanionMessage[] }>(`/companion/messages?limit=${limit}`),
    clear: () => request<{ cleared: boolean }>('/companion/messages', json('DELETE', { confirm: true })),
    notice: (input: { content: string; kind: 'greeting' | 'milestone' | 'system' }) =>
      request<{ id: string }>('/companion/notice', json('POST', input)),
    chat: (input: {
      question?: string;
      intent?: CompanionIntent;
      section?: string;
      noteId?: string | null;
      confirm?: boolean;
    }) => request<CompanionReply>('/companion/chat', json('POST', input)),
  },

  memoryFragments: {
    list: (status?: string) =>
      request<{ fragments: MemoryFragment[] }>(
        `/memory-fragments${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      ),
    stats: () => request<MemoryFragmentStats>('/memory-fragments/stats'),
    explore: () => request<MemoryExplorationResult>('/memory-fragments/explore', json('POST', {})),
    create: (input: {
      category?: string;
      title: string;
      description?: string;
      reason?: string;
      noteIds?: string[];
      projectIds?: string[];
      tags?: string[];
      status?: string;
    }) => request<{ id: string }>('/memory-fragments', json('POST', input)),
    setStatus: (id: string, status: string) =>
      request<{ done: boolean }>(`/memory-fragments/${encodeURIComponent(id)}/status`, json('POST', { status })),
  },

  ai: {
    status: () => request<AiStatus>('/ai/status'),
    saveConfig: (config: Partial<AiProviderConfig> & { apiKey?: string | null }): Promise<AiStatus & { hasApiKey: boolean }> =>
      request('/ai/config', json('PUT', config)),
    index: () => request<{ notes: number; chunks: number; model: string }>('/ai/index', json('POST', {})),
    chat: (input: { question: string; conversationId?: string }) =>
      request<{
        conversationId: string;
        messageId: string;
        answer: string;
        provider: string;
        model: string;
        usedModel: boolean;
        sources: {
          entity_type: string;
          entity_id: string;
          title: string;
          excerpt: string;
          score: number;
          index: number;
        }[];
      }>('/ai/chat', json('POST', input)),
    insight: (input: { mode: 'summarize' | 'tags' | 'related' | 'duplicates'; noteId?: string }) =>
      request<Record<string, unknown>>('/ai/insight', json('POST', input)),
    test: () => request<{ reachable: boolean; message: string }>('/ai/test', json('POST', {})),
  },
};
