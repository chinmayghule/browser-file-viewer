// File-type classification for the tree and tab icons. Modelled on the old
// React app's highlight.ts, minus the highlight.js registry: the editor gets
// its languages from CodeMirror, this only picks a glyph tone.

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
}

const LANGUAGE_BY_FILENAME: Record<string, string> = {
  dockerfile: 'bash',
  makefile: 'bash',
  gnumakefile: 'bash',
}

const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdx'])

/** Images the viewer can preview: SVG is text, the rest stream as bytes. */
const IMAGE_EXTENSIONS = new Set(['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico'])

const BINARY_EXTENSIONS = new Set([
  // images
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'tif', 'tiff', 'heic', 'heif',
  // documents
  'pdf',
  // fonts
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  // archives
  'zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'jar',
  // audio
  'mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus',
  // video
  'mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v',
  // office
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  // binaries
  'wasm', 'exe', 'dll', 'so', 'dylib', 'bin', 'class', 'pyc', 'db', 'sqlite',
])

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).toLowerCase()
}

function extensionOf(path: string): string | undefined {
  const name = fileName(path)
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return undefined
  return name.slice(dot + 1)
}

/** Language family for a path, or undefined when the type is unknown. */
export function languageForPath(path: string): string | undefined {
  const special = LANGUAGE_BY_FILENAME[fileName(path)]
  if (special) return special
  const extension = extensionOf(path)
  return extension ? LANGUAGE_BY_EXTENSION[extension] : undefined
}

export function isMarkdownPath(path: string): boolean {
  const extension = extensionOf(path)
  return extension !== undefined && MARKDOWN_EXTENSIONS.has(extension)
}

export function isBinaryPath(path: string): boolean {
  const extension = extensionOf(path)
  return extension !== undefined && BINARY_EXTENSIONS.has(extension)
}

/** True for every image the viewer previews, SVG included. */
export function isImagePath(path: string): boolean {
  const extension = extensionOf(path)
  return extension !== undefined && IMAGE_EXTENSIONS.has(extension)
}

/** SVG is text, so its preview can keep a code view next to it. */
export function isSvgPath(path: string): boolean {
  return extensionOf(path) === 'svg'
}

/** Raster images have no text view: the preview is the only view. */
export function isRasterImagePath(path: string): boolean {
  return isImagePath(path) && !isSvgPath(path)
}

export type FileIconKind = 'markdown' | 'code' | 'data' | 'media' | 'text'

const DATA_LANGUAGES = new Set(['json', 'yaml', 'sql', 'diff'])

/** Coarse category that decides an icon's color. */
export function fileIconKindForPath(path: string): FileIconKind {
  if (isMarkdownPath(path)) return 'markdown'
  if (isImagePath(path) || isBinaryPath(path)) return 'media'
  const language = languageForPath(path)
  if (!language) return 'text'
  return DATA_LANGUAGES.has(language) ? 'data' : 'code'
}
