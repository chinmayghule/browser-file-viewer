import { useEffect, useId, useRef, useState } from 'react';
import { sanitizeMermaidSvg } from '../../../lib/markdown';
import { Block } from './Block';

const LABEL_MERMAID = 'Mermaid diagram';
const LOADING_TEXT = 'Rendering diagram…';
const ERROR_PREFIX = 'Diagram could not be rendered';

type MermaidState =
  | { status: 'loading' }
  | { status: 'ready'; svg: string }
  | { status: 'error'; message: string };

function currentMermaidTheme(): 'default' | 'dark' {
  return typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'default';
}

/**
 * Mermaid emits width="100%" plus a max-width style. Inside the measured
 * max-content wrapper that collapses the diagram, so pin it to its viewBox
 * size instead; wide diagrams then scroll rather than shrink.
 */
function sizeMermaidSvg(svg: string): string {
  const template = document.createElement('template');
  template.innerHTML = svg;
  const root = template.content.querySelector('svg');
  if (root) {
    const viewBox = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number) ?? [];
    const width = viewBox[2];
    const height = viewBox[3];
    if (width && height) {
      root.setAttribute('width', String(width));
      root.setAttribute('height', String(height));
      root.style.maxWidth = 'none';
    }
  }
  return template.innerHTML;
}

/**
 * Mermaid code fence. The mermaid bundle is imported only when this block
 * mounts, rendered locally, and the resulting SVG is sanitized before it is
 * injected. Parse errors fall back to the code plus a note.
 */
export function MermaidBlock({ code }: { code: string }) {
  const reactId = useId();
  const renderCount = useRef(0);
  const [state, setState] = useState<MermaidState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    renderCount.current += 1;
    const id = `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}-${renderCount.current}`;
    setState({ status: 'loading' });

    void (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: currentMermaidTheme(),
        });
        const { svg } = await mermaid.render(id, code);
        if (!cancelled) {
          setState({ status: 'ready', svg: sizeMermaidSvg(sanitizeMermaidSvg(svg)) });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        // Mermaid leaves its scratch element behind when parsing fails.
        document.getElementById(`d${id}`)?.remove();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  const content =
    state.status === 'ready' ? (
      <div
        className="flex items-center justify-center p-3 [&_svg]:h-auto"
        dangerouslySetInnerHTML={{ __html: state.svg }}
      />
    ) : state.status === 'error' ? (
      <div className="space-y-2 p-3">
        <p role="alert" className="text-xs text-destructive">
          {ERROR_PREFIX}: {state.message}
        </p>
        <pre className="m-0 overflow-auto rounded border bg-muted/30 p-2 font-mono text-xs">
          {code}
        </pre>
      </div>
    ) : (
      <p role="status" className="p-3 text-xs text-muted-foreground">
        {LOADING_TEXT}
      </p>
    );

  return (
    <Block
      label={LABEL_MERMAID}
      zoomable={state.status === 'ready'}
      fullscreenContent={content}
    >
      {content}
    </Block>
  );
}
