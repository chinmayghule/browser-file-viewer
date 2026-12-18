import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import { escapeHtml, highlightCode } from './highlight';

/** Above this size markdown is shown as escaped plain text instead of rendered. */
const MAX_MARKDOWN_SIZE = 1024 * 1024;

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** Reverse the escaping marked applies to already-escaped token text. */
function decodeEntities(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITY_MAP[entity] ?? entity);
}

const markdown = new Marked({ gfm: true });

markdown.use({
  renderer: {
    code({ text, lang, escaped }) {
      const language = (lang ?? '').trim().split(/\s+/)[0]?.toLowerCase();
      const source = (escaped ? decodeEntities(text) : text).replace(/\n$/, '');
      const languageClass = language ? ` language-${escapeHtml(language)}` : '';
      return `<pre><code class="hljs${languageClass}">${highlightCode(source, language)}</code></pre>\n`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const titleAttribute = title ? ` title="${escapeHtml(title)}"` : '';
      return `<a href="${escapeHtml(href)}"${titleAttribute} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

/** Render markdown to sanitized HTML. Synchronous; returns a string. */
export function renderMarkdown(source: string): string {
  if (source.length > MAX_MARKDOWN_SIZE) {
    return `<pre>${escapeHtml(source)}</pre>`;
  }
  const html = markdown.parse(source, { async: false });
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
}
