import type { ReactNode } from 'react';
import type * as Monaco from 'monaco-editor/editor/editor.api.js';

/** Monaco's namespace object as bundled by the lazy loader. */
export type MonacoApi = typeof Monaco;

/** What the lazy Monaco loader resolves to. */
export interface MonacoBundle {
  monaco: MonacoApi;
}

/** A language the viewer hands to Monaco for TS/JS intelligence. */
export interface LspLanguage {
  /** Monaco language id, which selects the TypeScript worker. */
  monacoLanguageId: 'typescript' | 'javascript';
  /** File name used for the model URI when no project path is known. */
  fallbackFileName: string;
}

/** Visual settings shared by the static view and the Monaco editor. */
export interface LspEditorSettings {
  fontSize: number;
  wordWrap: boolean;
}

/** Props for the Monaco-backed code view. */
export interface LspEditorProps extends LspEditorSettings {
  code: string;
  language: LspLanguage;
  path: string | null;
  /** Shown until Monaco has loaded, or forever when it cannot load. */
  fallback: ReactNode;
}
