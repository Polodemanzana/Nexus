import { describe, expect, it } from 'vitest';
import { extractWikiLinks, activeWikiQuery, renameWikiLink, uniqueLinkTargets } from '@/lib/wikilinks';
import { parseNoteFile, serializeNoteFile } from '@/lib/frontmatter';
import { buildFtsQuery } from '@/data/repos/search';
import { normalizeUrl, isValidUrl } from '@/lib/url';
import { countWords, parseTags, slugify } from '@/lib/utils';
import { renderMarkdown, markdownToPlainText } from '@/lib/markdown';
import { chunkContent } from '@/../server/ai/rag';
import { localEmbedding, cosine, l2Normalize } from '@/../server/ai/providers';
import { normalizeUrl as normalize } from '@/lib/url';

describe('wiki links', () => {
  it('parses targets, sections and labels', () => {
    const links = extractWikiLinks('See [[Backups]] and [[Docker#Networking|network notes]].');
    expect(links.map((link) => link.target)).toEqual(['Backups', 'Docker']);
    expect(links[1]?.label).toBe('network notes');
    expect(uniqueLinkTargets('[[A]] [[a]] [[B]]')).toEqual(['a', 'b']);
  });

  it('detects an unfinished link at the cursor', () => {
    expect(activeWikiQuery('text [[Ngi', 11)).toEqual({ query: 'Ngi', start: 5 });
    expect(activeWikiQuery('done [[Link]] ', 13)).toBeNull();
  });

  it('renames links and keeps labels', () => {
    expect(renameWikiLink('[[Old]]', 'Old', 'New')).toBe('[[New]]');
    expect(renameWikiLink('[[Old|label]]', 'Old', 'New')).toBe('[[New|label]]');
  });
});

describe('front matter', () => {
  it('round-trips a note file', () => {
    const text = serializeNoteFile({
      id: 'abc',
      title: 'Title with "quotes"',
      content: '# Body\n\nText',
      folder: 'Lab',
      tags: ['linux', 'nginx'],
      status: 'archived',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
    });
    const parsed = parseNoteFile(text);
    expect(parsed?.id).toBe('abc');
    expect(parsed?.title).toBe('Title with "quotes"');
    expect(parsed?.tags).toEqual(['linux', 'nginx']);
    expect(parsed?.folder).toBe('Lab');
    expect(parsed?.status).toBe('archived');
    expect(parsed?.content.trim()).toBe('# Body\n\nText');
  });

  it('imports plain markdown without front matter', () => {
    const parsed = parseNoteFile('# My note\n\nBody text');
    expect(parsed?.title).toBe('My note');
    expect(parsed?.content).toContain('Body text');
  });
});

describe('search query builder', () => {
  it('quotes tokens and escapes FTS syntax', () => {
    expect(buildFtsQuery('docker "compose"')).toBe('"docker"* "compose"*');
    expect(buildFtsQuery('   ')).toBe('');
  });
});

describe('url normalisation', () => {
  it('removes tracking parameters and trailing slashes', () => {
    expect(normalize('https://www.Example.com/page/?utm_source=x&b=2')).toBe('https://example.com/page?b=2');
    // http and https are the same resource for duplicate detection.
    expect(normalize('http://example.com/a/')).toBe('https://example.com/a');
    expect(isValidUrl('example.com')).toBe(true);
    expect(isValidUrl('ftp://example.com')).toBe(false);
    expect(normalizeUrl('https://example.com/x')).toBe(normalize('https://example.com/x'));
  });
});

describe('text helpers', () => {
  it('counts words, parses tags and slugs titles', () => {
    expect(countWords('one two three')).toBe(3);
    expect(countWords('```\ncode block\n```\ntext')).toBe(1);
    expect(parseTags('#Linux, Docker ,, linux')).toEqual(['linux', 'docker']);
    expect(slugify('Informe de Redes 2026')).toBe('informe-de-redes-2026');
  });
});

describe('markdown rendering', () => {
  it('renders headings, tables and code blocks', () => {
    const html = renderMarkdown('## H\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```bash\nls -la\n```');
    expect(html).toContain('<h2>H</h2>');
    expect(html).toContain('<table>');
    expect(html).toContain('data-copy="1"');
  });

  it('strips scripts and event handlers', () => {
    const html = renderMarkdown('<script>alert(1)</script><img src=x onerror="alert(1)">');
    // Raw HTML is escaped, so no tag or handler can reach the DOM.
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
  });

  it('converts wiki links to internal anchors', () => {
    const html = renderMarkdown('See [[Backups|the backups]]');
    expect(html).toContain('data-wiki="Backups"');
    expect(html).toContain('the backups');
  });

  it('produces plain text for previews', () => {
    const text = markdownToPlainText('# Title\n\n**bold** and [link](https://x.y) and [[Note]]');
    expect(text).not.toContain('#');
    expect(text).toContain('bold');
    expect(text).toContain('Note');
  });
});

describe('rag chunking and embeddings', () => {
  it('splits long text into overlapping chunks', () => {
    const long = Array.from({ length: 120 }, (_, index) => `Sentence number ${index} about nginx.`).join(' ');
    const chunks = chunkContent(long);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 1000)).toBe(true);
  });

  it('produces stable, normalised local embeddings', () => {
    const a = localEmbedding('nginx reverse proxy configuration');
    const b = localEmbedding('nginx reverse proxy configuration');
    const c = localEmbedding('kubernetes pod scheduling');
    const norm = Math.sqrt(a.reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeCloseTo(1, 5);
    expect(cosine(a, b)).toBeCloseTo(1, 5);
    expect(cosine(a, c)).toBeLessThan(0.5);
    expect(l2Normalize([3, 4])).toEqual([0.6, 0.8]);
  });
});
