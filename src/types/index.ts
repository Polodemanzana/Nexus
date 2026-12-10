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

/* ------------------------------------------------ animus & companion */

/**
 * Animus: how organised and consolidated the library is. Every value below is
 * computed from SQLite rows, never from a constant.
 */
export type AnimusCategoryId = 'knowledge' | 'exploration' | 'connections' | 'projects' | 'mastery';

export interface AnimusCategory {
  id: AnimusCategoryId;
  label: string;
  description: string;
  /** Share of the global percentage (0–1). All weights add up to 1. */
  weight: number;
  /** Real measure, in units of the category (notes, tags, links…). */
  value: number;
  /** Units needed for this category to reach 100 %. Configurable. */
  target: number;
  /** Target the interface offers when the library has outgrown the current one. */
  suggestedTarget: number;
  /** `min(1, value / target)`. */
  progress: number;
  /** Points this category adds to the global percentage. */
  contribution: number;
  /** Actions that raise this category, in plain Spanish. */
  actions: string[];
}

export type AnimusGoals = Record<AnimusCategoryId, number>;

export interface AnimusMilestone {
  key: string;
  percent: number;
  label: string;
  description: string;
  unlockedAt: string | null;
  /** True once the companion has announced it. */
  notified: boolean;
}

export interface AnimusSnapshot {
  /** Global percentage: a high-water mark, so it never goes down. */
  percent: number;
  /** What the data gives right now, before the high-water mark. */
  computed: number;
  /** When the global percentage last rose. */
  updatedAt: string;
  /** When this snapshot was read. */
  checkedAt: string;
  categories: AnimusCategory[];
  goals: AnimusGoals;
  milestones: AnimusMilestone[];
  lastMilestone: AnimusMilestone | null;
  nextMilestone: AnimusMilestone | null;
  totals: {
    notes: number;
    substantiveNotes: number;
    tags: number;
    concepts: number;
    links: number;
    documentedProjects: number;
    masteredNotes: number;
  };
}

export type CompanionPersonality =
  | 'profesional'
  | 'cercano'
  | 'sarcastico'
  | 'minimalista'
  | 'personalizado';

export type CompanionInterventions = 'minima' | 'equilibrada' | 'activa';
export type CompanionFrequency = 'silenciosa' | 'baja' | 'normal';
export type CompanionAvatar = 'orbe' | 'fragmento' | 'brujula' | 'pluma';

export interface CompanionConfig {
  name: string;
  personality: CompanionPersonality;
  /** Only used when personality is 'personalizado'. */
  customInstructions: string;
  interventions: CompanionInterventions;
  frequency: CompanionFrequency;
  avatar: CompanionAvatar;
  animations: boolean;
  spontaneous: boolean;
  greeting: boolean;
}

export interface CompanionSource {
  entity_type: EntityKind;
  entity_id: string;
  title: string;
  excerpt: string;
  score: number;
  index: number;
}

export type CompanionMessageKind = 'chat' | 'greeting' | 'milestone' | 'system';

export interface CompanionMessage {
  id: string;
  role: AiRole;
  content: string;
  kind: string;
  provider: string | null;
  model: string | null;
  sources: CompanionSource[];
  created_at: string;
}

export type CompanionIntent = 'chat' | 'sync' | 'pending' | 'relations' | 'projects' | 'section';

export interface CompanionReply {
  answer: string;
  sources: CompanionSource[];
  provider: string;
  model: string;
  usedModel: boolean;
  /** 'limited' means no model was called: retrieval and numbers only. */
  mode: 'full' | 'limited';
  intent: CompanionIntent;
  /** The answer asks for a confirmation before writing anything. */
  requiresConfirmation: boolean;
  suggestions: string[];
}

export interface BackupInfo {
  id: string;
  created_at: string;
  size: number;
  notes: number;
  files: number;
  path: string;
}

/* ------------------------------------------------ memory fragments */

export type MemoryFragmentCategory =
  | 'echo'
  | 'discovery'
  | 'connection'
  | 'incomplete'
  | 'project'
  | 'milestone';

export type MemoryFragmentStatus = 'new' | 'reviewed' | 'saved' | 'dismissed';

export interface MemoryFragment {
  id: string;
  category: MemoryFragmentCategory;
  title: string;
  description: string;
  reason: string;
  noteIds: string[];
  projectIds: string[];
  tags: string[];
  status: MemoryFragmentStatus;
  discoveredAt: string;
  updatedAt: string;
}

export interface MemoryFragmentStats {
  total: number;
  newCount: number;
  reviewed: number;
  saved: number;
  dismissed: number;
  byCategory: Record<MemoryFragmentCategory, number>;
}

export interface MemoryExplorationStep {
  label: string;
  count: number;
}

export interface MemoryExplorationResult {
  discovered: number;
  newCount: number;
  steps: MemoryExplorationStep[];
  exploredAt: string;
}


/* ------------------------------------------------ eagle vision */

export type EagleVisionMode = 'connections' | 'discoveries' | 'anomalies' | 'memories' | 'objectives';

export interface EagleItem {
  id: string;
  mode: EagleVisionMode;
  kind: string;
  title: string;
  subtitle?: string;
  description?: string;
  connections: string[];
  severity?: 'low' | 'medium' | 'high';
  noteId?: string;
  projectId?: string;
  memoryId?: string;
}


/* ------------------------------------------------ project universe */

export type ProjectElementStatus = 'implemented' | 'pending' | 'incomplete' | 'blocked';
export type ProjectGoalStatus = 'pending' | 'in_progress' | 'completed' | 'blocked';
export type ProjectRelationKind =
  | 'executes'
  | 'depends_on'
  | 'hosted_in'
  | 'connects_to'
  | 'protects'
  | 'uses'
  | 'documents'
  | 'part_of';

export interface ProjectElement {
  id: string;
  project_id: string;
  name: string;
  description: string;
  category: string;
  type: string;
  status: ProjectElementStatus;
  technologies: string[];
  tags: string[];
  note_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectElementRelation {
  source_id: string;
  target_id: string;
  kind: ProjectRelationKind;
  created_at: string;
}

export interface ProjectGoal {
  id: string;
  project_id: string;
  element_id: string | null;
  title: string;
  status: ProjectGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface ProjectUniverseStats {
  elements: number;
  implemented: number;
  pending: number;
  incomplete: number;
  blocked: number;
  isolated: number;
  incompleteDependencies: number;
  goalsTotal: number;
  goalsCompleted: number;
  progress: number;
}

export interface ProjectUniverseData {
  projectId: string;
  elements: ProjectElement[];
  relations: ProjectElementRelation[];
  goals: ProjectGoal[];
  stats: ProjectUniverseStats;
}
