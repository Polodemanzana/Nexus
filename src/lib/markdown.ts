import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';
import DOMPurify from 'dompurify';

/**
 * Markdown rendering. Raw HTML from documents is disabled and the output is
 * sanitised again with DOMPurify: note content can contain imported text, and
 * it must never be able to run script inside the app.
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
  typographer: false,
  highlight(code, language) {
    const lang = language && hljs.getLanguage(language) ? language : null;
    const highlighted = lang
      ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
      : escapeHtml(code);
    const label = lang ?? 'text';
    return [
      `<div class="code-block" data-language="${label}">`,
      `<div class="code-block-header"><span>${label}</span>`,
      `<button type="button" class="code-copy" data-copy="1" aria-label="Copiar código">Copiar</button></div>`,
      `<pre class="hljs"><code>${highlighted}</code></pre>`,
      `</div>`,
    ].join('');
  },
});

const defaultLinkOpen =
  md.renderer.rules.link_open ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const href = token?.attrGet('href') ?? '';
  token?.attrSet('rel', 'noopener noreferrer nofollow');
  if (/^https?:/i.test(href)) token?.attrSet('target', '_blank');
  return defaultLinkOpen(tokens, idx, options, env, self);
};

// [[Wiki links]] become internal anchors that the app can intercept.
md.inline.ruler.before('link', 'wiki_link', (state, silent) => {
  const start = state.pos;
  if (state.src.charCodeAt(start) !== 0x5b || state.src.charCodeAt(start + 1) !== 0x5b) return false;
  const end = state.src.indexOf(']]', start + 2);
  if (end === -1) return false;
  const inner = state.src.slice(start + 2, end);
  if (!inner.trim() || inner.includes('\n') || inner.includes('[[')) return false;
  const [targetPart, labelPart] = inner.split('|');
  const target = (targetPart ?? '').split('#')[0]?.trim() ?? '';
  if (!target) return false;
  if (!silent) {
    const open = state.push('link_open', 'a', 1);
    open.attrSet('href', '#');
    open.attrSet('class', 'wiki-link');
    open.attrSet('data-wiki', target);
    const text = state.push('text', '', 0);
    text.content = (labelPart ?? target).trim();
    state.push('link_close', 'a', -1);
  }
  state.pos = end + 2;
  return true;
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderMarkdown(source: string): string {
  const html = md.render(source ?? '');
  // In the browser DOMPurify is a sanitiser instance; in Node (tests) the
  // package exports a factory that needs a DOM. Raw HTML is already disabled in
  // the renderer, so the Node path stays safe without it.
  const purifier = DOMPurify as unknown as {
    sanitize?: (value: string, options: Record<string, unknown>) => string;
  };
  if (typeof purifier.sanitize === 'function') {
    return purifier.sanitize(html, {
      ADD_ATTR: ['data-wiki', 'data-copy', 'data-language', 'target'],
      ADD_TAGS: ['mark'],
    });
  }
  return html;
}

/** Plain text of a markdown document, used for previews and RAG chunks. */
export function markdownToPlainText(source: string): string {
  return source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|#]+)(#[^\]|]+)?(\|[^\]]+)?\]\]/g, (_m, target: string, _s, label?: string) =>
      (label ?? target).replace(/^\|/, ''))
    .replace(/[*_>#~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function firstParagraph(source: string, max = 220): string {
  const plain = markdownToPlainText(source);
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}
