# Knowledge Universe

The Universe is a map of everything stored in NEXUS, grouped into knowledge
regions. It is not a replacement for the Knowledge Graph: the old screen stays
at `/graph`, unchanged, and both read the same SQLite relations.

Open it from the sidebar ("Knowledge Universe") or at `/universe`.

![Universe overview](images/universe-dark.jpg)

![A selected note and its relations](images/universe-panel.jpg)

![The same universe in the light theme](images/universe-light.jpg)

These screenshots come from a throwaway test library, not from shipped data.
The visual language is described in [`docs/DESIGN.md`](DESIGN.md).

## What is drawn, and what is not

Every line is a row in SQLite. Nothing is generated to make the map look fuller.

| Visual | Source |
| --- | --- |
| Notes | `notes` (status `active`) |
| Projects | `projects` |
| Resources | `resources` |
| Vault entries | `snippets` |
| Concepts | `concepts` (new) |
| Wiki links | `note_links.kind = 'wiki'` |
| Manual links | `note_links.kind = 'manual'` |
| Approved AI links | `note_links.kind = 'ai-approved'` |
| Project / resource / vault / concept relations | `project_notes`, `resource_notes`, `note_snippets`, `concept_notes`, `concept_links` |
| Pending AI proposals | `link_suggestions` (dashed amber, not a relation) |

Tags are used to place a note in a region, but a tag is not drawn as a node:
the classic graph already does that, and tag nodes made the map noisy.

## Regions

A node gets one region. The rules are deterministic and live in
`src/features/universe/regions.ts`:

1. A concept uses the region the user picked.
2. A specific category decides (vault `linux`, `networking`, `databases`…).
3. Otherwise the tags, then the project technologies, then the folder name,
   then the title are matched against each region's keywords.
4. No match → **General**. General is a real region, not a hidden bucket.

The ten subject regions plus General give the map its structure. A note that
moves to another region only needs a better tag.

## The three levels

| Level | What you see | How to get there |
| --- | --- | --- |
| 1 — Universe | Every region, plus its landmarks: the five most connected notes, all concepts and all projects | Open the page, or press "Universe" |
| 2 — Region | Every node of the region and the nodes it connects to | Click a region name on the map or in the left rail |
| 3 — Concept | The concept and its direct relations only | Click a concept node |

Level changes are animated camera moves (about 0.5 s). Nothing runs while the
map is idle: no force simulation, no animation loop. Labels follow zoom:
all names at level 1, names inside a region only when the zoom is high enough.

## Interactions

- Pan (drag), zoom (wheel, + / − buttons), fit to the whole universe (⛶).
- Click a node → side panel with description, tags, relations, and actions.
- Double-click a node → open the note, project, resource or vault entry.
- Search field → jump to a node and select it; Enter picks the first match.
- Region rail → focus a region, or hide it with the eye button.
- "New concept" → name, description and region. The concept appears at once.
- "Connect note" (notes and concepts) → create a manual link.
- Each manual link and approved AI link can be removed in the panel with the
  unlink button. A wiki link cannot be removed here: it comes from the note
  text, so the panel tells you to edit the note.
- "AI suggestions" → proposes related notes; see below.

## AI suggestions

`POST /api/universe/suggest` reads the embeddings that the AI index already
stored in `note_chunks` (provider embeddings, or the offline lexical ones),
compares note centroids and writes at most 20 **pending** proposals.

- A proposal is not a link. It is drawn dashed and amber.
- Accept → one row in `note_links` with `kind = 'ai-approved'`, and the
  proposal becomes `accepted`.
- Dismiss → the proposal becomes `dismissed` and is not proposed again.
- Nothing is saved without a click. There is no automatic linking anywhere.

The similarity threshold depends on the index: 0.72 for real embeddings and
0.34 for the offline lexical vectors. That difference is intentional and
documented because a hashed bag of words is not a neural embedding.

## Data model (migration 5)

```sql
ALTER TABLE note_links ADD COLUMN kind TEXT NOT NULL DEFAULT 'wiki';
CREATE TABLE concepts (id, name UNIQUE COLLATE NOCASE, description, region, timestamps);
CREATE TABLE concept_notes (concept_id, note_id, created_at);
CREATE TABLE concept_links (source_id, target_id, created_at);
CREATE TABLE link_suggestions (id, source_id, target_id, score, reason, status, created_at, decided_at,
                               UNIQUE (source_id, target_id));
```

All rows use foreign keys with `ON DELETE CASCADE`, so deleting a note, a
concept or a project cleans the map without a background job.

Autosave no longer deletes manual links: `syncLinks` only rewrites rows with
`kind = 'wiki'`. A note edit keeps your manual and approved connections.

## Rendering and performance

- Cytoscape.js with a **preset** layout computed in one pass
  (`src/features/universe/layout.ts`): regions on a compact grid, nodes in a
  spiral by importance. No layout runs in the browser after that, so a 5,000
  note library does not freeze the window.
- Level 1 draws landmarks only (about 5 per region plus concepts and projects),
  so the overview is readable at any library size.
- Up to 3,000 nodes are kept in the canvas at once ("show all" raises the cap to
  12,000). The canvas uses `hideEdgesOnViewport` and `textureOnViewport`.
- Region territories are an SVG layer under the canvas; region names are HTML
  chips that stay readable at any zoom.
- `universe.load()` measured on this machine: 1.5 ms at 100 notes, 13.7 ms at
  1,000, 56.5 ms at 5,000 (with 5,000 links).
- The page resizes with the window (ResizeObserver) and reframes itself until
  you pan or zoom manually.

## Limits

- Nothing about the map is streamed: the whole model loads in one request. At
  50,000 notes this page would need server-side paging per region.
- The canvas cap (3,000 / 12,000) is a hard limit; the header says how many
  nodes are shown.
- Concepts cannot be dragged, coloured or tagged yet. They have a name,
  description and region.
- Link creation needs the panel; there is no drag-from-node-to-node gesture.
- Touch gestures are Cytoscape's defaults; pinch zoom was not tested on a
  device.
- Keyboard navigation inside the canvas is limited to the search field and the
  buttons; canvas nodes are not in the tab order.
- The similarity model is the same one the AI assistant uses. If the index is
  missing, the suggestion button reports it instead of inventing pairs.

## Verification

- 9 tests in `tests/universe.test.ts`: region placement, stable layout, manual
  links surviving autosave, wiki links not deletable from the map, concept
  validation, suggestions stored but not linked, accept, dismiss, missing index.
- Checked in the running app at 1440×900: overview, region view, concept view,
  search + panel, manual link create and remove (verified in SQLite), concept
  create and delete, region hide/show, zoom in/out/fit, suggestion edges,
  accepting a suggestion (verified: `note_links.kind = 'ai-approved'`).
- Not checked: touch devices, 50,000 notes, screen readers.
