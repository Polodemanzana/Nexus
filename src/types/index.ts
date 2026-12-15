/**
 * NEXUS domain types. These are the contracts between UI, repositories and the
 * local API. Timestamps are ISO-8601 strings (UTC) stored as TEXT in SQLite.
 */

export type NoteStatus = 'active' | 'archived';
export type ProjectStatus = 'planning' | 'in_progress' | 'on_hold' | 'completed' | 'archived';
export type CaptureType = 'idea' | 'note' | 'command' | 'link' | 'task' | 'observation';
export type AiRole = 'user' | 'assistant' | 'system';
export type EntityKind = 'note' | 'project' | 'resource' | 'snippet' | 'tag' | 'folder' | 'asset';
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
  kind: 'link' | 'tag' | 'project' | 'resource' | 'snippet' | 'folder' | 'infra';
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/* ---------------------------------------------------------- knowledge universe */

export type UniverseNodeKind = 'note' | 'project' | 'resource' | 'snippet' | 'concept' | 'asset';
export type UniverseEdgeKind =
  | 'link'
  | 'manual'
  | 'ai'
  | 'project'
  | 'resource'
  | 'snippet'
  | 'concept'
  | 'infra'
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
export type AnimusCategoryId =
  | 'knowledge'
  | 'exploration'
  | 'connections'
  | 'projects'
  | 'mastery'
  | 'sequences';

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
  /** Current synchronisation: computed from the rows that exist right now. */
  percent: number;
  /** The same live calculation, kept for compatibility with older clients. */
  computed: number;
  /** Last real analysis, or the last time the computed value changed. */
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
    memoryFragments: number;
    memoryEvents: number;
    sequences: number;
    infraAssets: number;
    infraRelations: number;
  };
  lastSync: AnimusSyncRun | null;
}

export interface AnimusSyncPhase {
  key: string;
  label: string;
  count: number;
}

export interface AnimusSyncRun {
  id: string;
  startedAt: string;
  finishedAt: string;
  previousPercent: number;
  currentPercent: number;
  notesAnalyzed: number;
  projectsAnalyzed: number;
  newElements: number;
  modifiedElements: number;
  removedElements: number;
  issues: string[];
  phases: AnimusSyncPhase[];
  metrics: Record<string, number>;
}

export interface AnimusSyncResult {
  run: AnimusSyncRun;
  snapshot: AnimusSnapshot;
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

/* ------------------------------------------------ memory sequences */

export type MemorySequenceCategory = 'project' | 'learning' | 'discovery' | 'infrastructure' | 'personal';
export type MemorySequenceStatus = 'active' | 'completed' | 'archived';
export type MemoryEventKind =
  | 'note_created'
  | 'note_updated'
  | 'note_status'
  | 'note_deleted'
  | 'project_created'
  | 'project_updated'
  | 'project_status'
  | 'project_deleted'
  | 'relation_created'
  | 'relation_status'
  | 'asset_created'
  | 'asset_updated'
  | 'asset_deleted'
  | 'asset_merged'
  | 'merge_undone'
  | 'concept_created'
  | 'concept_updated'
  | 'concept_linked'
  | 'fragment_created'
  | 'fragment_status'
  | 'element_created'
  | 'element_updated'
  | 'element_relation'
  | 'goal_created'
  | 'goal_completed'
  | 'sequence_created'
  | 'sequence_updated'
  | 'project_linked'
  | 'element_linked'
  | 'milestone';

export type MemoryEventEntityType =
  | 'note'
  | 'project'
  | 'concept'
  | 'snippet'
  | 'resource'
  | 'fragment'
  | 'element'
  | 'goal'
  | 'sequence'
  | 'asset';

export interface MemorySequence {
  id: string;
  name: string;
  description: string;
  category: MemorySequenceCategory;
  status: MemorySequenceStatus;
  startedAt: string;
  lastActivityAt: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  projectIds: string[];
  eventCount: number;
  milestoneCount: number;
  fragmentCount: number;
  elementCount: number;
}

export interface MemorySequenceProject {
  projectId: string;
  name: string;
  status: ProjectStatus;
}

export interface MemorySequenceElement {
  id: string;
  sequenceId: string;
  entityType: MemoryEventEntityType;
  entityId: string;
  label: string;
  createdAt: string;
}

export interface MemoryEvent {
  id: string;
  sequenceId: string | null;
  kind: MemoryEventKind;
  entityType: MemoryEventEntityType;
  entityId: string;
  projectId: string | null;
  title: string;
  detail: string;
  occurredAt: string;
  source: 'live' | 'backfill' | 'manual';
  sourceKey: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  relatedEventIds: string[];
}

export interface MemoryMilestone {
  id: string;
  sequenceId: string;
  title: string;
  description: string;
  occurredAt: string;
  sourceEventId: string | null;
  createdAt: string;
}

export interface MemorySequenceDetail {
  sequence: MemorySequence;
  projects: MemorySequenceProject[];
  elements: MemorySequenceElement[];
  events: MemoryEvent[];
  milestones: MemoryMilestone[];
  stats: {
    events: number;
    linkedProjects: number;
    linkedElements: number;
    fragments: number;
    milestones: number;
    backfilledEvents: number;
  };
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

/* ------------------------------------------------ infrastructure inventory */

export type InfraAssetKind =
  | 'server'
  | 'vm'
  | 'workstation'
  | 'device'
  | 'domain'
  | 'network'
  | 'operating_system'
  | 'application'
  | 'service'
  | 'database'
  | 'agent'
  | 'tool'
  | 'user'
  | 'group'
  | 'other';

export type InfraAssetStatus = 'active' | 'inactive' | 'retired';

export type InfraIdentifierKind =
  | 'name'
  | 'hostname'
  | 'fqdn'
  | 'domain'
  | 'ipv4'
  | 'ipv6'
  | 'username'
  | 'service';

export type InfraRelationKind =
  | 'monitors'
  | 'installed_on'
  | 'hosts'
  | 'runs'
  | 'depends_on'
  | 'member_of'
  | 'belongs_to_network'
  | 'manages'
  | 'uses'
  | 'protects'
  | 'part_of';

export type InfraRelationStatus = 'proposed' | 'confirmed' | 'rejected';

export interface InfraMention {
  name: string;
  kind: InfraAssetKind;
  relation: InfraRelationKind;
  direction: 'from_host' | 'to_host';
  confidence: number;
  evidence: string;
}

export interface InfraIdentifier {
  id: string;
  asset_id: string;
  kind: InfraIdentifierKind;
  value: string;
  normalized: string;
  source: string;
  created_at: string;
}

export interface InfraRelationDraft {
  key: string;
  hostKey: string;
  hostName: string;
  hostKind: InfraAssetKind;
  targetName: string;
  targetKind: InfraAssetKind;
  kind: InfraRelationKind;
  direction: 'from_host' | 'to_host';
  confidence: number;
  evidence: string;
}

export interface InfraAsset {
  id: string;
  kind: InfraAssetKind;
  name: string;
  name_normalized: string;
  hostname: string;
  fqdn: string;
  domain: string;
  os: string;
  description: string;
  status: InfraAssetStatus;
  environment: string;
  tags: string[];
  metadata: Record<string, unknown>;
  source: string;
  import_id: string | null;
  merged_into: string | null;
  merged_at: string | null;
  created_at: string;
  updated_at: string;
  identifier_count?: number;
  relation_count?: number;
}

export interface InfraAssetLink {
  id: string;
  asset_id: string;
  entity_type: 'note' | 'project';
  entity_id: string;
  created_at: string;
  title?: string;
}

export interface InfraRelation {
  id: string;
  source_id: string;
  target_id: string;
  source_name: string;
  source_kind: InfraAssetKind;
  target_name: string;
  target_kind: InfraAssetKind;
  kind: InfraRelationKind;
  source: string;
  confidence: number;
  status: InfraRelationStatus;
  evidence: string;
  created_at: string;
  decided_at: string | null;
}

export interface InfraAssetDetail {
  asset: InfraAsset;
  identifiers: InfraIdentifier[];
  relations: InfraRelation[];
  links: InfraAssetLink[];
  mergedFrom: { id: string; name: string }[];
}

/** Result of comparing a candidate with the stored fichas. */
export interface InfraMatch {
  assetId: string;
  name: string;
  kind: InfraAssetKind;
  confidence: number;
  reasons: string[];
}

export interface InfraCandidateMatch extends InfraMatch {
  candidateKey: string;
  candidateName: string;
  reasons: string[];
}

export type InfraImportSection = 'new' | 'match' | 'relation';
export type InfraImportItemStatus = 'pending' | 'accepted' | 'rejected';
export type InfraImportStatus = 'review' | 'applied' | 'cancelled';

export interface InfraImportItem {
  id: string;
  import_id: string;
  section: InfraImportSection;
  status: InfraImportItemStatus;
  title: string;
  payload: Record<string, unknown>;
  match_asset_id: string | null;
  match_confidence: number;
  match_reason: string;
  created_at: string;
  decided_at: string | null;
}

export interface InfraImportSession {
  id: string;
  status: InfraImportStatus;
  files: { name: string; size: number }[];
  totals: { files: number; candidates: number; identifiers: number; relations: number };
  created_at: string;
  decided_at: string | null;
  applied_at: string | null;
  items: InfraImportItem[];
}

export interface InfraImportSummary {
  id: string;
  status: InfraImportStatus;
  files: { name: string; size: number }[];
  totals: Record<string, number>;
  created_at: string;
  applied_at: string | null;
  pending: number;
  accepted: number;
  rejected: number;
}

export interface InfraMergeRecord {
  id: string;
  target_id: string;
  target_name: string;
  merged_ids: string[];
  merged_names: string[];
  fields: Record<string, string>;
  created_at: string;
  undone_at: string | null;
}

export interface InfraOverview {
  assets: number;
  relations: number;
  confirmed: number;
  proposed: number;
  pendingImports: number;
  merges: InfraMergeRecord[];
  byKind: { kind: InfraAssetKind; count: number }[];
}
