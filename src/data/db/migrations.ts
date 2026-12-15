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
  {
    id: 10,
    name: 'memory_sequences',
    statements: [
      // A sequence is a curated path through real records. It never stores a
      // copy of a note or a project: only references and the events that
      // happened. Events are written by triggers below, so any code path that
      // changes the library leaves an honest trace.
      `CREATE TABLE IF NOT EXISTS memory_sequences (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL CHECK (category IN ('project', 'learning', 'discovery', 'infrastructure', 'personal')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
        started_at TEXT NOT NULL,
        last_activity_at TEXT NOT NULL,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS memory_sequences_category_idx ON memory_sequences(category, status, last_activity_at DESC)`,

      `CREATE TABLE IF NOT EXISTS memory_sequence_projects (
        sequence_id TEXT NOT NULL REFERENCES memory_sequences(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (sequence_id, project_id)
      )`,
      `CREATE INDEX IF NOT EXISTS memory_sequence_projects_project_idx ON memory_sequence_projects(project_id)`,

      `CREATE TABLE IF NOT EXISTS memory_sequence_elements (
        id TEXT PRIMARY KEY,
        sequence_id TEXT NOT NULL REFERENCES memory_sequences(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (sequence_id, entity_type, entity_id)
      )`,
      `CREATE INDEX IF NOT EXISTS memory_sequence_elements_sequence_idx ON memory_sequence_elements(sequence_id, created_at)`,

      `CREATE TABLE IF NOT EXISTS memory_events (
        id TEXT PRIMARY KEY,
        sequence_id TEXT REFERENCES memory_sequences(id) ON DELETE SET NULL,
        kind TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        occurred_at TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live', 'backfill', 'manual')),
        source_key TEXT UNIQUE,
        metadata TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS memory_events_occurred_idx ON memory_events(occurred_at ASC, id ASC)`,
      `CREATE INDEX IF NOT EXISTS memory_events_sequence_idx ON memory_events(sequence_id, occurred_at ASC)`,
      `CREATE INDEX IF NOT EXISTS memory_events_entity_idx ON memory_events(entity_type, entity_id)`,
      `CREATE INDEX IF NOT EXISTS memory_events_project_idx ON memory_events(project_id, occurred_at ASC)`,

      `CREATE TABLE IF NOT EXISTS memory_milestones (
        id TEXT PRIMARY KEY,
        sequence_id TEXT NOT NULL REFERENCES memory_sequences(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        occurred_at TEXT NOT NULL,
        source_event_id TEXT REFERENCES memory_events(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS memory_milestones_sequence_idx ON memory_milestones(sequence_id, occurred_at ASC)`,

      `CREATE TABLE IF NOT EXISTS animus_sync_runs (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL,
        previous_percent INTEGER NOT NULL DEFAULT 0,
        current_percent INTEGER NOT NULL DEFAULT 0,
        notes_analyzed INTEGER NOT NULL DEFAULT 0,
        projects_analyzed INTEGER NOT NULL DEFAULT 0,
        new_elements INTEGER NOT NULL DEFAULT 0,
        modified_elements INTEGER NOT NULL DEFAULT 0,
        removed_elements INTEGER NOT NULL DEFAULT 0,
        issues TEXT NOT NULL DEFAULT '[]',
        phases TEXT NOT NULL DEFAULT '[]',
        metrics TEXT NOT NULL DEFAULT '{}'
      )`,
      `CREATE INDEX IF NOT EXISTS animus_sync_runs_finished_idx ON animus_sync_runs(finished_at DESC)`,

      // Live history. These triggers are the only writers of automatic events:
      // no UI code needs to remember to log anything.
      `CREATE TRIGGER IF NOT EXISTS memory_note_created AFTER INSERT ON notes BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-note-created-' || NEW.id, 'note_created', 'note', NEW.id, NEW.title, 'Nota creada.', NEW.created_at, 'live', 'note:created:' || NEW.id, NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_note_updated AFTER UPDATE OF title, content, status ON notes
        WHEN OLD.title IS NOT NEW.title OR OLD.content IS NOT NEW.content OR OLD.status IS NOT NEW.status
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-note-updated-' || NEW.id || '-' || NEW.updated_at,
          CASE WHEN OLD.status IS NOT NEW.status THEN 'note_status' ELSE 'note_updated' END,
          'note', NEW.id, NEW.title,
          CASE WHEN OLD.status IS NOT NEW.status THEN 'Estado: ' || OLD.status || ' → ' || NEW.status ELSE 'Contenido actualizado.' END,
          NEW.updated_at, 'live', 'note:updated:' || NEW.id || ':' || NEW.updated_at,
          json_object('previousStatus', OLD.status, 'status', NEW.status),
          NEW.updated_at
        );
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_note_deleted AFTER DELETE ON notes BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-note-deleted-' || OLD.id, 'note_deleted', 'note', OLD.id, OLD.title, 'Nota eliminada.', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'live', 'note:deleted:' || OLD.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_project_created AFTER INSERT ON projects BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-project-created-' || NEW.id, 'project_created', 'project', NEW.id, NEW.id, NEW.name, 'Proyecto creado.', NEW.created_at, 'live', 'project:created:' || NEW.id, NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_project_updated AFTER UPDATE OF name, description, status, technologies, objectives, documentation ON projects
        WHEN OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.status IS NOT NEW.status
          OR OLD.technologies IS NOT NEW.technologies OR OLD.objectives IS NOT NEW.objectives OR OLD.documentation IS NOT NEW.documentation
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-project-updated-' || NEW.id || '-' || NEW.updated_at,
          CASE WHEN OLD.status IS NOT NEW.status THEN 'project_status' ELSE 'project_updated' END,
          'project', NEW.id, NEW.id, NEW.name,
          CASE WHEN OLD.status IS NOT NEW.status THEN 'Estado: ' || OLD.status || ' → ' || NEW.status ELSE 'Proyecto actualizado.' END,
          NEW.updated_at, 'live', 'project:updated:' || NEW.id || ':' || NEW.updated_at,
          json_object('previousStatus', OLD.status, 'status', NEW.status), NEW.updated_at
        );
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_project_deleted AFTER DELETE ON projects BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-project-deleted-' || OLD.id, 'project_deleted', 'project', OLD.id, NULL, OLD.name, 'Proyecto eliminado.', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'live', 'project:deleted:' || OLD.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_note_link_created AFTER INSERT ON note_links BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-note-link-' || CASE WHEN NEW.source_id < NEW.target_id THEN NEW.source_id || '-' || NEW.target_id ELSE NEW.target_id || '-' || NEW.source_id END,
          'relation_created', 'note', NEW.source_id,
          'Relación entre notas',
          (SELECT title FROM notes WHERE id = NEW.source_id) || ' ↔ ' || (SELECT title FROM notes WHERE id = NEW.target_id),
          NEW.created_at, 'live',
          'note-link:' || CASE WHEN NEW.source_id < NEW.target_id THEN NEW.source_id || ':' || NEW.target_id ELSE NEW.target_id || ':' || NEW.source_id END,
          json_object('sourceId', NEW.source_id, 'targetId', NEW.target_id, 'kind', NEW.kind), NEW.created_at
        );
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_project_note_linked AFTER INSERT ON project_notes BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-project-note-' || NEW.project_id || '-' || NEW.note_id, 'relation_created', 'project', NEW.project_id, NEW.project_id,
          (SELECT name FROM projects WHERE id = NEW.project_id),
          'Nota vinculada al proyecto: ' || (SELECT title FROM notes WHERE id = NEW.note_id),
          NEW.created_at, 'live', 'project-note:' || NEW.project_id || ':' || NEW.note_id,
          json_object('projectId', NEW.project_id, 'noteId', NEW.note_id), NEW.created_at
        );
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_concept_created AFTER INSERT ON concepts BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-concept-created-' || NEW.id, 'concept_created', 'concept', NEW.id, NEW.name, 'Concepto creado.', NEW.created_at, 'live', 'concept:created:' || NEW.id, NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_concept_updated AFTER UPDATE OF name, description, region ON concepts
        WHEN OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.region IS NOT NEW.region
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-concept-updated-' || NEW.id || '-' || NEW.updated_at, 'concept_updated', 'concept', NEW.id, NEW.name, 'Concepto actualizado.', NEW.updated_at, 'live', 'concept:updated:' || NEW.id || ':' || NEW.updated_at, NEW.updated_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_concept_note_linked AFTER INSERT ON concept_notes BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-concept-note-' || NEW.concept_id || '-' || NEW.note_id, 'concept_linked', 'concept', NEW.concept_id,
          (SELECT name FROM concepts WHERE id = NEW.concept_id),
          'Concepto vinculado a la nota: ' || (SELECT title FROM notes WHERE id = NEW.note_id),
          NEW.created_at, 'live', 'concept-note:' || NEW.concept_id || ':' || NEW.note_id,
          json_object('conceptId', NEW.concept_id, 'noteId', NEW.note_id), NEW.created_at
        );
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_concept_link_created AFTER INSERT ON concept_links BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-concept-link-' || CASE WHEN NEW.source_id < NEW.target_id THEN NEW.source_id || '-' || NEW.target_id ELSE NEW.target_id || '-' || NEW.source_id END,
          'relation_created', 'concept', NEW.source_id, 'Relación entre conceptos',
          (SELECT name FROM concepts WHERE id = NEW.source_id) || ' ↔ ' || (SELECT name FROM concepts WHERE id = NEW.target_id),
          NEW.created_at, 'live',
          'concept-link:' || CASE WHEN NEW.source_id < NEW.target_id THEN NEW.source_id || ':' || NEW.target_id ELSE NEW.target_id || ':' || NEW.source_id END,
          json_object('sourceId', NEW.source_id, 'targetId', NEW.target_id), NEW.created_at
        );
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_fragment_created AFTER INSERT ON memory_fragments BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-fragment-created-' || NEW.id, 'fragment_created', 'fragment', NEW.id, NEW.title, 'Memory Fragment creado.', NEW.discovered_at, 'live', 'fragment:created:' || NEW.id, NEW.discovered_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_fragment_status AFTER UPDATE OF status ON memory_fragments
        WHEN OLD.status IS NOT NEW.status
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-fragment-status-' || NEW.id || '-' || NEW.updated_at, 'fragment_status', 'fragment', NEW.id, NEW.title, 'Estado: ' || OLD.status || ' → ' || NEW.status, NEW.updated_at, 'live', 'fragment:status:' || NEW.id || ':' || NEW.updated_at, json_object('previousStatus', OLD.status, 'status', NEW.status), NEW.updated_at);
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_element_created AFTER INSERT ON project_elements BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-element-created-' || NEW.id, 'element_created', 'element', NEW.id, NEW.project_id, NEW.name, 'Elemento creado.', NEW.created_at, 'live', 'element:created:' || NEW.id, NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_element_updated AFTER UPDATE OF name, description, category, type, status ON project_elements
        WHEN OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.status IS NOT NEW.status
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-element-updated-' || NEW.id || '-' || NEW.updated_at, 'element_updated', 'element', NEW.id, NEW.project_id, NEW.name, 'Elemento actualizado.', NEW.updated_at, 'live', 'element:updated:' || NEW.id || ':' || NEW.updated_at, NEW.updated_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_element_relation_created AFTER INSERT ON project_element_relations BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-element-relation-' || NEW.source_id || '-' || NEW.target_id, 'element_relation', 'element', NEW.source_id,
          (SELECT project_id FROM project_elements WHERE id = NEW.source_id), 'Relación entre elementos',
          (SELECT name FROM project_elements WHERE id = NEW.source_id) || ' → ' || (SELECT name FROM project_elements WHERE id = NEW.target_id) || ' (' || NEW.kind || ')',
          NEW.created_at, 'live', 'element-relation:' || NEW.source_id || ':' || NEW.target_id,
          json_object('sourceId', NEW.source_id, 'targetId', NEW.target_id, 'kind', NEW.kind), NEW.created_at
        );
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_goal_created AFTER INSERT ON project_goals BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-goal-created-' || NEW.id, 'goal_created', 'goal', NEW.id, NEW.project_id, NEW.title, 'Objetivo creado.', NEW.created_at, 'live', 'goal:created:' || NEW.id, NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_goal_status AFTER UPDATE OF status ON project_goals
        WHEN OLD.status IS NOT NEW.status
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES (
          'mem-goal-status-' || NEW.id || '-' || NEW.updated_at,
          CASE WHEN NEW.status = 'completed' THEN 'goal_completed' ELSE 'project_updated' END,
          'goal', NEW.id, NEW.project_id, NEW.title, 'Estado: ' || OLD.status || ' → ' || NEW.status,
          NEW.updated_at, 'live', 'goal:status:' || NEW.id || ':' || NEW.updated_at,
          json_object('previousStatus', OLD.status, 'status', NEW.status), NEW.updated_at
        );
      END`,

      `CREATE TRIGGER IF NOT EXISTS memory_sequence_created AFTER INSERT ON memory_sequences BEGIN
        INSERT OR IGNORE INTO memory_events(id, sequence_id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-sequence-created-' || NEW.id, NEW.id, 'sequence_created', 'sequence', NEW.id, NEW.name, 'Secuencia creada.', NEW.created_at, 'live', 'sequence:created:' || NEW.id, NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_sequence_project_linked AFTER INSERT ON memory_sequence_projects BEGIN
        INSERT OR IGNORE INTO memory_events(id, sequence_id, kind, entity_type, entity_id, project_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-sequence-project-' || NEW.sequence_id || '-' || NEW.project_id, NEW.sequence_id, 'project_linked', 'project', NEW.project_id, NEW.project_id,
          (SELECT name FROM projects WHERE id = NEW.project_id), 'Proyecto vinculado a la secuencia.', NEW.created_at, 'live',
          'sequence-project:' || NEW.sequence_id || ':' || NEW.project_id,
          json_object('sequenceId', NEW.sequence_id, 'projectId', NEW.project_id), NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_sequence_element_linked AFTER INSERT ON memory_sequence_elements BEGIN
        INSERT OR IGNORE INTO memory_events(id, sequence_id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-sequence-element-' || NEW.id, NEW.sequence_id, 'element_linked', NEW.entity_type, NEW.entity_id, NEW.label, 'Elemento vinculado a la secuencia.', NEW.created_at, 'live',
          'sequence-element:' || NEW.sequence_id || ':' || NEW.entity_type || ':' || NEW.entity_id,
          json_object('sequenceId', NEW.sequence_id, 'entityType', NEW.entity_type, 'entityId', NEW.entity_id), NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_milestone_created AFTER INSERT ON memory_milestones BEGIN
        INSERT OR IGNORE INTO memory_events(id, sequence_id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-milestone-' || NEW.id, NEW.sequence_id, 'milestone', 'sequence', NEW.sequence_id, NEW.title, NEW.description, NEW.occurred_at, 'live', 'milestone:' || NEW.id, NEW.occurred_at);
      END`,

      // Keep the sequence activity date truthful: it is the latest event date.
      `CREATE TRIGGER IF NOT EXISTS memory_event_touch_sequence AFTER INSERT ON memory_events
        WHEN NEW.sequence_id IS NOT NULL
      BEGIN
        UPDATE memory_sequences
           SET last_activity_at = CASE WHEN last_activity_at > NEW.occurred_at THEN last_activity_at ELSE NEW.occurred_at END,
               updated_at = CASE WHEN updated_at > NEW.occurred_at THEN updated_at ELSE NEW.occurred_at END
         WHERE id = NEW.sequence_id;
      END`,
    ],
  },
  {
    id: 11,
    name: 'infrastructure_inventory',
    statements: [
      // Intelligent import: an import is a review session, not a write. Fichas
      // and relations only exist after the user accepts each proposal.
      `CREATE TABLE IF NOT EXISTS infra_imports (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'applied', 'cancelled')),
        files TEXT NOT NULL DEFAULT '[]',
        totals TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        decided_at TEXT,
        applied_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS infra_imports_created_idx ON infra_imports(created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS infra_import_items (
        id TEXT PRIMARY KEY,
        import_id TEXT NOT NULL REFERENCES infra_imports(id) ON DELETE CASCADE,
        section TEXT NOT NULL CHECK (section IN ('new', 'match', 'relation')),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
        title TEXT NOT NULL,
        payload TEXT NOT NULL DEFAULT '{}',
        match_asset_id TEXT,
        match_confidence REAL NOT NULL DEFAULT 0,
        match_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        decided_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS infra_import_items_import_idx ON infra_import_items(import_id, section, status)`,

      `CREATE TABLE IF NOT EXISTS infra_assets (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'server',
        name TEXT NOT NULL,
        name_normalized TEXT NOT NULL,
        hostname TEXT NOT NULL DEFAULT '',
        fqdn TEXT NOT NULL DEFAULT '',
        domain TEXT NOT NULL DEFAULT '',
        os TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'retired')),
        environment TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        metadata TEXT NOT NULL DEFAULT '{}',
        source TEXT NOT NULL DEFAULT 'manual',
        import_id TEXT REFERENCES infra_imports(id) ON DELETE SET NULL,
        merged_into TEXT REFERENCES infra_assets(id) ON DELETE SET NULL,
        merged_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS infra_assets_kind_idx ON infra_assets(kind, merged_into)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS infra_assets_unique_name
        ON infra_assets(kind, name_normalized) WHERE merged_into IS NULL`,

      `CREATE TABLE IF NOT EXISTS infra_identifiers (
        id TEXT PRIMARY KEY,
        asset_id TEXT NOT NULL REFERENCES infra_assets(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        value TEXT NOT NULL,
        normalized TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'import',
        created_at TEXT NOT NULL,
        UNIQUE (asset_id, kind, normalized)
      )`,
      `CREATE INDEX IF NOT EXISTS infra_identifiers_lookup ON infra_identifiers(kind, normalized)`,

      `CREATE TABLE IF NOT EXISTS infra_relations (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL REFERENCES infra_assets(id) ON DELETE CASCADE,
        target_id TEXT NOT NULL REFERENCES infra_assets(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'import',
        confidence REAL NOT NULL DEFAULT 0.5,
        status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'rejected')),
        evidence TEXT NOT NULL DEFAULT '',
        import_id TEXT REFERENCES infra_imports(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        decided_at TEXT,
        UNIQUE (source_id, target_id, kind)
      )`,
      `CREATE INDEX IF NOT EXISTS infra_relations_target_idx ON infra_relations(target_id)`,
      `CREATE INDEX IF NOT EXISTS infra_relations_status_idx ON infra_relations(status)`,

      `CREATE TABLE IF NOT EXISTS infra_asset_links (
        id TEXT PRIMARY KEY,
        asset_id TEXT NOT NULL REFERENCES infra_assets(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('note', 'project')),
        entity_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (asset_id, entity_type, entity_id)
      )`,

      // A merge stores the complete previous state. Undo restores those rows:
      // the merged ficha is never deleted, only marked, so its id keeps working.
      `CREATE TABLE IF NOT EXISTS infra_merges (
        id TEXT PRIMARY KEY,
        target_id TEXT NOT NULL,
        target_name TEXT NOT NULL DEFAULT '',
        merged_ids TEXT NOT NULL DEFAULT '[]',
        merged_names TEXT NOT NULL DEFAULT '[]',
        fields TEXT NOT NULL DEFAULT '{}',
        snapshot TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        undone_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS infra_merges_created_idx ON infra_merges(created_at DESC)`,

      // Provenance and history. These triggers are the only automatic writers,
      // so any code path that changes the inventory leaves an honest trace and
      // a repeated merge never writes the same event twice (UNIQUE source_key).
      `CREATE TRIGGER IF NOT EXISTS memory_asset_created AFTER INSERT ON infra_assets BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-asset-created-' || NEW.id, 'asset_created', 'asset', NEW.id, NEW.name,
          'Ficha de infraestructura creada (' || NEW.kind || ').', NEW.created_at, 'live',
          'asset:created:' || NEW.id, json_object('kind', NEW.kind, 'source', NEW.source), NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_asset_updated AFTER UPDATE OF name, hostname, fqdn, domain, os, description, status, tags ON infra_assets
        WHEN OLD.name IS NOT NEW.name OR OLD.hostname IS NOT NEW.hostname OR OLD.fqdn IS NOT NEW.fqdn
          OR OLD.domain IS NOT NEW.domain OR OLD.os IS NOT NEW.os OR OLD.description IS NOT NEW.description
          OR OLD.status IS NOT NEW.status OR OLD.tags IS NOT NEW.tags
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-asset-updated-' || NEW.id || '-' || NEW.updated_at, 'asset_updated', 'asset', NEW.id, NEW.name,
          'Ficha actualizada.', NEW.updated_at, 'live', 'asset:updated:' || NEW.id || ':' || NEW.updated_at, NEW.updated_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_asset_deleted AFTER DELETE ON infra_assets BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-asset-deleted-' || OLD.id, 'asset_deleted', 'asset', OLD.id, OLD.name,
          'Ficha eliminada.', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'live', 'asset:deleted:' || OLD.id,
          strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_infra_relation_created AFTER INSERT ON infra_relations BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-infra-relation-' || NEW.id, 'relation_created', 'asset', NEW.source_id,
          (SELECT name FROM infra_assets WHERE id = NEW.source_id),
          (SELECT name FROM infra_assets WHERE id = NEW.source_id) || ' → ' ||
          (SELECT name FROM infra_assets WHERE id = NEW.target_id) || ' (' || NEW.kind || ')',
          NEW.created_at, 'live', 'infra-relation:' || NEW.id,
          json_object('sourceId', NEW.source_id, 'targetId', NEW.target_id, 'kind', NEW.kind, 'status', NEW.status), NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_infra_relation_status AFTER UPDATE OF status ON infra_relations
        WHEN OLD.status IS NOT NEW.status
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-infra-relation-status-' || NEW.id || '-' || COALESCE(NEW.decided_at, NEW.created_at), 'relation_status', 'asset', NEW.source_id,
          (SELECT name FROM infra_assets WHERE id = NEW.source_id),
          'Relación ' || NEW.kind || ': ' || OLD.status || ' → ' || NEW.status,
          COALESCE(NEW.decided_at, NEW.created_at), 'live', 'infra-relation-status:' || NEW.id || ':' || NEW.status,
          json_object('previousStatus', OLD.status, 'status', NEW.status), COALESCE(NEW.decided_at, NEW.created_at));
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_infra_merge_created AFTER INSERT ON infra_merges BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, metadata, created_at)
        VALUES ('mem-infra-merge-' || NEW.id, 'asset_merged', 'asset', NEW.target_id, NEW.target_name,
          'Fichas fusionadas: ' || NEW.merged_names, NEW.created_at, 'live', 'infra-merge:' || NEW.id,
          json_object('mergedIds', NEW.merged_ids, 'fields', NEW.fields), NEW.created_at);
      END`,
      `CREATE TRIGGER IF NOT EXISTS memory_infra_merge_undone AFTER UPDATE OF undone_at ON infra_merges
        WHEN OLD.undone_at IS NULL AND NEW.undone_at IS NOT NULL
      BEGIN
        INSERT OR IGNORE INTO memory_events(id, kind, entity_type, entity_id, title, detail, occurred_at, source, source_key, created_at)
        VALUES ('mem-infra-merge-undone-' || NEW.id, 'merge_undone', 'asset', NEW.target_id, NEW.target_name,
          'Fusión deshecha.', NEW.undone_at, 'live', 'infra-merge-undone:' || NEW.id, NEW.undone_at);
      END`,
    ],
  },
];
