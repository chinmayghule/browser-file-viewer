import { Component, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createLspEditor } from '../../lib/lsp/editor';
import type { LspEditorHandle } from '../../lib/lsp/editor';
import { loadMonaco } from '../../lib/lsp/loader';
import type { LspEditorProps, MonacoApi } from '../../lib/lsp/types';

const DARK_THEME_CLASS = 'dark';

/** How long a mounted editor may show no text before falling back. */
const MONACO_RENDER_CHECK_MS = 5000;

/** A Monaco failure must never blank the file: fall back to plain highlighting. */
class EditorErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function readDocumentTheme(): 'light' | 'dark' {
  return document.documentElement.classList.contains(DARK_THEME_CLASS)
    ? 'dark'
    : 'light';
}

/** Follow the resolved theme that the app writes on the document element. */
function useDocumentTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState(readDocumentTheme);

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(readDocumentTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return theme;
}

interface MonacoCodeEditorProps extends Omit<LspEditorProps, 'fallback'> {
  monaco: MonacoApi;
  theme: 'light' | 'dark';
  onRenderFailed: () => void;
}

function MonacoCodeEditor({
  monaco,
  code,
  language,
  path,
  fontSize,
  wordWrap,
  theme,
  onRenderFailed,
}: MonacoCodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<LspEditorHandle | null>(null);
  const codeRef = useRef(code);
  codeRef.current = code;

  // Monaco can paint its frame with no text (seen on huge projects with the
  // TS worker running). Never leave the file blank: fall back instead.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const container = containerRef.current;
      if (!container) return;
      const rendered =
        container.querySelector('.view-lines')?.textContent?.length ?? 0;
      if (codeRef.current.length > 0 && rendered === 0) {
        console.warn(
          'Monaco rendered no text; falling back to plain highlighting.',
        );
        onRenderFailed();
      }
    }, MONACO_RENDER_CHECK_MS);
    return () => window.clearTimeout(timer);
  }, [onRenderFailed]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handle = createLspEditor(monaco, container, {
      value: code,
      languageId: language.monacoLanguageId,
      fallbackFileName: language.fallbackFileName,
      path,
      fontSize,
      wordWrap,
      theme,
    });
    handleRef.current = handle;
    return () => {
      handleRef.current = null;
      handle.dispose();
    };
    // Initial values only: later prop changes go through the effects below.
  }, [monaco, language, path]);

  useEffect(() => {
    handleRef.current?.updateValue(code);
  }, [code]);

  useEffect(() => {
    handleRef.current?.updateOptions({ fontSize, wordWrap });
  }, [fontSize, wordWrap]);

  useEffect(() => {
    handleRef.current?.setTheme(theme);
  }, [theme]);

  return <div ref={containerRef} className="min-h-0" data-testid="lsp-code-editor" />;
}

/**
 * Read-only Monaco editor with TypeScript intelligence, loaded on demand.
 * Renders the static highlighter until Monaco is ready (or forever, if it
 * cannot load), so the viewer never flashes empty.
 */
export function LspCodeEditor({
  code,
  language,
  path,
  fontSize,
  wordWrap,
  fallback,
}: LspEditorProps) {
  const [monaco, setMonaco] = useState<MonacoApi | null>(null);
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const theme = useDocumentTheme();

  useEffect(() => {
    let cancelled = false;
    void loadMonaco().then((bundle) => {
      if (!cancelled && bundle) setMonaco(bundle.monaco);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const onRenderFailed = useCallback(() => setFailedPath(path), [path]);

  if (!monaco || failedPath === path) return <>{fallback}</>;
  return (
    <EditorErrorBoundary key={path ?? 'no-path'} fallback={fallback}>
      <MonacoCodeEditor
        monaco={monaco}
        code={code}
        language={language}
        path={path}
        fontSize={fontSize}
        wordWrap={wordWrap}
        theme={theme}
        onRenderFailed={onRenderFailed}
      />
    </EditorErrorBoundary>
  );
}
