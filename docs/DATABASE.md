# Data model

SQLite, one file (`data/nexus.db`), WAL mode, `foreign_keys = ON`, FTS5 for search.
Migrations are forward-only and live in `src/data/db/migrations.ts` — the single source of truth
for the schema (imported by the app, the service and the tests).

## Tables

### Content

| Table | Purpose | Notes |
| --- | --- | --- |
| `folders` | folder tree | `parent_id` self-reference, `ON DELETE CASCADE`, unique name per parent (case-insensitive), `is_system` protects Inbox / Knowledge Base |
| `notes` | Markdown notes | `status` ∈ active/archived, `is_favorite`, `word_count`, `tag_string` (denormalised for the FTS trigger) |
| `tags` | tag names | `name` unique, case-insensitive |
| `note_tags` | note ↔ tag | composite PK, cascade both ways |
| `note_links` | derived from `[[links]]` | `source_id`, `target_id`, resolved to ids, cascade |
| `projects` | project documentation | `status` ∈ planning/in_progress/on_hold/completed/archived, `technologies` JSON array, `objectives`, `documentation` Markdown |
| `project_notes` | project ↔ note | composite PK |
| `resources` | external references | `url_normalized` unique → duplicate detection (scheme forced to https, `www.` stripped, tracking parameters removed) |
| `resource_notes` | resource ↔ note | composite PK |
| `resource_tags` | resource ↔ tag | composite PK |
| `snippets` | Tech Vault | `category`, `kind`, `language`, `code`, `tag_string` |
| `snippet_tags` | snippet ↔ tag | composite PK |
| `note_snippets` | note ↔ snippet | composite PK |
| `attachments` | file metadata | bytes live in `data/files/`; `stored_name` is server-generated |
| `templates` | note templates | `is_system` marks the ten built-ins |

### System

| Table | Purpose |
| --- | --- |
| `activity_log` | recent actions; trimmed to 500 rows |
| `settings` | JSON key/value (UI settings, backup schedule, sealed AI config) |
| `schema_migrations` | applied migration ids |
| `search_index` | FTS5 virtual table: `kind UNINDEXED, entity_id UNINDEXED, title, body, tags`, `unicode61 remove_diacritics 2` |

### AI

| Table | Purpose |
| --- | --- |
| `ai_conversations`, `ai_messages` | chat history, provider/model per answer |
| `ai_sources` | citations attached to an answer: note id, title, excerpt, score |
| `note_chunks` | RAG chunks with JSON embedding, model name, unique `(note_id, chunk_index)` |

### Animus & companion (migration 7)

| Table | Purpose |
| --- | --- |
| `animus_state` | single row (`id = 1`): `high_water` percentage and the timestamp of its last rise |
| `animus_milestones` | one row per unlocked threshold (`key` PK, `percent`, `unlocked_at`, `notified_at`); `INSERT OR IGNORE` makes each milestone unique |
| `companion_messages` | companion transcript: role, kind (chat/greeting/milestone/system), provider, model, `sources` JSON with the note citations; trimmed to the newest 200 rows |

The companion configuration is JSON in `settings` → `companion.config`; the Animus
objectives are JSON in `settings` → `animus.goals`. Neither table touches existing
ones, so an older database migrates in place and an older backup restores cleanly.

## Integrity rules

- Every relation is a real foreign key; `PRAGMA foreign_key_check` runs in the integrity report.
- Deleting a note removes its tags links, note links, chunks, conversations references and
  attachments metadata (files are deleted through the API before the row).
- Deleting a folder moves its notes to "no folder" instead of deleting them.
- `folders.reparent()` refuses cycles; `folders.remove()` refuses system folders.
- Tag names are normalised to lower case; orphan tags are removed after every tag write.

## Indexes

`notes(folder_id)`, `notes(updated_at DESC)`, `notes(status)`, `note_tags(tag_id)`,
`note_links(target_id)`, `activity_log(created_at DESC)`, `ai_messages(conversation_id, created_at)`,
`ai_sources(message_id)`, `note_chunks(note_id)`, plus unique indexes for folder names, resource
URLs and chunk positions.

## Triggers

`search_index` is maintained by triggers for `notes`, `projects`, `resources`, `snippets`, `tags`
and `folders` (insert/update/delete). The UI never needs to call an indexer for normal writes.
`POST /api/maintenance/rebuild` recreates the whole index and rewrites the Markdown mirror.

## Portable copy

Every note is also written to `data/notes/<id>.md` with YAML front matter (id, title, folder,
tags, status, timestamps). `data/exports/<timestamp>/` contains `notes/*.md`, `library.json`
(all tables) and `files/`, so the library stays readable without NEXUS.

## Migración 8 — Memory Fragments

Tabla `memory_fragments`:

- id (TEXT, PK)
- category (echo|discovery|connection|incomplete|project|milestone)
- title, description, reason
- note_ids, project_ids, tags (JSON, referencias; no duplica contenido)
- status (new|reviewed|saved|dismissed)
- discovered_at, updated_at

Índices: `memory_fragments(status, discovered_at DESC)`, `memory_fragments(category)`.
