/**
 * NEXUS domain types. These are the contracts between UI, repositories and the
 * local API. Timestamps are ISO-8601 strings (UTC) stored as TEXT in SQLite.
 */

export type NoteStatus = 'active' | 'archived';
export type ProjectStatus = 'planning' | 'in_progress' | 'on_hold' | 'completed' | 'archived';
export type CaptureType = 'idea' | 'note' | 'command' | 'link' | 'task' | 'observation';
export type AiRole = 'user' | 'assistant' | 'system';
export type EntityKind = 'note' | 'project' | 'resource' | 'snippet' | 'tag' | 'folder';
export type ThemeMode = 'dark' | 'light' | 'system';

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  is_system: number;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface FolderNode extends Folder {
  children: FolderNode[];
  note_count: number;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  folder_id: string | null;
  status: NoteStatus;
  is_favorite: number;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface NoteSummary extends Note {
  tags: string[];
  link_count: number;
  backlink_count: number;
}

export interface NoteDetail extends NoteSummary {
  folder_name: string | null;
  backlinks: NoteRef[];
  outgoing: NoteRef[];
  attachments: Attachment[];
}

export interface NoteRef {
  id: string;
  title: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
  created_at: string;
  note_count?: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  technologies: string[];
  objectives: string;
  documentation: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectSummary extends Project {
  note_count: number;
  resource_count: number;
}

export interface ProjectDetail extends ProjectSummary {
  notes: NoteRef[];
  resources: ResourceRef[];
  activity: ActivityEntry[];
}

export interface ResourceRef {
  id: string;
  title: string;
  url: string;
}

export interface Resource {
  id: string;
  title: string;
  url: string;
  url_normalized: string;
  description: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface ResourceSummary extends Resource {
  tags: string[];
  note_count: number;
}

export interface ResourceDetail extends ResourceSummary {
  notes: NoteRef[];
}

export type SnippetCategory =
  | 'linux'
  | 'windows-server'
  | 'networking'
  | 'cybersecurity'
  | 'devops'
  | 'docker'
  | 'kubernetes'
  | 'virtualization'
  | 'programming'
  | 'databases'
  | 'other';

export interface Snippet {
  id: string;
  name: string;
  description: string;
  language: string;
  category: SnippetCategory;
  code: string;
  kind: 'snippet' | 'command' | 'config' | 'procedure' | 'troubleshooting' | 'documentation' | 'script';
  created_at: string;
  updated_at: string;
}

export interface SnippetSummary extends Snippet {
  tags: string[];
  note_count: number;
}

export interface Attachment {
  id: string;
  note_id: string | null;
  filename: string;
  stored_name: string;
  mime: string;
  size: number;
  created_at: string;
  missing?: boolean;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  icon: string;
  content: string;
  is_system: number;
  created_at: string;
  updated_at: string;
}

export interface ActivityEntry {
  id: string;
  entity_type: EntityKind;
  entity_id: string;
  action: string;
  title: string;
  created_at: string;
}

export interface SearchHit {
  kind: EntityKind;
  entity_id: string;
  title: string;
  excerpt: string;
  rank: number;
}

export interface AiConversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface AiSource {
  id: string;
  message_id: string;
  entity_type: EntityKind;
  entity_id: string;
  title: string;
  excerpt: string;
  score: number;
}

export interface AiMessage {
  id: string;
  conversation_id: string;
  role: AiRole;
  content: string;
  provider: string | null;
  model: string | null;
  created_at: string;
  sources: AiSource[];
}

export type AiProviderKind = 'none' | 'ollama' | 'openai-compatible' | 'freebuff';

export interface AiProviderConfig {
  provider: AiProviderKind;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
  embedProvider: AiProviderKind;
  embedBaseUrl: string;
  /** Never sent to the browser. The API reports only `hasApiKey`. */
  hasApiKey?: boolean;
  enabled: boolean;
  /** Explicit consent to send note text to a remote (non-loopback) provider. */
  allowRemote: boolean;
  temperature: number;
  maxTokens: number;
  topK: number;
}

export interface AiStatus {
  enabled: boolean;
  provider: AiProviderKind;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
  embedProvider: AiProviderKind;
  hasApiKey: boolean;
  allowRemote: boolean;
  indexedChunks: number;
  indexedNotes: number;
  embeddingDim: number;
  providerReachable: boolean | null;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: EntityKind;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'link' | 'tag' | 'project' | 'resource' | 'snippet' | 'folder';
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/* ---------------------------------------------------------- knowledge universe */

export type UniverseNodeKind = 'note' | 'project' | 'resource' | 'snippet' | 'concept';
export type UniverseEdgeKind =
  | 'link'
  | 'manual'
  | 'ai'
  | 'project'
  | 'resource'
  | 'snippet'
  | 'concept'
  | 'suggestion';

export interface UniverseNode {
  id: string;
  label: string;
  kind: UniverseNodeKind;
  /** Region id from `src/features/universe/regions.ts`. */
  region: string;
  /** Number of stored relations (all kinds, including suggestions). */
  degree: number;
  excerpt: string;
  tags: string[];
}

export interface UniverseEdge {
  id: string;
  source: string;
  target: string;
  kind: UniverseEdgeKind;
  /** Only for suggestions: similarity that produced the proposal. */
  score?: number;
  reason?: string;
  /** `link_suggestions.id` when kind is 'suggestion'. */
  suggestionId?: string;
}

export interface UniverseRegion {
  id: string;
  name: string;
  color: string;
  description: string;
  count: number;
}

export interface UniverseData {
  regions: UniverseRegion[];
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  /** Nodes that belong to no known region (shown in General). */
  totals: { nodes: number; edges: number; suggestions: number; concepts: number };
}

export interface Concept {
  id: string;
  name: string;
  description: string;
  region: string;
  created_at: string;
  updated_at: string;
}

export interface LinkSuggestion {
  id: string;
  source_id: string;
  target_id: string;
  source_title: string;
  target_title: string;
  score: number;
  reason: string;
  created_at: string;
}

export interface DashboardData {
  totals: {
    notes: number;
    projects: number;
    resources: number;
    snippets: number;
    tags: number;
    favorites: number;
    archived: number;
    inbox: number;
  };
  projectsByStatus: Record<ProjectStatus, number>;
  recentNotes: NoteSummary[];
  recentActivity: ActivityEntry[];
  favorites: NoteSummary[];
  unorganized: NoteSummary[];
  recentProjects: ProjectSummary[];
}

export interface SearchResults {
  notes: SearchHit[];
  projects: SearchHit[];
  resources: SearchHit[];
  snippets: SearchHit[];
  tags: SearchHit[];
  folders: SearchHit[];
}

export interface BackupInfo {
  id: string;
  created_at: string;
  size: number;
  notes: number;
  files: number;
  path: string;
}
