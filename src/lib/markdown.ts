import DOMPurify, { type Config } from 'dompurify';
import { Marked, type Token, type Tokens } from 'marked';
import { escapeHtml, highlightCode } from './highlight';

/** Above this size markdown is shown as escaped plain text instead of rendered blocks. */
export const MAX_MARKDOWN_SIZE = 1024 * 1024;
/** Above this size inline SVG is shown as highlighted code instead of being injected. */
export const MAX_SVG_SIZE = 256 * 1024;

const MERMAID_LANGUAGE = 'mermaid';
const XML_LANGUAGE = 'xml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const HTML_SANITIZE_CONFIG: Config = {
  ADD_ATTR: ['target'],
};

const SVG_SANITIZE_CONFIG: Config = {
  USE_PROFILES: { svg: true, svgFilters: true },
  // Scripts never belong in a document block. foreignObject would let HTML ride
  // along inside the SVG, and a <style> element could restyle the whole app.
  FORBID_TAGS: ['script', 'foreignobject', 'style'],
};

const MERMAID_SANITIZE_CONFIG: Config = {
  USE_PROFILES: { svg: true, svgFilters: true, html: true },
  FORBID_TAGS: ['script'],
};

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

export type TableAlign = 'left' | 'center' | 'right' | null;

export interface MarkdownTableCell {
  /** Sanitized inline HTML for the cell. */
  html: string;
  align: TableAlign;
}

export type MarkdownBlock =
  | { kind: 'html'; id: string; html: string }
  | { kind: 'code'; id: string; code: string; language?: string }
  | { kind: 'mermaid'; id: string; code: string }
  | {
      kind: 'table';
      id: string;
      align: TableAlign[];
      header: MarkdownTableCell[];
      rows: MarkdownTableCell[][];
    }
  | { kind: 'svg'; id: string; svg: string }
  | { kind: 'image'; id: string; src: string; alt: string; title?: string }
  | { kind: 'plain'; id: string; text: string };

function blockId(index: number): string {
  return `md-block-${index}`;
}

/** Sanitize untrusted HTML with the standard HTML profile. */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, HTML_SANITIZE_CONFIG);
}

/** Sanitize untrusted SVG markup; scripts and page-wide styles are removed. */
export function sanitizeSvg(svg: string): string {
  return DOMPurify.sanitize(svg, SVG_SANITIZE_CONFIG);
}

/** Sanitize the SVG that mermaid produced before injecting it. */
export function sanitizeMermaidSvg(svg: string): string {
  return DOMPurify.sanitize(svg, MERMAID_SANITIZE_CONFIG);
}

function templateContent(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

/**
 * True when the markup is exactly one <svg> element (whitespace and comments
 * around it are fine). Anything else stays in the HTML path.
 */
function isStandaloneSvg(markup: string): boolean {
  const content = templateContent(markup);
  let svgCount = 0;
  for (const node of content.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return false;
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const element = node as Element;
    if (element.namespaceURI !== SVG_NAMESPACE || element.tagName.toLowerCase() !== 'svg') {
      return false;
    }
    svgCount += 1;
  }
  return svgCount === 1;
}

function svgBlock(markup: string, id: string): MarkdownBlock | null {
  if (markup.length > MAX_SVG_SIZE) {
    return { kind: 'code', id, code: markup.trim(), language: XML_LANGUAGE };
  }
  const svg = sanitizeSvg(markup);
  return svg.trim() ? { kind: 'svg', id, svg } : null;
}

function codeBlock(token: Tokens.Code, id: string): MarkdownBlock {
  const language = (token.lang ?? '').trim().split(/\s+/)[0]?.toLowerCase() || undefined;
  const code = (token.escaped ? decodeEntities(token.text) : token.text).replace(/\n$/, '');
  if (language === MERMAID_LANGUAGE) {
    return { kind: 'mermaid', id, code };
  }
  return { kind: 'code', id, code, language };
}

function tableCell(cell: Tokens.TableCell, columnAlign: TableAlign): MarkdownTableCell {
  return {
    html: sanitizeHtml(markdown.Parser.parseInline(cell.tokens)),
    align: cell.align ?? columnAlign,
  };
}

function tableBlock(token: Tokens.Table, id: string): MarkdownBlock {
  return {
    kind: 'table',
    id,
    align: token.align,
    header: token.header.map((cell, column) => tableCell(cell, token.align[column] ?? null)),
    rows: token.rows.map((row) =>
      row.map((cell, column) => tableCell(cell, token.align[column] ?? null)),
    ),
  };
}

type ImageBlockData = Omit<Extract<MarkdownBlock, { kind: 'image' }>, 'id'>;

/** Extract a block-level image; paragraphs with any other content stay HTML. */
function imageBlock(token: Tokens.Paragraph): ImageBlockData | null {
  const significant = (token.tokens ?? []).filter(
    (child) => !(child.type === 'text' && (child as Tokens.Text).text.trim() === ''),
  );
  if (significant.length !== 1 || significant[0]?.type !== 'image') return null;
  const image = significant[0] as Tokens.Image;
  const title = image.title ? ` title="${escapeHtml(image.title)}"` : '';
  const raw = `<img src="${escapeHtml(image.href)}" alt="${escapeHtml(image.text)}"${title}>`;
  const element = templateContent(sanitizeHtml(raw)).querySelector('img');
  const src = element?.getAttribute('src');
  if (!element || !src) return null;
  return {
    kind: 'image',
    src,
    alt: element.getAttribute('alt') ?? image.text,
    title: element.getAttribute('title') || undefined,
  };
}

/**
 * Split markdown into renderable blocks. Tables, code fences, mermaid,
 * standalone SVG, and images become typed blocks so the viewer can wrap them
 * in React chrome; everything else stays sanitized HTML.
 */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  if (source.length > MAX_MARKDOWN_SIZE) {
    return [{ kind: 'plain', id: blockId(0), text: source }];
  }

  const tokens = markdown.lexer(source);
  const blocks: MarkdownBlock[] = [];
  let pending: Token[] = [];

  const flush = () => {
    if (pending.length === 0) return;
    const html = sanitizeHtml(markdown.parser(pending));
    pending = [];
    if (html.trim()) {
      blocks.push({ kind: 'html', id: blockId(blocks.length), html });
    }
  };

  for (const token of tokens) {
    if (token.type === 'code') {
      flush();
      blocks.push(codeBlock(token as Tokens.Code, blockId(blocks.length)));
      continue;
    }
    if (token.type === 'table') {
      flush();
      blocks.push(tableBlock(token as Tokens.Table, blockId(blocks.length)));
      continue;
    }
    if (token.type === 'html') {
      if (isStandaloneSvg(token.text)) {
        flush();
        const block = svgBlock(token.text, blockId(blocks.length));
        if (block) blocks.push(block);
        continue;
      }
      pending.push(token);
      continue;
    }
    if (token.type === 'paragraph') {
      if (isStandaloneSvg(token.raw)) {
        flush();
        const block = svgBlock(token.raw, blockId(blocks.length));
        if (block) blocks.push(block);
        continue;
      }
      const image = imageBlock(token as Tokens.Paragraph);
      if (image) {
        flush();
        blocks.push({ ...image, id: blockId(blocks.length) });
        continue;
      }
    }
    pending.push(token);
  }
  flush();
  return blocks;
}
