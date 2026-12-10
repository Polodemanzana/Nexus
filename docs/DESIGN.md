# NEXUS design language

NEXUS is a desktop workspace, not a web page in a frame. The interface uses one
palette, one type scale and one set of surfaces across every screen, so the app
feels like a single product rather than a collection of modules.

![Dashboard, Biblioteca nocturna](images/dashboard-wood-dark.png)

![Dashboard, Biblioteca natural](images/dashboard-wood-light.png)

## Direction

A modern wooden library: deep walnut and parchment, brushed brass for the signal
colour, forest green for local and success states. Surfaces are warm and quiet;
depth comes from luminance steps, one soft shadow and a brass hairline along the
top edge of a card. A very fine CSS grain suggests wood without repeating a
photo. Headings use a serif display face; the working UI stays sans-serif. The
look borrows the calm density of a reading room, not a rustic furniture shop.

## Tokens

Everything lives in `src/index.css` as CSS variables, so a theme is a variable
swap and no component holds a colour.

| Token | Biblioteca nocturna | Biblioteca natural | Use |
| --- | --- | --- | --- |
| `--background` | `#1a110c` | `#f1e7d6` | Window |
| `--surface` | `#241811` | `#fbf5e9` | Panels, cards, dialogs |
| `--surface-2` | `#2c1e16` | `#f4ead8` | Inputs, hover |
| `--surface-3` | `#35251b` | `#eadcc5` | Active row, pressed |
| `--border` | `#3e2c21` | `#dccbb0` | Hairlines |
| `--foreground` | `#efe3ce` | `#2c2017` | Primary type |
| `--foreground-muted` | `#c4b19a` | `#6b5644` | Secondary type |
| `--accent` | `#c6a76a` | `#7a5730` | Brass signal / oak signal |
| `--success` | `#8fae86` | `#4a6247` | Forest green |
| `--danger` | `#e08a74` | `#a8432f` | Errors |
| `--border-strong` | `#32363d` | `#d2d2ca` | Menus, dialogs, focus |
| `--foreground` | `#e9ebee` | `#131519` | Primary text |
| `--foreground-muted` | `#9aa0aa` | `#585d66` | Secondary text |
| `--foreground-subtle` | `#6a707a` | `#858a93` | Metadata |
| `--accent` | `#3ecf8e` | `#0e8a5f` | Primary action, selection |
| `--accent-soft` | `#12231b` | `#e4f4ec` | Accent tint |
| `--danger` / `--warning` / `--info` | rose / amber / blue | darker variants | State only |

Radii are 4, 6, 8, 11 and 14 px. Shadows are `--elevation-1` (resting card),
`--elevation-2` (floating control) and `--elevation-3` (dialog). Motion is 120 to
320 ms with `cubic-bezier(0.2, 0.7, 0.3, 1)`; `prefers-reduced-motion` removes
all of it.

## Typography

The stack is Inter (with the system fallback) and JetBrains Mono for code, both
local: no font is fetched from a network. The scale:

| Role | Size / weight / tracking | Class |
| --- | --- | --- |
| Page title | 25 px / 600 / -0.032em | `.page-title` |
| Hero title | 30 px / 600 / -0.036em | inline |
| Section label | 10.5 px / 600 / +0.11em, uppercase | `.section-label` |
| Eyebrow | 10 px / 600 / +0.13em, uppercase | `.eyebrow` |
| Body | 13 px / 400 | base |
| Reading text | 14.5 px / 1.75 line height | `.prose-nexus` |
| Metadata | 10.5 px | `.meta` |
| Numbers | tabular | base |

Body text is 13 px because this is a dense desktop tool; reading surfaces (note
preview, AI answers) step up to 14.5 px. Headings use optical tracking so large
text does not look loose.

## Surfaces and composition

`.page` gives every screen the same rhythm: 32 px side gutter, 28 px top, 48 px
bottom, 1180 px maximum width (1320 for the dashboard), and a short rise
animation on entry. `.panel` is the resting card. `.chrome` is the translucent
bar used by the sidebar and top bars. The window background carries two very
faint radial washes (`.app-bg`), which give the dark theme depth without a
gradient on any control.

## Components

- **Button** — 26 / 32 / 36 px heights, one-pixel press, emerald primary with a
  top inner highlight, bordered secondary, quiet ghost.
- **Input / Select** — 32 px, no visible border until hover, emerald focus ring
  with a 3 px halo.
- **Card** — 11 px radius, hairline border, elevation-1. Card padding is 14 to
  16 px.
- **Dialog / menu / tooltip** — stronger border, elevation-3, 10 to 14 px radius,
  `scale-in` on open. Alert dialogs for every delete.
- **Tabs** — segmented control with a raised active pill.
- **Badge** — 10 px, tinted only for accent, warning and danger.
- **Sidebar** — grouped sections (Workspace, Explore, Library), an emerald bar on
  the active row, and a footer that states the local-first property.
- **Top bar** — breadcrumb on the left, the command trigger in the middle, quick
  actions on the right.
- **Command palette** (`Ctrl/Cmd+K`) — one large search field, grouped results,
  keyboard hint footer.
- **Empty states** — a dotted surface, one icon tile, one sentence and one action.
- **Toasts** — sonner, bottom right, surface colour and hairline border.

## Dashboard

The dashboard opens with a greeting and one sentence of real context, a New note
and Quick capture pair, and a portal card into the Universe with a small
constellation drawing. Below it, a single strip of six live counts replaces four
statistic cards. Recent notes and activity share a split row; needs-a-home,
projects and favorites follow in a three-column row; four command-style shortcuts
close the page. The customise menu still controls which blocks appear.

## Knowledge Universe

![Universe, dark](images/universe-dark.jpg)

![A selected note and its relations](images/universe-panel.jpg)

The Universe is the signature screen. Ten subject regions plus General are drawn
as soft, irregular territories (a deterministic blob path per region, never a
perfect circle), each with a name chip, a count and faint dust. Nodes are placed
by importance, coloured by kind and filled with the region tint. Edges use gentle
curves; wiki links are grey, manual links emerald, approved AI links blue and
pending proposals dashed amber. A floating territory rail, a compact legend and a
zoom cluster (with the fit action) sit over the canvas. Selecting a node opens a
glass panel with a cleaned excerpt, tags, actions, de-duplicated relations and
proposal cards. Breadcrumbs read Universe › Region › Item, and the three levels
animate their camera moves.

Canvas labels are compensated for zoom in steps, so the overview stays readable
without a style write on every wheel tick.

## Editor

![Editor](images/editor.jpg)

The editor is a centred 920 px column: a 52 px title bar with save state, folder,
favorite, Edit/Split/Preview and AI actions; a tag row; then one bordered writing
surface. The toolbar is 36 px and quiet, the text is 13 px mono at 1.85 line
height with 24 px padding, and the preview uses the reading scale. The right rail
holds AI actions, backlinks, outgoing links and attachments as labelled sections.
The status line shows words, characters and save state without shouting.

## Other modules

- **Tech Vault** — two-column cards with a code block that has its own header and
  copy button; filters are one row of 32 px controls.
- **Projects / Resources / Templates** — page header with an eyebrow, a single
  filter row and content cards; detail pages keep the same header rhythm.
- **NEXUS AI** — a conversation rail, a centred "Ask your own notes" start state
  with suggestion rows, quiet message bubbles and a composer that lifts on focus.
- **Settings** — a 980 px column, segmented tabs and cards.
- **Graph** — the older canvas view, restyled to match but unchanged in behaviour.

## Keyboard, focus and light theme

`Ctrl/Cmd+K` opens the palette, `Ctrl/Cmd+Shift+K` opens capture, `Ctrl/Cmd+S`
saves, `Ctrl/Cmd+Enter` saves from capture and vault. Every interactive element
has a visible 2 px ring offset from its box; menus and dialogs trap focus through
Radix. The light theme is not an inversion: it uses warm paper white, deeper
emerald for contrast and darker node fills in the Universe.

## Limits

- Screens below roughly 900 px wide collapse some header actions; the desktop
  window has a 980 px minimum, so this is outside the target.
- The Universe canvas is the one heavy surface; see `docs/UNIVERSE.md` for its
  node budget and its 5,000-note measurements.
- No custom font is bundled: the app uses Inter when installed, otherwise the
  system UI font. Adding a variable font file would need a licence review.
- Reduced motion is honoured globally, but the Cytoscape camera still animates
  for 200 to 520 ms (it is the map's navigation, not decoration).
- Screenshots come from a temporary library created for the review.
