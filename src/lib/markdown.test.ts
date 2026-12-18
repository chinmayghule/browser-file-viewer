import { describe, expect, it } from 'vitest';
import {
  MAX_MARKDOWN_SIZE,
  MAX_SVG_SIZE,
  parseMarkdownBlocks,
  sanitizeSvg,
  type MarkdownBlock,
} from './markdown';

function kinds(blocks: MarkdownBlock[]): string[] {
  return blocks.map((block) => block.kind);
}

const MIXED_SOURCE = [
  '# Title',
  '',
  '| a | b |',
  '| :- | -: |',
  '| **1** | 2 |',
  '',
  '```js',
  'const answer = 42;',
  '```',
  '',
  '```mermaid',
  'graph TD; A-->B',
  '```',
  '',
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>',
  '',
  '![alt text](https://example.com/image.png "Title")',
].join('\n');

describe('parseMarkdownBlocks', () => {
  it('renders headings and paragraphs as sanitized HTML', () => {
    const blocks = parseMarkdownBlocks('# Hello\n\nWorld');
    expect(kinds(blocks)).toEqual(['html']);
    const block = blocks[0];
    if (block?.kind !== 'html') throw new Error('expected html block');
    expect(block.html).toContain('<h1');
    expect(block.html).toContain('Hello');
    expect(block.html).toContain('<p>World</p>');
  });

  it('strips scripts and event handlers from inline HTML', () => {
    const blocks = parseMarkdownBlocks(
      'Safe\n\n<script>alert("x")</script>\n\n<img src="x" onerror="alert(1)">',
    );
    const html = blocks.map((block) => (block.kind === 'html' ? block.html : '')).join('');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).toContain('Safe');
  });

  it('splits tables, code, mermaid, SVG and images into typed blocks', () => {
    expect(kinds(parseMarkdownBlocks(MIXED_SOURCE))).toEqual([
      'html',
      'table',
      'code',
      'mermaid',
      'svg',
      'image',
    ]);
  });

  it('builds table cells with inline markdown and column alignment', () => {
    const blocks = parseMarkdownBlocks('| a | b |\n| :- | -: |\n| **1** | 2 |');
    const table = blocks[0];
    if (table?.kind !== 'table') throw new Error('expected table block');
    expect(table.align).toEqual(['left', 'right']);
    expect(table.header[0]?.align).toBe('left');
    expect(table.header[1]?.align).toBe('right');
    expect(table.rows[0]?.[0]?.html).toContain('<strong>1</strong>');
    expect(table.rows[0]?.[1]?.align).toBe('right');
  });

  it('keeps the fence language and source on code blocks', () => {
    const blocks = parseMarkdownBlocks('```ts\nconst answer = 42;\n```');
    const code = blocks[0];
    if (code?.kind !== 'code') throw new Error('expected code block');
    expect(code.language).toBe('ts');
    expect(code.code).toBe('const answer = 42;');
  });

  it('treats mermaid fences as mermaid blocks, not highlighted code', () => {
    const blocks = parseMarkdownBlocks('```mermaid\ngraph TD; A-->B\n```');
    expect(blocks[0]).toEqual({
      kind: 'mermaid',
      id: 'md-block-0',
      code: 'graph TD; A-->B',
    });
  });

  it('sanitizes standalone SVG before injecting it', () => {
    const blocks = parseMarkdownBlocks(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle r="4"/></svg>',
    );
    const block = blocks[0];
    if (block?.kind !== 'svg') throw new Error('expected svg block');
    expect(block.svg).not.toContain('<script');
    expect(block.svg).not.toContain('onload');
    expect(block.svg).toContain('<circle');
  });

  it('caps oversized SVG and falls back to code', () => {
    const huge = `<svg xmlns="http://www.w3.org/2000/svg">${'x'.repeat(MAX_SVG_SIZE)}</svg>`;
    const blocks = parseMarkdownBlocks(huge);
    const block = blocks[0];
    if (block?.kind !== 'code') throw new Error('expected code block');
    expect(block.language).toBe('xml');
  });

  it('extracts image attributes and drops unsafe URLs', () => {
    const [image] = parseMarkdownBlocks('![alt text](https://example.com/a.png "Title")');
    expect(image).toMatchObject({
      kind: 'image',
      src: 'https://example.com/a.png',
      alt: 'alt text',
      title: 'Title',
    });

    const unsafe = parseMarkdownBlocks('![alt](javascript:alert(1))');
    expect(unsafe.some((block) => block.kind === 'image')).toBe(false);
    const html = unsafe.map((block) => (block.kind === 'html' ? block.html : '')).join('');
    expect(html).not.toContain('javascript:');
  });

  it('opens links in a new tab safely', () => {
    const blocks = parseMarkdownBlocks('[example](https://example.com "Example")');
    const block = blocks[0];
    if (block?.kind !== 'html') throw new Error('expected html block');
    expect(block.html).toContain('href="https://example.com"');
    expect(block.html).toContain('title="Example"');
    expect(block.html).toContain('target="_blank"');
    expect(block.html).toContain('rel="noopener noreferrer"');
  });

  it('falls back to plain text above 1 MB', () => {
    const blocks = parseMarkdownBlocks('<'.repeat(MAX_MARKDOWN_SIZE + 1));
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.kind).toBe('plain');
  });
});

describe('sanitizeSvg', () => {
  it('removes scripts, event handlers and foreignObject', () => {
    const svg = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject><rect width="1" height="1"/></svg>',
    );
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('onload');
    expect(svg).not.toContain('foreignObject');
    expect(svg).toContain('<rect');
  });
});
