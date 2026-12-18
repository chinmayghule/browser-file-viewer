import { describe, expect, it } from 'vitest';
import {
  MAX_HIGHLIGHT_LINES,
  MAX_HIGHLIGHT_SIZE,
  escapeHtml,
  highlightCode,
  isBinaryPath,
  isMarkdownPath,
  languageForPath,
} from './highlight';

describe('languageForPath', () => {
  it('maps common extensions', () => {
    expect(languageForPath('src/app.ts')).toBe('typescript');
    expect(languageForPath('src/app.tsx')).toBe('typescript');
    expect(languageForPath('src/app.js')).toBe('javascript');
    expect(languageForPath('src/app.jsx')).toBe('javascript');
    expect(languageForPath('README.md')).toBe('markdown');
    expect(languageForPath('styles/site.css')).toBe('css');
    expect(languageForPath('index.html')).toBe('xml');
    expect(languageForPath('data.json')).toBe('json');
    expect(languageForPath('main.py')).toBe('python');
    expect(languageForPath('lib.rs')).toBe('rust');
    expect(languageForPath('server.go')).toBe('go');
    expect(languageForPath('schema.sql')).toBe('sql');
    expect(languageForPath('header.h')).toBe('c');
    expect(languageForPath('main.cpp')).toBe('cpp');
    expect(languageForPath('change.patch')).toBe('diff');
  });

  it('maps special filenames', () => {
    expect(languageForPath('Dockerfile')).toBe('bash');
    expect(languageForPath('deploy/Makefile')).toBe('bash');
  });

  it('ignores case and returns undefined for unknown types', () => {
    expect(languageForPath('SRC/APP.TS')).toBe('typescript');
    expect(languageForPath('notes.unknown')).toBeUndefined();
    expect(languageForPath('LICENSE')).toBeUndefined();
    expect(languageForPath('.gitignore')).toBeUndefined();
  });
});

describe('isMarkdownPath', () => {
  it('recognizes markdown extensions', () => {
    expect(isMarkdownPath('README.md')).toBe(true);
    expect(isMarkdownPath('docs/guide.markdown')).toBe(true);
    expect(isMarkdownPath('docs/page.mdx')).toBe(true);
  });

  it('rejects other files', () => {
    expect(isMarkdownPath('notes.txt')).toBe(false);
    expect(isMarkdownPath('src/app.ts')).toBe(false);
  });
});

describe('isBinaryPath', () => {
  it('recognizes binary extensions', () => {
    expect(isBinaryPath('logo.png')).toBe(true);
    expect(isBinaryPath('manual.pdf')).toBe(true);
    expect(isBinaryPath('font.woff2')).toBe(true);
    expect(isBinaryPath('archive.zip')).toBe(true);
    expect(isBinaryPath('module.wasm')).toBe(true);
  });

  it('treats text files as text', () => {
    expect(isBinaryPath('src/app.ts')).toBe(false);
    expect(isBinaryPath('README.md')).toBe(false);
    expect(isBinaryPath('LICENSE')).toBe(false);
  });
});

describe('escapeHtml', () => {
  it('escapes html-sensitive characters', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('highlightCode', () => {
  it('returns escaped text when no language is given', () => {
    expect(highlightCode('<div>')).toBe('&lt;div&gt;');
  });

  it('never auto-detects a language', () => {
    expect(highlightCode('const answer = 42;')).toBe('const answer = 42;');
  });

  it('highlights a registered language', () => {
    const html = highlightCode('const answer = 42;', 'javascript');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('42');
  });

  it('resolves highlight.js aliases', () => {
    expect(highlightCode('const answer = 42;', 'js')).toContain('hljs-keyword');
  });

  it('escapes unknown languages', () => {
    expect(highlightCode('<tag>', 'not-a-language')).toBe('&lt;tag&gt;');
  });

  it('skips files above the size limit', () => {
    const huge = '<'.repeat(MAX_HIGHLIGHT_SIZE + 1);
    const html = highlightCode(huge, 'javascript');
    expect(html.startsWith('&lt;')).toBe(true);
    expect(html).not.toContain('hljs-');
  });

  it('skips files above the line limit', () => {
    const manyLines = 'const value = 1;\n'.repeat(MAX_HIGHLIGHT_LINES + 1);
    const html = highlightCode(manyLines, 'javascript');
    expect(html).not.toContain('hljs-');
    expect(html).toContain('const value = 1;');
  });
});
