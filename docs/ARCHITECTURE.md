# NEXUS architecture

## 1. Shape of the system

```
┌──────────────────────────────┐        ┌───────────────────────────────┐
│  React UI (TypeScript)       │        │  Local service (Node)         │
│  pages / components / hooks  │  HTTP  │  server/index.ts              │
│                              │───────▶│  SQL, files, backups, AI/RAG  │
│  data layer (repositories)   │  JSON  │  node:sqlite (WAL, FTS5)      │
└──────────────────────────────┘        └───────────────────────────────┘
                                                   │
                                       data/ (db, files, notes, backups)
```

The UI never embeds SQL in a component. Components call hooks, hooks call repositories,
repositories speak to a `DbClient`. That port has exactly one implementation today
(`HttpDbClient` → `/api/db`), and the desktop shell loads the same origin, so the browser and
the desktop app run the same code end to end.

### Why the desktop shell hosts the local service instead of re-implementing it in Rust

The alternative was to write the whole data layer twice (TypeScript for the browser, `rusqlite`
for Tauri). That doubles the surface for bugs, and it cannot be verified here at all: this
environment has no Rust toolchain, no WebKitGTK and no root to install them.

Instead the Tauri app starts the same service as a sidecar, waits for `/api/health`, and opens a
window on `http://127.0.0.1:<port>`. Benefits:

- one implementation of SQL, migrations, search, backups and RAG;
- the browser preview and the desktop build exercise identical code;
- the Rust shell stays small enough to review in one sitting (`src-tauri/src/lib.rs`).

Costs, stated honestly:

- the desktop bundle ships a runtime (Bun compile or a Node folder): ~40–70 MB;
- the webview talks HTTP to a loopback service, so the service must bind **only** loopback;
- the Rust shell has **not been compiled in this environment**. See "Desktop verification" below.

## 2. Modules

```
src/
  components/ui/          shadcn-style primitives on Radix (button, dialog, menu, select…)
  components/editor/      MarkdownEditor: edit/split/preview, toolbar, [[autocomplete]]
  components/layout/      AppShell, Sidebar, Topbar
  components/notes/       FolderTree
  pages/                  one module per feature screen
  features/               preferences context, UI context, settings panels
  hooks/                  React Query hooks per feature (notes, library, projects, vault, ai…)
  data/db/                driver port, HTTP client, migrations, seed
  data/repos/             notes, folders, tags, projects, resources, snippets, templates,
                          attachments, activity, search, settings, ai, dashboard, graph
  lib/                    markdown, wikilinks, frontmatter, url, utils
  services/               api client (files, backups, AI), repositories, desktop bridge
  types/                  domain types shared by UI and server

server/
  index.ts                HTTP router, static hosting, auto-backup scheduler
  nodeDb.ts               DbClient on node:sqlite, migrations on boot
  sqlite.ts               single place that loads the built-in SQLite module
  sqlGuard.ts             one-statement validation, parameter checks
  http.ts                 JSON helpers, cross-site and client-header guards
  paths.ts                data directory, path-escape protection, upload limits
  files.ts                attachment storage (bytes on disk, metadata in SQL)
  backup.ts               backups, restore, export, import, markdown mirror, integrity report
  ai/                     config + sealed secrets, providers, RAG engine
```

Dependency direction: `pages → hooks → repositories → DbClient`. The server imports repositories
too (for maintenance paths), never the reverse. No repository imports React.

## 3. Data flow for a write

1. Component calls a hook (`useNoteMutations().update`).
2. `notesRepo(db).update(id, patch)` builds one `UPDATE` with bound parameters.
3. `HttpDbClient` posts `{op:'run', sql, params}` to `/api/db`.
4. `sqlGuard` validates the statement (allow-list, one statement, parameter types).
5. SQLite applies it inside a transaction; triggers update the FTS index.
6. The hook invalidates the related query keys (`notes`, `note`, `dashboard`, `graph`).

Search is never rebuilt by the UI: `notes` / `projects` / `resources` / `snippets` / `tags` /
`folders` triggers keep `search_index` (FTS5) in sync, and `Rebuild index` exists for repair.

## 4. Data model (summary)

See [DATABASE.md](DATABASE.md). Highlights:

- `notes` holds `tag_string` so the FTS trigger can index tags without a join.
- `note_links` is derived from `[[wiki links]]` and resolved to **note ids**; renaming a note
  re-resolves inbound links, so backlinks and the graph follow the title.
- Foreign keys are declared and enforced (`foreign_keys = ON`); deletes cascade where it makes
  sense (note → tags/links/chunks) and `SET NULL` where data should survive (note → folder,
  attachment → note).
- Migrations are forward-only, applied in one transaction each, recorded in `schema_migrations`.

## 5. AI and RAG

```
question ─┬─▶ FTS5 BM25 over notes            ─┐
          └─▶ embed(question) ─▶ cosine chunks ─┴─▶ merge + threshold ─▶ top-K passages
                                                                   │
                                          no passages ─────────────┤ answered honestly
                                                                   │
                                          passages ─▶ prompt with numbered blocks ─▶ provider
                                                                   │
                                             answer + sources [1..n] stored with the message
```

- Chunks: plain text, ~900 characters with 120 overlap, stored in `note_chunks`.
- Embeddings: Ollama `/api/embeddings` or OpenAI-compatible `/embeddings` when configured.
  With no embedding provider, `localEmbedding()` is used: a hashed bag-of-words vector (384 dims,
  L2 normalised). It is **not** a neural model; it keeps semantic-ish retrieval working offline.
- Relevance gate: a note is only a passage when a search term really matched, or cosine ≥ 0.20.
  This is what makes "the capital of Mongolia" return *nothing* instead of a random note.
- No provider configured: NEXUS shows the retrieved passages with a clear note that no model is
  set, and never writes an invented answer.
- Keys: sealed with AES-256-GCM under `data/keys/secret.key` (0600). The UI only learns
  `hasApiKey`.
- Consent: text leaves the machine only if the provider is not loopback **and** the user enabled
  "Allow remote provider".

### Knowledge Universe

`/universe` is a second view over the same relations, not a second graph store.
It adds three things to the model:

- `note_links.kind` (`wiki`, `manual`, `ai-approved`). Wiki links stay derived from note text:
  autosave only rewrites rows with `kind = 'wiki'`, so manual links survive edits.
- `concepts` plus `concept_notes` and `concept_links`: user-made topics that group notes
  without changing their text.
- `link_suggestions`: pending AI proposals. A row here never creates a link; only an explicit
  accept writes `note_links`.

Regions are computed from tags, categories, folders and technologies
(`src/features/universe/regions.ts`), and the layout is deterministic: regions on a grid,
nodes in a spiral by degree (`src/features/universe/layout.ts`). No force simulation runs in the
browser. The page shows landmarks at level 1, a region at level 2 and a concept neighbourhood at
level 3, with camera animations only on level change. `docs/UNIVERSE.md` has the details.

## 6. Security decisions

| Risk | Mitigation |
| --- | --- |
| DNS rebinding | `Host` must be loopback (`127.0.0.1`, `localhost`, `::1`) or a name in `NEXUS_ALLOWED_HOSTS` |
| Other web pages driving the local API | `Sec-Fetch-Site` rejection, origin/host comparison, custom header on writes |
| SQL injection | bound parameters only, allow-listed data statements; no DDL, `PRAGMA`, `ATTACH` or `load_extension` |
| Path traversal | `safeJoin()` for every user-influenced path, server-generated attachment names |
| XSS from an uploaded file | MIME allow-list for inline display, `attachment` + `octet-stream` otherwise, `CSP: sandbox` |
| Stored API keys | AES-256-GCM, key file 0600, never returned to the client |
| XSS from imported Markdown | markdown-it `html:false` + DOMPurify in the browser |
| Data loss | WAL, checksummed backups, integrity check before restore, pre-restore snapshot, atomic restore |
| Tauri over-permission | capabilities limited to `core:event` + `global-shortcut`; no fs/shell/http plugin |

## 7. Known trade-offs

- **No streaming answers.** Chat answers arrive as one JSON response. Streaming via SSE is a clear
  next step; the current flow is simpler to validate.
- **Duplicate detection is approximate.** It compares note centroids of chunks; a high score means
  "review these", not "these are identical".
- **Search is substring/prefix based** through FTS5 plus LIKE for short names; there is no fuzzy
  matching or stemming beyond the `unicode61` tokenizer.
- **Auto-backup runs while the service is up** (checked every 30 minutes), not as a cron job.
- **No multi-window or multi-user model.** One local user, one database file.

## 8. Desktop verification (not done here)

The Rust shell could not be compiled: no `cargo`, no `webkit2gtk-4.1`, no `libsoup-3.0`, no root.
On a desktop machine, check:

1. `./scripts/build-sidecar.sh bun` produces `server-dist/nexus-server`.
2. `node scripts/make-icon.mjs` and then `npx tauri icon src-tauri/icons/icon.png` for platform icons.
3. `npx tauri dev` starts the sidecar, waits for health, opens the window.
4. Closing the app kills the sidecar (no orphan process).
5. `Ctrl/Cmd + Shift + K` focuses the window and opens Quick Capture (the global shortcut lives in
   `src-tauri/src/lib.rs`; capabilities grant it).
6. `npx tauri build` produces an installer; data lands in the OS app-data directory.

Known gaps in the shell as written (see `docs/AUDIT.md` M5):

- `resources: ["../server-dist/**/*"]` is copied to `$RESOURCE/_up_/server-dist/...`, but
  `sidecar_path()` looks for `$RESOURCE/nexus-server`. Use `bundle.externalBin` with the
  `-$TARGET_TRIPLE` name, or fix the resource path in `lib.rs`.
- `bundle.icon` lists only `icon.png`; add `.ico` (Windows) and `.icns` (macOS).
- When the service does not answer in 25 s the window still opens on a dead URL; add an error page.
- The child is killed only on `RunEvent::Exit`; a hard kill leaves the service running.

If the Rust build fails, the failure is in the shell only: the application logic is the verified
TypeScript service and UI.

## 9. Checks used during development

- `npm run typecheck` — strict mode, `noUncheckedIndexedAccess`, no unused symbols.
- `npm test` — 53 tests over real SQLite: CRUD, tags, links/backlinks, folders, search, projects,
  resources, snippets, templates, graph, activity, import/export, backup validation, persistence,
  Markdown sanitisation, front matter, URL normalisation, chunking and embeddings.
- `npx tsx scripts/smoke.ts` — end-to-end over the HTTP API: attachments, indexing, citations,
  honest "not found", backup + validation, export, integrity, and the security guards.
- Manual browser review of every screen in the running app.
