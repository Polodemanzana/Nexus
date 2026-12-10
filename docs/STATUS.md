# Status

Work was done in phases, and each phase was checked before the next one started.

## Phase 1 — Architecture and setup

- [x] Vite + React + TypeScript (strict) + Tailwind v4 + shadcn-style primitives on Radix + Lucide.
- [x] SQLite via `node:sqlite` (WAL, FTS5, foreign keys) behind a `DbClient` port.
- [x] Forward-only SQL migrations and seed data (two system folders, ten templates).
- [x] Design tokens for dark (default) and light themes, one `index.css`.
- [x] Tauri 2 shell source, restrictive capability set, icon generator, sidecar build script.

## Phase 2 — Main interface

- [x] Persistent sidebar, top bar with global search, command palette (`Ctrl/Cmd + K`).
- [x] Dashboard with real totals, recent notes, activity, favourites, unorganised notes, projects.
- [x] Theme switch, density, editor default view, dashboard section toggles (persisted locally).

## Phase 3 — Knowledge base

- [x] Note CRUD, duplicate, archive/restore, favourites, delete, bulk select, move.
- [x] Folder tree with subfolders, rename, delete (notes are kept), cycle protection.
- [x] Tags with filtering, normalisation and orphan cleanup.
- [x] Markdown editor: edit / split / preview, toolbar, `Ctrl+B/I/K`, `Ctrl+S`, autosave, word count.
- [x] `[[wiki links]]` with a note picker, link resolution to ids, backlinks and outgoing links.
- [x] FTS5 search over notes, filters and sorting.

## Phase 4 — Tech Vault, projects, templates

- [x] Vault entries with category, language, type, code, copy button, tags, filters.
- [x] Projects with status, stack, objectives, documentation editor, linked notes, activity, list/card views.
- [x] Ten built-in templates and full template CRUD; insert a template into a note.

## Phase 5 — Resources, files, import/export

- [x] Resources with duplicate URL detection, categories, tags, relation to notes.
- [x] Attachments on disk, metadata in SQLite, insert into note, missing-file detection.
- [x] Export (Markdown + JSON + files), Markdown import from files or a folder.

## Phase 6 — Knowledge graph

- [x] Cytoscape graph from stored relations only, per-kind styling, filters, highlight search, navigation.

## Phase 7 — NEXUS AI

- [x] Provider configuration (Ollama, OpenAI-compatible), sealed API keys, connection test.
- [x] Chunking, embeddings (provider or offline lexical), index rebuild, statistics.
- [x] Hybrid retrieval with a relevance gate, numbered context, citations per answer.
- [x] Honest refusal when nothing relevant is found; no model call in that case.
- [x] Chat UI with conversation list, source previews, "AI off" state, remote-consent switch.
- [x] Summarise note, suggest tags, related notes, duplicate detection.

## Phase 8 — Security and backups

- [x] Loopback binding, Host validation (DNS rebinding), cross-site rejection, client header on writes.
- [x] SQL allow-list limited to data statements; schema changes stay in migrations.
- [x] Path-escape protection, upload limit, server-generated file names.
- [x] Attachments: safe MIME allow-list, sandboxed inline documents, `nosniff`.
- [x] AES-256-GCM for API keys, key file `0600`, never exposed to the UI.
- [x] Backups with manifest + SHA-256, restore validation, pre-restore snapshot, auto-backup.
- [x] Atomic restore (copy, integrity check, rename); a failed restore keeps the library.
- [x] Integrity report (integrity check, foreign keys, missing attachments, orphan files).

## Phase 9 — Tests and build

- [x] Vitest tests against real SQLite (75 at Phase 14).
- [x] End-to-end smoke script over the HTTP API (attachments, RAG citations, refusal, backups,
      export, guards).
- [x] `npm run typecheck`, `npm test`, `npm run build` all pass.
- [ ] Tauri Rust compilation — impossible here (no Rust toolchain, no WebKitGTK, no root).

## Phase 11 — Visual redesign

- [x] Design tokens for both themes: carbon surfaces, emerald accent, elevation, motion.
- [x] Type scale, page rhythm and shared surface classes in `src/index.css`.
- [x] Rebuilt the primitives: buttons, inputs, cards, badges, dialogs, menus, selects, tabs, tooltips.
- [x] New shell: grouped sidebar with an active indicator, breadcrumb top bar, restyled palette.
- [x] Rebuilt dashboard: greeting, context, live count strip, split feed, portal to the Universe.
- [x] Rebuilt the Universe: organic territories, kind shapes, curved relations, floating controls,
      glass node panel, zoom-compensated labels, light-theme palette.
- [x] Rebuilt the editor column and its right rail; restyled Vault, Projects, Resources, AI,
      Templates, Settings and Graph with the same tokens.
- [x] Verified dark and light themes in the running app; 70 tests and the build pass.
      See [`docs/DESIGN.md`](DESIGN.md) for the rules and the open limits.

## Phase 13 — Wooden library identity and Freebuff

- [x] New palette and surfaces: deep walnut, parchment, brass and forest green, built from CSS
      gradients and a fine grain, not repeated images.
- [x] Biblioteca nocturna (default) and Biblioteca natural themes, with accessible contrast.
- [x] Serif display headings, brass card hairlines, walnut sidebar, warm command palette and dialogs.
- [x] Universe regions and graph nodes use natural tones (clay, slate, sage, ochre, oak).
- [x] `freebuff` is an optional chat provider through its official developer API: user key, user
      credits, no free sessions, no private endpoints, no third-party proxies. See
      [`FREEBUFF.md`](FREEBUFF.md).
- [x] 70 tests and the production build pass; both themes checked in the running app.

## Phase 14 — Windows package and demo library

- [x] `src/data/db/demo.ts`: a fictional Spanish library (12 notes, 3 projects, 8 vault entries,
      6 resources, 5 concepts, wiki links, folders and tags) with `demo-` ids so it can be removed
      without touching user content.
- [x] First run loads the demo automatically when the library is empty; `NEXUS_SEED_DEMO=0` skips it.
- [x] **Configuración → Datos** can load the demo again or remove it; `npm run demo:load|remove` does
      the same from a terminal.
- [x] Portable Windows package: bundled Node 24 LTS runtime, the local service compiled to one file,
      the built interface, the full source and `.cmd` launchers. No installer `.exe`, because Tauri
      cannot be compiled in this environment.
- [x] The service finds the web build through `NEXUS_STATIC_DIR`, tries the next port when 3000 is
      busy (`NEXUS_AUTO_PORT=1`) and can open the browser itself (`NEXUS_OPEN_BROWSER=1`).
- [x] 75 tests (5 new for the demo and the clean install), typecheck and production build pass.
- [ ] Tauri Rust compilation and a real Windows run — impossible here; see `docs/PACKAGING.md`.

## Phase 12 — Spanish interface (es-ES)

- [x] All visible interface text moved to natural Spanish: shell, dashboard, notes, editor, vault,
      projects, resources, templates, Universe, graph, AI, settings, dialogs, toasts, empty states.
- [x] Seed data, system folders and the ten starter templates are Spanish. Migration 6 renames the
      two system folders on existing libraries.
- [x] Data-layer and local-service error messages are Spanish; the AI prompt asks for Spanish answers.
- [x] Dates and relative times use `es-ES`; `index.html` declares `lang="es"`.
- [x] Lightweight i18n layer in `src/i18n` (locale store, `t()`, catalogs, `useI18n`). See
      [`docs/I18N.md`](I18N.md).
- [x] 70 tests and the production build pass; screens checked in Spanish in the running app.

## Phase 10 — Knowledge Universe

- [x] Regions from tags, categories, folders and technologies; General is explicit.
- [x] Deterministic layout (no force simulation): regions on a grid, nodes by importance.
- [x] Three levels: universe, region, concept, with animated camera moves.
- [x] Node size by relation count, kind shapes and colours, relation styles by origin.
- [x] Labels by zoom level, landmark filtering, canvas cap, resize handling.
- [x] Side panel with description, tags, relations, open, connect and unlink.
- [x] Concepts (create, edit, delete, link notes and other concepts).
- [x] Manual note links stored in `note_links.kind`; wiki links stay derived from text.
- [x] AI link suggestions stored as pending approvals; no automatic linking.
- [x] 9 new tests; checked in the running app. See [`docs/UNIVERSE.md`](UNIVERSE.md).

## Audit

A third-party-style review is in [`docs/AUDIT.md`](AUDIT.md): findings, evidence,
fixes and the remaining gaps. Reproduce it with `scripts/audit.ts` (security),
`scripts/bench.ts` (performance) and the smoke script.

## Known gaps / next steps

1. **Desktop shell not compiled.** See `docs/ARCHITECTURE.md` §8 for the exact check list and
   `docs/PACKAGING.md` for the portable Windows alternative. The application logic is the verified
   TypeScript service, so a shell failure does not affect it.
2. **No answer streaming.** Answers arrive as one response; SSE would improve perceived latency.
3. **No ESLint.** Static checking is `tsc` in strict mode with unused-symbol errors enabled.
   Adding ESLint + `eslint-plugin-react-hooks` is a small, isolated next step.
4. **Inline attachment preview** opens the file in a browser tab instead of rendering PDFs inside the app.
5. **Duplicate detection** is similarity-based (0.86 on chunk centroids) and meant for review, not automatic merging.
6. **Automatic backups** run from a 30-minute timer while the service is up, not from the OS scheduler.
7. **No multi-device sync.** This is deliberate: local-first, one machine, export/import for moving data.
8. **Universe limits.** The canvas keeps 3,000 nodes (12,000 with "show all") and the whole
   model loads in one request. Concepts have no colour or tags yet, and there is no drag-to-link
   gesture. See `docs/UNIVERSE.md` § Limits.

## How to verify quickly

```bash
npm install
npm run typecheck && npm test && npm run build
npm start                      # http://127.0.0.1:3000
npx tsx scripts/smoke.ts       # in a second terminal
```

## Phase 15 — Aplicación de escritorio nativa

- [x] Tauri 2 configurado como aplicación real: interfaz incluida en el paquete (`frontendDist`), sin cargar URLs externas.
- [x] Servicio local empaquetado como un único ejecutable (Node SEA) y declarado en `bundle.externalBin`.
- [x] Identificador `com.nexus.woodenlibrary`, versión 1.0.0, instalador NSIS con accesos directos y desinstalación.
- [x] Ventana 1280 × 820, redimensionable, maximizable, centrada, con icono propio (PNG + ICO + ICNS).
- [x] Datos en `%APPDATA%\NEXUS` (base de datos, Markdown, adjuntos, copias, claves y registro).
- [x] Ciclo de vida: el shell inicia y mata el servicio; el servicio se cierra si su tubería de entrada se cierra.
- [x] Página de error local si el servicio no arranca, con motivo, carpeta de datos y registro.
- [x] CORS limitado al origen de Tauri, solo con `NEXUS_DESKTOP=1`; una web ajena sigue recibiendo 403.
- [x] Workflow `windows-installer.yml`: TypeScript, pruebas, SEA en Windows, healthcheck, Tauri y artifact del `.exe`.
- [x] Probado aquí: SEA arranca, crea SQLite, 6 migraciones, demo, health 200, CORS del origen de Tauri, 403 ajeno y cierre sin huérfanos.
- [ ] Pendiente de un equipo Windows: `tauri build`, instalador NSIS, ventana nativa, icono del menú Inicio y desinstalador.
