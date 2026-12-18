import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

/** Largest file that is still syntax highlighted; bigger files render as plain text. */
export const MAX_HIGHLIGHT_SIZE = 512 * 1024;
/** Largest line count that is still syntax highlighted. */
export const MAX_HIGHLIGHT_LINES = 20000;

const LANGUAGES = {
  bash,
  c,
  cpp,
  css,
  diff,
  go,
  java,
  javascript,
  json,
  markdown,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
};

for (const [name, language] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, language);
}

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  css: 'css',
  html: 'xml',
  htm: 'xml',
  xml: 'xml',
  svg: 'xml',
  md: 'markdown',
  markdown: 'markdown',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  py: 'python',
  yml: 'yaml',
  yaml: 'yaml',
  rs: 'rust',
  go: 'go',
  java: 'java',
  sql: 'sql',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  hxx: 'cpp',
  diff: 'diff',
  patch: 'diff',
};

const LANGUAGE_BY_FILENAME: Record<string, string> = {
  dockerfile: 'bash',
  makefile: 'bash',
  gnumakefile: 'bash',
};

const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdx']);

const BINARY_EXTENSIONS = new Set([
  // images
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'avif',
  'bmp',
  'ico',
  'tif',
  'tiff',
  'heic',
  'heif',
  // documents
  'pdf',
  // fonts
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  // archives
  'zip',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'xz',
  '7z',
  'rar',
  'jar',
  // audio
  'mp3',
  'wav',
  'ogg',
  'oga',
  'flac',
  'm4a',
  'aac',
  'opus',
  // video
  'mp4',
  'webm',
  'mov',
  'avi',
  'mkv',
  'm4v',
  // office
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  // binaries
  'wasm',
  'exe',
  'dll',
  'so',
  'dylib',
  'bin',
  'class',
  'pyc',
  'db',
  'sqlite',
]);

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape text so it is safe to inject as HTML. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).toLowerCase();
}

function extensionOf(path: string): string | undefined {
  const name = fileName(path);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return undefined;
  return name.slice(dot + 1);
}

/** Highlight.js language for a path, or undefined when the type is unknown. */
export function languageForPath(path: string): string | undefined {
  const special = LANGUAGE_BY_FILENAME[fileName(path)];
  if (special) return special;
  const extension = extensionOf(path);
  return extension ? LANGUAGE_BY_EXTENSION[extension] : undefined;
}

export function isMarkdownPath(path: string): boolean {
  const extension = extensionOf(path);
  return extension !== undefined && MARKDOWN_EXTENSIONS.has(extension);
}

export function isBinaryPath(path: string): boolean {
  const extension = extensionOf(path);
  return extension !== undefined && BINARY_EXTENSIONS.has(extension);
}

export type FileIconKind = 'markdown' | 'code' | 'data' | 'media' | 'text';

const DATA_LANGUAGES = new Set(['json', 'yaml', 'sql', 'diff']);

/** Coarse category for coloring file icons. */
export function fileIconKindForPath(path: string): FileIconKind {
  if (isMarkdownPath(path)) return 'markdown';
  if (isBinaryPath(path)) return 'media';
  const language = languageForPath(path);
  if (!language) return 'text';
  return DATA_LANGUAGES.has(language) ? 'data' : 'code';
}

function exceedsHighlightLimits(code: string): boolean {
  if (code.length > MAX_HIGHLIGHT_SIZE) return true;
  let lines = 1;
  for (let index = 0; index < code.length; index += 1) {
    if (code.charCodeAt(index) === 10) {
      lines += 1;
      if (lines > MAX_HIGHLIGHT_LINES) return true;
    }
  }
  return false;
}

/**
 * Highlight code as HTML (inner markup only, already escaped).
 * Falls back to escaped plain text for unknown languages, huge input, or errors.
 * Never auto-detects the language.
 */
export function highlightCode(code: string, language?: string): string {
  if (!language || !hljs.getLanguage(language) || exceedsHighlightLimits(code)) {
    return escapeHtml(code);
  }
  try {
    return hljs.highlight(code, { language, ignoreIllegals: true }).value;
  } catch {
    return escapeHtml(code);
  }
}
