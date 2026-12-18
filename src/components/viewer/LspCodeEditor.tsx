import { Component, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createLspEditor } from '../../lib/lsp/editor';
import type { LspEditorHandle } from '../../lib/lsp/editor';
import { loadMonaco } from '../../lib/lsp/loader';
import type { LspEditorProps, MonacoApi } from '../../lib/lsp/types';

const DARK_THEME_CLASS = 'dark';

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
}

function MonacoCodeEditor({
  monaco,
  code,
  language,
  path,
  fontSize,
  wordWrap,
  theme,
}: MonacoCodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<LspEditorHandle | null>(null);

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

  if (!monaco) return <>{fallback}</>;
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
      />
    </EditorErrorBoundary>
  );
}
