import type { LspLanguage } from './types';

/**
 * Highlight.js language ids that get Monaco intelligence, mapped to the
 * Monaco language and to a file name used when the project path is unknown.
 */
const LSP_LANGUAGES: Readonly<Record<string, LspLanguage>> = {
  typescript: { monacoLanguageId: 'typescript', fallbackFileName: 'untitled.ts' },
  javascript: { monacoLanguageId: 'javascript', fallbackFileName: 'untitled.js' },
  tsx: { monacoLanguageId: 'typescript', fallbackFileName: 'untitled.tsx' },
  jsx: { monacoLanguageId: 'javascript', fallbackFileName: 'untitled.jsx' },
};

/** Monaco language for a highlight.js language id, or undefined when it has no LSP support. */
export function lspLanguageFor(language: string | undefined): LspLanguage | undefined {
  if (!language) return undefined;
  return LSP_LANGUAGES[language];
}

/** Worker labels Monaco uses for the TypeScript language service. */
const TYPESCRIPT_WORKER_LABELS: ReadonlySet<string> = new Set(['typescript', 'javascript']);

/** Whether a Monaco worker label belongs to the TypeScript/JavaScript worker. */
export function isTypeScriptWorkerLabel(label: string): boolean {
  return TYPESCRIPT_WORKER_LABELS.has(label);
}
