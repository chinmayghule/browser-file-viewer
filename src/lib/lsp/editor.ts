import type { editor as MonacoEditor, Uri as MonacoUri } from 'monaco-editor/editor/editor.api.js';
import type { LspEditorSettings, MonacoApi } from './types';

/** Models are virtual files; the scheme only needs to be stable and unique. */
export const MODEL_URI_SCHEME = 'bfv';
export const MODEL_URI_AUTHORITY = 'viewer';

/** Built-in Monaco themes, chosen from the document theme. */
const MONACO_LIGHT_THEME = 'vs';
const MONACO_DARK_THEME = 'vs-dark';

const EDITOR_OPTIONS = {
  readOnly: true,
  // The default ('editable') hides marker decorations in read-only editors.
  renderValidationDecorations: 'on',
  lineNumbers: 'on',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true,
  fontFamily: "'Cascadia Code Variable', ui-monospace, SFMono-Regular, Menlo, monospace",
  renderLineHighlight: 'none',
  wrappingIndent: 'none',
  stickyScroll: { enabled: false },
  ariaLabel: 'Code viewer (read only)',
} satisfies MonacoEditor.IStandaloneEditorConstructionOptions;

export interface LspEditorOptions extends LspEditorSettings {
  value: string;
  languageId: string;
  fallbackFileName: string;
  path: string | null;
  theme: 'light' | 'dark';
}

/** Imperative handle so React can update and dispose the editor. */
export interface LspEditorHandle {
  updateValue(value: string): void;
  updateOptions(options: LspEditorSettings): void;
  setTheme(theme: 'light' | 'dark'): void;
  dispose(): void;
}

function modelUri(
  monaco: MonacoApi,
  path: string | null,
  fallbackFileName: string,
): MonacoUri {
  return monaco.Uri.from({
    scheme: MODEL_URI_SCHEME,
    authority: MODEL_URI_AUTHORITY,
    path: `/${path ?? fallbackFileName}`,
  });
}

function applyTheme(monaco: MonacoApi, theme: 'light' | 'dark'): void {
  monaco.editor.setTheme(theme === 'dark' ? MONACO_DARK_THEME : MONACO_LIGHT_THEME);
}

/**
 * Create the read-only editor for one open file. The caller owns the returned
 * handle: disposing it disposes both the editor and its model, so no hidden
 * model survives a tab switch.
 */
export function createLspEditor(
  monaco: MonacoApi,
  container: HTMLElement,
  options: LspEditorOptions,
): LspEditorHandle {
  applyTheme(monaco, options.theme);
  const model = monaco.editor.createModel(
    options.value,
    options.languageId,
    modelUri(monaco, options.path, options.fallbackFileName),
  );
  const editor = monaco.editor.create(container, {
    ...EDITOR_OPTIONS,
    model,
    fontSize: options.fontSize,
    wordWrap: options.wordWrap ? 'on' : 'off',
  });

  // The outer viewer scrolls the page, so the editor is exactly as tall as its
  // content; there is no nested scroll area and no polling for the size.
  const syncHeight = () => {
    container.style.height = `${editor.getContentHeight()}px`;
  };
  const contentSizeListener = editor.onDidContentSizeChange(syncHeight);
  syncHeight();

  return {
    updateValue(value) {
      if (model.getValue() !== value) model.setValue(value);
    },
    updateOptions({ fontSize, wordWrap }) {
      editor.updateOptions({ fontSize, wordWrap: wordWrap ? 'on' : 'off' });
    },
    setTheme(theme) {
      applyTheme(monaco, theme);
    },
    dispose() {
      contentSizeListener.dispose();
      editor.dispose();
      model.dispose();
    },
  };
}
