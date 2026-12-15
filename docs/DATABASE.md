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

### Infrastructure (migration 11)

| Table | Purpose |
| --- | --- |
| `infra_imports` | review session for one import: status (`review`/`applied`/`cancelled`), files, totals |
| `infra_import_items` | one proposal: section (`new`/`match`/`relation`), status, JSON payload, match id/confidence/reason |
| `infra_assets` | ficha: kind, normalised name, hostname, FQDN, domain, OS, tags, provenance, `merged_into` |
| `infra_identifiers` | comparable values (name, hostname, fqdn, domain, ipv4, ipv6); unique per ficha |
| `infra_relations` | source, target, kind, source of the data, confidence, status, evidence; unique triple |
| `infra_asset_links` | ficha ↔ note / project |
| `infra_merges` | merge history plus the reversible snapshot of every affected row |

### Animus & companion (migrations 7 and 10)

| Table | Purpose |
| --- | --- |
| `animus_state` | legacy single row (`id = 1`); the displayed percentage is computed live and no longer reads `high_water` |
| `animus_milestones` | one row per unlocked threshold (`key` PK, `percent`, `unlocked_at`, `notified_at`); `INSERT OR IGNORE` makes each milestone unique |
| `animus_sync_runs` | one row per Synchronize: previous/current percentage, notes and projects analysed, new/modified/removed elements, issues, phases and metrics |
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

## Migración 10 — Memory Sequences

Tablas aditivas:

- `memory_sequences`: id, name, description, category, status, started_at,
  last_activity_at, archived_at, created_at, updated_at.
- `memory_sequence_projects`: vínculo secuencia ↔ proyecto (PK compuesta).
- `memory_sequence_elements`: referencias a notas, conceptos, fragmentos, elementos,
  objetivos o proyectos; no copia contenido.
- `memory_events`: acontecimientos reales con `kind`, `entity_type`, `entity_id`,
  `project_id`, título, detalle, `occurred_at`, `source` (live/backfill/manual),
  `source_key` único y `metadata` JSON.
- `memory_milestones`: hitos manuales de una secuencia, con `occurred_at` y
  `source_event_id` opcional.
- `animus_sync_runs`: historial de Synchronize, independiente del porcentaje actual.

Los triggers de SQLite registran eventos al crear o modificar notas, proyectos,
relaciones, conceptos, fragmentos, elementos y objetivos. `backfill()` solo importa
fechas ya almacenadas y las marca `source = 'backfill'`; no inventa historial anterior
a la migración.

## Migración 11 — Infraestructura

Tablas aditivas: `infra_imports`, `infra_import_items`, `infra_assets`,
`infra_identifiers`, `infra_relations`, `infra_asset_links` e `infra_merges`.

- Un índice único parcial (`kind, name_normalized WHERE merged_into IS NULL`) impide
dos fichas activas con el mismo nombre y tipo sin bloquear el historial de fusiones.
- `infra_identifiers(kind, normalized)` es el índice de comparación de duplicados.
- `infra_relations` es única por `(source_id, target_id, kind)`, así que reapuntar una
fusión no puede crear duplicados.
- Los triggers `memory_asset_*`, `memory_infra_relation_*` e `memory_infra_merge_*`
escriben eventos con `source_key` único: repetir una operación no duplica historial.
- `infra_merges.snapshot` guarda las filas completas anteriores a una fusión y
`undoMerge()` las restaura en una transacción.

Detalle funcional en `docs/INFRASTRUCTURE.md`.
