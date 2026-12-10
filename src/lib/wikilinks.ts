/**
 * Internal link syntax: [[Note title]], [[Note title|label]] and
 * [[Note title#Section]]. Parsing is centralised here so the editor, the
 * renderer, the graph and the link table always agree.
 */

export interface WikiLink {
  target: string;
  label: string;
  raw: string;
}

const WIKI_LINK = /\[\[([^\[\]|#]+)(?:#([^\[\]|]+))?(?:\|([^\[\]]+))?\]\]/g;

export function extractWikiLinks(markdown: string): WikiLink[] {
  const links: WikiLink[] = [];
  for (const match of markdown.matchAll(WIKI_LINK)) {
    const target = (match[1] ?? '').trim();
    if (!target) continue;
    links.push({
      target,
      label: (match[3] ?? match[1] ?? '').trim(),
      raw: match[0],
    });
  }
  return links;
}

export function uniqueLinkTargets(markdown: string): string[] {
  return Array.from(new Set(extractWikiLinks(markdown).map((l) => l.target.toLowerCase())));
}

/** Replaces [[Old]] with [[New]] while keeping labels and sections. */
export function renameWikiLink(markdown: string, oldTitle: string, newTitle: string): string {
  const pattern = new RegExp(`\\[\\[\\s*${escapeRegExp(oldTitle)}\\s*(#[^\\]|]*)?(\\|[^\\]]*)?\\]\\]`, 'gi');
  return markdown.replace(pattern, (_match, section: string | undefined, label: string | undefined) => {
    if (!section && !label) return `[[${newTitle}]]`;
    return `[[${newTitle}${section ?? ''}${label ?? ''}]]`;
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Returns the text before the cursor that is an unfinished [[ trigger. */
export function activeWikiQuery(value: string, cursor: number): { query: string; start: number } | null {
  const before = value.slice(0, cursor);
  const open = before.lastIndexOf('[[');
  if (open === -1) return null;
  const between = before.slice(open + 2);
  if (between.includes(']]') || between.includes('\n') || between.includes('|')) return null;
  return { query: between, start: open };
}
