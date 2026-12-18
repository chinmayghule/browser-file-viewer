import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('renders headings and paragraphs', () => {
    const html = renderMarkdown('# Hello\n\nWorld');
    expect(html).toContain('<h1');
    expect(html).toContain('Hello');
    expect(html).toContain('<p>World</p>');
  });

  it('strips scripts and event handlers', () => {
    const html = renderMarkdown(
      'Safe\n\n<script>alert("x")</script>\n\n<img src="x" onerror="alert(1)">',
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).toContain('Safe');
  });

  it('highlights fenced code with the fenced language', () => {
    const html = renderMarkdown('```js\nconst answer = 42;\n```');
    expect(html).toContain('class="hljs language-js"');
    expect(html).toContain('hljs-keyword');
  });

  it('escapes fenced code with an unknown language', () => {
    const html = renderMarkdown('```unknown\n<tag>\n```');
    expect(html).toContain('&lt;tag&gt;');
    expect(html).not.toContain('<tag>');
  });

  it('escapes code blocks without a language', () => {
    const html = renderMarkdown('    <indented>');
    expect(html).toContain('&lt;indented&gt;');
  });

  it('opens links in a new tab safely', () => {
    const html = renderMarkdown('[example](https://example.com "Example")');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('title="Example"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('renders gfm tables', () => {
    const html = renderMarkdown('| a | b |\n| - | - |\n| 1 | 2 |');
    expect(html).toContain('<table>');
    expect(html).toContain('<td>1</td>');
  });

  it('falls back to escaped text above 1 MB', () => {
    const huge = '<'.repeat(1024 * 1024 + 1);
    const html = renderMarkdown(huge);
    expect(html.startsWith('<pre>')).toBe(true);
    expect(html).toContain('&lt;');
  });
});
