/**
 * SQL migrations. This module is the single source of truth for the schema and
 * is imported by the browser client (bootstrap), the Node API and the tests.
 * SQLite is the only store: no server, no account, no telemetry.
 *
 * The FTS5 index is maintained by triggers, so it can never drift from the
 * data. `rebuildSearchIndex()` exists for repair after a manual file restore.
 */

export interface Migration {
  id: number;
  name: string;
  statements: string[];
}

export const migrations: Migration[] = [
  {
    id: 1,
    name: 'core_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
        is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS folders_unique_name
        ON folders(IFNULL(parent_id, ''), name COLLATE NOCASE)`,

      `CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
        is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
        word_count INTEGER NOT NULL DEFAULT 0,
        tag_string TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS notes_folder_idx ON notes(folder_id)`,
      `CREATE INDEX IF NOT EXISTS notes_updated_idx ON notes(updated_at DESC)`,
      `CREATE INDEX IF NOT EXISTS notes_status_idx ON notes(status)`,

      `CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        color TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS note_tags (
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (note_id, tag_id)
      )`,
      `CREATE INDEX IF NOT EXISTS note_tags_tag_idx ON note_tags(tag_id)`,

      `CREATE TABLE IF NOT EXISTS note_links (
        source_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        target_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (source_id, target_id)
      )`,
      `CREATE INDEX IF NOT EXISTS note_links_target_idx ON note_links(target_id)`,

      `CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'planning'
          CHECK (status IN ('planning', 'in_progress', 'on_hold', 'completed', 'archived')),
        technologies TEXT NOT NULL DEFAULT '[]',
        objectives TEXT NOT NULL DEFAULT '',
        documentation TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS project_notes (
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (project_id, note_id)
      )`,

      `CREATE TABLE IF NOT EXISTS resources (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        url_normalized TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'reference',
        tag_string TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS resource_notes (
        resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (resource_id, note_id)
      )`,

      `CREATE TABLE IF NOT EXISTS snippets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT 'bash',
        category TEXT NOT NULL DEFAULT 'other',
        kind TEXT NOT NULL DEFAULT 'snippet',
        code TEXT NOT NULL DEFAULT '',
        tag_string TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS snippet_tags (
        snippet_id TEXT NOT NULL REFERENCES snippets(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (snippet_id, tag_id)
      )`,

      `CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        note_id TEXT REFERENCES notes(id) ON DELETE SET NULL,
        filename TEXT NOT NULL,
        stored_name TEXT NOT NULL UNIQUE,
        mime TEXT NOT NULL DEFAULT 'application/octet-stream',
        size INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'file-text',
        content TEXT NOT NULL DEFAULT '',
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS activity_log (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        action TEXT NOT NULL,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS activity_created_idx ON activity_log(created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS ai_conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT 'Nueva conversación',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        provider TEXT,
        model TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS ai_messages_conversation_idx ON ai_messages(conversation_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS ai_sources (
        id TEXT PRIMARY KEY,
        message_id TEXT NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        excerpt TEXT NOT NULL DEFAULT '',
        score REAL NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX IF NOT EXISTS ai_sources_message_idx ON ai_sources(message_id)`,

      `CREATE TABLE IF NOT EXISTS note_chunks (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        text TEXT NOT NULL,
        embedding TEXT,
        model TEXT,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS note_chunks_note_idx ON note_chunks(note_id)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS note_chunks_unique ON note_chunks(note_id, chunk_index)`,

      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    id: 2,
    name: 'search_index',
    statements: [
      `CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
        kind UNINDEXED,
        entity_id UNINDEXED,
        title,
        body,
        tags,
        tokenize = 'unicode61 remove_diacritics 2'
      )`,

      `CREATE TRIGGER IF NOT EXISTS notes_search_insert AFTER INSERT ON notes BEGIN
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('note', new.id, new.title, new.content, new.tag_string);
      END`,
      `CREATE TRIGGER IF NOT EXISTS notes_search_update AFTER UPDATE ON notes BEGIN
        DELETE FROM search_index WHERE kind = 'note' AND entity_id = new.id;
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('note', new.id, new.title, new.content, new.tag_string);
      END`,
      `CREATE TRIGGER IF NOT EXISTS notes_search_delete AFTER DELETE ON notes BEGIN
        DELETE FROM search_index WHERE kind = 'note' AND entity_id = old.id;
      END`,

      `CREATE TRIGGER IF NOT EXISTS projects_search_insert AFTER INSERT ON projects BEGIN
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('project', new.id, new.name, new.description || ' ' || new.objectives || ' ' || new.documentation, new.technologies);
      END`,
      `CREATE TRIGGER IF NOT EXISTS projects_search_update AFTER UPDATE ON projects BEGIN
        DELETE FROM search_index WHERE kind = 'project' AND entity_id = new.id;
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('project', new.id, new.name, new.description || ' ' || new.objectives || ' ' || new.documentation, new.technologies);
      END`,
      `CREATE TRIGGER IF NOT EXISTS projects_search_delete AFTER DELETE ON projects BEGIN
        DELETE FROM search_index WHERE kind = 'project' AND entity_id = old.id;
      END`,

      `CREATE TRIGGER IF NOT EXISTS resources_search_insert AFTER INSERT ON resources BEGIN
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('resource', new.id, new.title, new.description || ' ' || new.url, new.tag_string);
      END`,
      `CREATE TRIGGER IF NOT EXISTS resources_search_update AFTER UPDATE ON resources BEGIN
        DELETE FROM search_index WHERE kind = 'resource' AND entity_id = new.id;
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('resource', new.id, new.title, new.description || ' ' || new.url, new.tag_string);
      END`,
      `CREATE TRIGGER IF NOT EXISTS resources_search_delete AFTER DELETE ON resources BEGIN
        DELETE FROM search_index WHERE kind = 'resource' AND entity_id = old.id;
      END`,

      `CREATE TRIGGER IF NOT EXISTS snippets_search_insert AFTER INSERT ON snippets BEGIN
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('snippet', new.id, new.name, new.description || ' ' || new.code || ' ' || new.language || ' ' || new.category, new.tag_string);
      END`,
      `CREATE TRIGGER IF NOT EXISTS snippets_search_update AFTER UPDATE ON snippets BEGIN
        DELETE FROM search_index WHERE kind = 'snippet' AND entity_id = new.id;
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('snippet', new.id, new.name, new.description || ' ' || new.code || ' ' || new.language || ' ' || new.category, new.tag_string);
      END`,
      `CREATE TRIGGER IF NOT EXISTS snippets_search_delete AFTER DELETE ON snippets BEGIN
        DELETE FROM search_index WHERE kind = 'snippet' AND entity_id = old.id;
      END`,

      `CREATE TRIGGER IF NOT EXISTS tags_search_insert AFTER INSERT ON tags BEGIN
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('tag', new.id, new.name, '', '');
      END`,
      `CREATE TRIGGER IF NOT EXISTS tags_search_delete AFTER DELETE ON tags BEGIN
        DELETE FROM search_index WHERE kind = 'tag' AND entity_id = old.id;
      END`,

      `CREATE TRIGGER IF NOT EXISTS folders_search_insert AFTER INSERT ON folders BEGIN
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('folder', new.id, new.name, '', '');
      END`,
      `CREATE TRIGGER IF NOT EXISTS folders_search_update AFTER UPDATE ON folders BEGIN
        DELETE FROM search_index WHERE kind = 'folder' AND entity_id = new.id;
        INSERT INTO search_index(kind, entity_id, title, body, tags)
        VALUES ('folder', new.id, new.name, '', '');
      END`,
      `CREATE TRIGGER IF NOT EXISTS folders_search_delete AFTER DELETE ON folders BEGIN
        DELETE FROM search_index WHERE kind = 'folder' AND entity_id = old.id;
      END`,
    ],
  },
  {
    id: 3,
    name: 'resource_tags',
    statements: [
      `CREATE TABLE IF NOT EXISTS resource_tags (
        resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (resource_id, tag_id)
      )`,
      `CREATE INDEX IF NOT EXISTS resource_tags_tag_idx ON resource_tags(tag_id)`,
    ],
  },
  {
    id: 4,
    name: 'note_snippets',
    statements: [
      `CREATE TABLE IF NOT EXISTS note_snippets (
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        snippet_id TEXT NOT NULL REFERENCES snippets(id) ON DELETE CASCADE,
        PRIMARY KEY (note_id, snippet_id)
      )`,
      `CREATE INDEX IF NOT EXISTS note_snippets_snippet_idx ON note_snippets(snippet_id)`,
    ],
  },
  {
    id: 5,
    name: 'knowledge_universe',
    statements: [
      // How a note link was made: a wiki link in the text, a manual link from
      // the Universe, or a link the user approved from an AI suggestion.
      `ALTER TABLE note_links ADD COLUMN kind TEXT NOT NULL DEFAULT 'wiki'`,

      `CREATE TABLE IF NOT EXISTS concepts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL DEFAULT 'general',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS concept_notes (
        concept_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (concept_id, note_id)
      )`,
      `CREATE INDEX IF NOT EXISTS concept_notes_note_idx ON concept_notes(note_id)`,
      `CREATE TABLE IF NOT EXISTS concept_links (
        source_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
        target_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (source_id, target_id)
      )`,
      `CREATE INDEX IF NOT EXISTS concept_links_target_idx ON concept_links(target_id)`,

      // AI link suggestions are stored as pending proposals. A row here never
      // creates a note link: only `acceptSuggestion` does that.
      `CREATE TABLE IF NOT EXISTS link_suggestions (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        target_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        score REAL NOT NULL DEFAULT 0,
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed')),
        created_at TEXT NOT NULL,
        decided_at TEXT,
        UNIQUE (source_id, target_id)
      )`,
      `CREATE INDEX IF NOT EXISTS link_suggestions_status_idx ON link_suggestions(status, score DESC)`,
    ],
  },
  {
    id: 6,
    name: 'spanish_system_folders',
    statements: [
      // The interface is Spanish now. Rename the two system folders on libraries
      // created before this change; user folders keep their own names.
      `UPDATE folders SET name = 'Bandeja de entrada' WHERE id = 'folder-inbox' AND name = 'Inbox'`,
      `UPDATE folders SET name = 'Base de conocimiento' WHERE id = 'folder-knowledge' AND name = 'Knowledge Base'`,
    ],
  },
  {
    id: 7,
    name: 'animus_companion',
    statements: [
      // Animus synchronisation: the high-water mark keeps the global percentage
      // from falling when a note is archived or deleted, and the milestone rows
      // are written once, so a threshold is never announced twice.
      `CREATE TABLE IF NOT EXISTS animus_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        high_water INTEGER NOT NULL DEFAULT 0 CHECK (high_water BETWEEN 0 AND 100),
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS animus_milestones (
        key TEXT PRIMARY KEY,
        percent INTEGER NOT NULL,
        unlocked_at TEXT NOT NULL,
        notified_at TEXT
      )`,

      // The companion keeps its own transcript. Citations are stored with the
      // message so an old answer still shows which notes it used.
      `CREATE TABLE IF NOT EXISTS companion_messages (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'chat',
        provider TEXT,
        model TEXT,
        sources TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS companion_messages_created_idx ON companion_messages(created_at)`,
    ],
  },
  {
    id: 8,
    name: 'memory_fragments',
    statements: [
      `CREATE TABLE IF NOT EXISTS memory_fragments (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK (category IN ('echo', 'discovery', 'connection', 'incomplete', 'project', 'milestone')),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        note_ids TEXT NOT NULL DEFAULT '[]',
        project_ids TEXT NOT NULL DEFAULT '[]',
        tags TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'saved', 'dismissed')),
        discovered_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS memory_fragments_status_idx ON memory_fragments(status, discovered_at DESC)`,
      `CREATE INDEX IF NOT EXISTS memory_fragments_category_idx ON memory_fragments(category)`,
    ],
  },
  {
    id: 9,
    name: 'project_universe',
    statements: [
      `CREATE TABLE IF NOT EXISTS project_elements (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('implemented', 'pending', 'incomplete', 'blocked')),
        technologies TEXT NOT NULL DEFAULT '[]',
        tags TEXT NOT NULL DEFAULT '[]',
        note_id TEXT REFERENCES notes(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS project_elements_project_idx ON project_elements(project_id)`,
      `CREATE INDEX IF NOT EXISTS project_elements_status_idx ON project_elements(status)`,

      `CREATE TABLE IF NOT EXISTS project_element_relations (
        source_id TEXT NOT NULL REFERENCES project_elements(id) ON DELETE CASCADE,
        target_id TEXT NOT NULL REFERENCES project_elements(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('executes', 'depends_on', 'hosted_in', 'connects_to', 'protects', 'uses', 'documents', 'part_of')),
        created_at TEXT NOT NULL,
        PRIMARY KEY (source_id, target_id)
      )`,
      `CREATE INDEX IF NOT EXISTS project_element_relations_target_idx ON project_element_relations(target_id)`,

      `CREATE TABLE IF NOT EXISTS project_goals (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        element_id TEXT REFERENCES project_elements(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'in_progress', 'completed', 'blocked')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS project_goals_project_idx ON project_goals(project_id)`,
      `CREATE INDEX IF NOT EXISTS project_goals_element_idx ON project_goals(element_id)`,
    ],
  },
];
