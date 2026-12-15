import { getDb } from '@/data/db';
import { notesRepo } from '@/data/repos/notes';
import { foldersRepo } from '@/data/repos/folders';
import { tagsRepo } from '@/data/repos/tags';
import { searchRepo } from '@/data/repos/search';
import { projectsRepo } from '@/data/repos/projects';
import { resourcesRepo } from '@/data/repos/resources';
import { snippetsRepo } from '@/data/repos/snippets';
import { templatesRepo } from '@/data/repos/templates';
import { attachmentsRepo } from '@/data/repos/attachments';
import { activityRepo } from '@/data/repos/activity';
import { dashboardRepo } from '@/data/repos/dashboard';
import { graphRepo } from '@/data/repos/graph';
import { universeRepo } from '@/data/repos/universe';
import { memoryFragmentsRepo } from '@/data/repos/memoryFragments';
import { memorySequencesRepo } from '@/data/repos/memorySequences';
import { animusRepo } from '@/data/repos/animus';
import { infraRepo } from '@/data/repos/infra';
import { projectUniverseRepo } from '@/data/repos/projectUniverse';
import { aiRepo } from '@/data/repos/ai';
import { settingsRepo } from '@/data/repos/settings';

/**
 * Contact point between React and the SQL layer. Components never build SQL;
 * they call these repositories through the hooks in src/hooks.
 */
function build() {
  const db = getDb();
  return {
    notes: notesRepo(db),
    folders: foldersRepo(db),
    tags: tagsRepo(db),
    search: searchRepo(db),
    projects: projectsRepo(db),
    resources: resourcesRepo(db),
    snippets: snippetsRepo(db),
    templates: templatesRepo(db),
    attachments: attachmentsRepo(db),
    activity: activityRepo(db),
    dashboard: dashboardRepo(db),
    graph: graphRepo(db),
    universe: universeRepo(db),
    memoryFragments: memoryFragmentsRepo(db),
    memorySequences: memorySequencesRepo(db),
    animus: animusRepo(db),
    infra: infraRepo(db),
    projectUniverse: projectUniverseRepo(db),
    ai: aiRepo(db),
    settings: settingsRepo(db),
  };
}

let cached: ReturnType<typeof build> | null = null;

export function repos(): ReturnType<typeof build> {
  if (!cached) cached = build();
  return cached;
}

export const queryKeys = {
  dashboard: ['dashboard'] as const,
  notes: (options?: unknown) => ['notes', options ?? {}] as const,
  note: (id: string) => ['note', id] as const,
  noteTitles: ['note-titles'] as const,
  folders: ['folders'] as const,
  tags: ['tags'] as const,
  projects: (options?: unknown) => ['projects', options ?? {}] as const,
  project: (id: string) => ['project', id] as const,
  resources: (options?: unknown) => ['resources', options ?? {}] as const,
  snippets: (options?: unknown) => ['snippets', options ?? {}] as const,
  templates: ['templates'] as const,
  graph: ['graph'] as const,
  universe: ['universe'] as const,
  universeConcepts: ['universe-concepts'] as const,
  search: (term: string) => ['search', term] as const,
  animus: ['animus'] as const,
  memoryFragments: ['memory-fragments'] as const,
  memorySequences: ['memory-sequences'] as const,
  memorySequence: (id: string) => ['memory-sequences', id] as const,
  animusHistory: ['animus', 'history'] as const,
  infra: (options?: unknown) => ['infra', options ?? {}] as const,
  infraOverview: ['infra', 'overview'] as const,
  infraAsset: (id: string) => ['infra', 'asset', id] as const,
  infraImports: ['infra', 'imports'] as const,
  infraImport: (id: string) => ['infra', 'import', id] as const,
  infraMerges: ['infra', 'merges'] as const,
  projectUniverse: (id: string) => ['project-universe', id] as const,
  companionConfig: ['companion-config'] as const,
  companionMessages: ['companion-messages'] as const,
  aiStatus: ['ai-status'] as const,
  aiConversations: ['ai-conversations'] as const,
  aiMessages: (id: string) => ['ai-messages', id] as const,
  backups: ['backups'] as const,
  maintenance: ['maintenance'] as const,
  meta: ['meta'] as const,
};
