import { useRef } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { ViewerProps } from '../../lib/types';
import { isBinaryPath, isMarkdownPath, languageForPath } from '../../lib/highlight';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CodeView } from './CodeView';
import { MarkdownPreview } from './MarkdownPreview';
import { ZoomControl } from './ZoomControl';

export function Viewer({
  path,
  content,
  mode,
  fontSize,
  wordWrap,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomChange,
  onToggleMode,
  onReloadFile,
}: ViewerProps) {
  const markdown = isMarkdownPath(path);
  const binary = isBinaryPath(path);
  const showPreview = markdown && mode === 'preview';
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Monaco keeps scroll keys for itself even when it has nothing to scroll
  // (it is sized to its content). Hand the paging keys to the viewer instead.
  const onScrollKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (
      !(event.target instanceof HTMLElement) ||
      !event.target.closest('.monaco-editor')
    ) {
      return;
    }
    const scroller = scrollRef.current;
    if (!scroller) return;
    const page = scroller.clientHeight * 0.9;
    const back = event.key === 'PageUp' || (event.key === ' ' && event.shiftKey);
    const forward =
      event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey);
    if (!back && !forward) return;
    scroller.scrollBy({ top: back ? -page : page });
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-card px-4 py-1.5">
        <span
          className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground"
          title={path}
        >
          {path}
        </span>
        <ZoomControl
          zoom={zoom}
          onZoomIn={onZoomIn}
          onZoomOut={onZoomOut}
          onZoomChange={onZoomChange}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Reload file from disk"
          title="Reload file from disk"
          onClick={onReloadFile}
        >
          <RotateCcw aria-hidden="true" />
        </Button>
        {markdown && (
          <Button
            variant={mode === 'preview' ? 'secondary' : 'outline'}
            size="sm"
            aria-pressed={mode === 'preview'}
            onClick={onToggleMode}
          >
            Preview
          </Button>
        )}
      </header>
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto"
        onKeyDownCapture={onScrollKeyDown}
      >
        <div style={{ zoom, '--file-zoom': zoom } as CSSProperties} className="min-h-full">
          {binary ? (
            <div
              className="m-4 rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground"
              role="note"
            >
              Binary file - preview not available.
            </div>
          ) : showPreview ? (
            <MarkdownPreview source={content} fontSize={fontSize} />
          ) : (
            <CodeView
              code={content}
              language={languageForPath(path)}
              fontSize={fontSize}
              wordWrap={wordWrap}
            />
          )}
        </div>
      </div>
    </div>
  );
}
