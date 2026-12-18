import type { editor as MonacoEditor, Uri as MonacoUri } from 'monaco-editor/editor/editor.api.js';
import type { LspEditorSettings, MonacoApi } from './types';

/** Models are virtual files; the scheme only needs to be stable and unique. */
export const MODEL_URI_SCHEME = 'bfv';
export const MODEL_URI_AUTHORITY = 'viewer';

/** Built-in Monaco themes, chosen from the document theme. */
const MONACO_LIGHT_THEME = 'vs';
const MONACO_DARK_THEME = 'vs-dark';

/** Guards against zero or absurd content heights while layout settles. */
const MIN_EDITOR_HEIGHT = 120;
const MAX_EDITOR_HEIGHT = 2_000_000;

const EDITOR_OPTIONS = {
  readOnly: true,
  // The default ('editable') hides marker decorations in read-only editors.
  renderValidationDecorations: 'on',
  lineNumbers: 'on',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true,
  // The editor is sized to its content and never scrolls itself; the viewer
  // around it does. Without this Monaco swallows wheel events over the text,
  // so the page cannot be scrolled (Firefox, where the events don't leak).
  scrollbar: { alwaysConsumeMouseWheel: false },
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
  const uri = modelUri(monaco, options.path, options.fallbackFileName);
  // A crashed editor can leave its model behind; a duplicate URI would throw.
  monaco.editor.getModel(uri)?.dispose();
  const model = monaco.editor.createModel(options.value, options.languageId, uri);
  const editor = monaco.editor.create(container, {
    ...EDITOR_OPTIONS,
    model,
    fontSize: options.fontSize,
    wordWrap: options.wordWrap ? 'on' : 'off',
  });

  // The outer viewer scrolls the page, so the editor is exactly as tall as its
  // content; there is no nested scroll area and no polling for the size.
  let disposed = false;
  let lastHeight = -1;
  const syncHeight = () => {
    const height = Math.min(
      Math.max(editor.getContentHeight(), MIN_EDITOR_HEIGHT),
      MAX_EDITOR_HEIGHT,
    );
    if (height === lastHeight) return;
    lastHeight = height;
    container.style.height = `${height}px`;
    editor.layout();
  };
  const contentSizeListener = editor.onDidContentSizeChange(syncHeight);
  syncHeight();
  // Fonts can load after the first measure; re-layout once they are ready.
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (!disposed) syncHeight();
    });
  }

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
      disposed = true;
      contentSizeListener.dispose();
      editor.dispose();
      model.dispose();
    },
  };
}
