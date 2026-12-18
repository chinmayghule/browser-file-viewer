import {
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type UIEvent,
} from 'react';
import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Zoom/pan is only needed in fullscreen, so the library loads on demand. */
const Zoomable = lazy(() =>
  import('./Zoomable').then((module) => ({ default: module.Zoomable })),
);

/** Height of the proxy scrollbar strips, in px. */
const SCROLLBAR_BAR_HEIGHT = 14;
/** Scroll offsets within this many px count as "not overflowing". */
const OVERFLOW_TOLERANCE = 1;

const FULLSCREEN_BUTTON_LABEL = 'Open fullscreen';
const ZOOM_LOADING_LABEL = 'Loading zoom controls…';
const SCROLLBAR_TOP = 'top';
const SCROLLBAR_BOTTOM = 'bottom';

const DIALOG_CONTENT_CLASS =
  'flex h-[min(90dvh,60rem)] w-[min(96vw,80rem)] max-w-none flex-col gap-3 p-3 sm:max-w-none';

interface OverflowMetrics {
  width: number;
  overflowing: boolean;
}

/**
 * Track the content width and whether it overflows its viewport.
 * Re-measures after every render and on resize; guarded so a browser without
 * ResizeObserver (or jsdom) simply reports "no overflow".
 */
function useOverflowingWidth(
  contentRef: RefObject<HTMLDivElement | null>,
  viewportRef: RefObject<HTMLDivElement | null>,
): OverflowMetrics {
  const [metrics, setMetrics] = useState<OverflowMetrics>({ width: 0, overflowing: false });

  useLayoutEffect(() => {
    const content = contentRef.current;
    const viewport = viewportRef.current;
    if (!content || !viewport) return;

    const measure = () => {
      const width = content.scrollWidth;
      const overflowing = width > viewport.clientWidth + OVERFLOW_TOLERANCE;
      setMetrics((previous) =>
        previous.width === width && previous.overflowing === overflowing
          ? previous
          : { width, overflowing },
      );
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(viewport);
    return () => observer.disconnect();
  });

  return metrics;
}

interface ScrollbarBarProps {
  barRef: RefObject<HTMLDivElement | null>;
  width: number;
  label: string;
  position: typeof SCROLLBAR_TOP | typeof SCROLLBAR_BOTTOM;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
}

/**
 * A native horizontal scrollbar strip that mirrors the block's scroll
 * position. Sticky, so it stays at the viewport edge while a tall block
 * scrolls past.
 */
function ScrollbarBar({ barRef, width, label, position, onScroll }: ScrollbarBarProps) {
  return (
    <div
      ref={barRef}
      role="group"
      tabIndex={0}
      aria-label={`${label} horizontal scrollbar (${position})`}
      className={cn(
        'sticky z-10 overflow-x-auto overflow-y-hidden overscroll-x-contain bg-card',
        position === SCROLLBAR_TOP ? 'top-0' : 'bottom-0',
      )}
      style={{ height: SCROLLBAR_BAR_HEIGHT }}
      onScroll={onScroll}
    >
      <div aria-hidden="true" style={{ width, height: 1 }} />
    </div>
  );
}

export interface BlockProps {
  /** Accessible name for the block, e.g. "Table". */
  label: string;
  children: ReactNode;
  /** Content shown in the fullscreen overlay; defaults to children. */
  fullscreenContent?: ReactNode;
  /** Extra controls rendered in the block header. */
  toolbar?: ReactNode;
  /** Wrap fullscreen content in zoom/pan controls (mermaid, SVG). */
  zoomable?: boolean;
  /** Extra classes for the measured content wrapper. */
  contentClassName?: string;
}

/**
 * Chrome shared by every non-text markdown block: a labelled frame, synced
 * top/bottom horizontal scrollbars, and a fullscreen dialog.
 */
export function Block({
  label,
  children,
  fullscreenContent,
  toolbar,
  zoomable = false,
  contentClassName,
}: BlockProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const { width, overflowing } = useOverflowingWidth(contentRef, viewportRef);

  const syncScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const left = event.currentTarget.scrollLeft;
    for (const ref of [topBarRef, viewportRef, bottomBarRef]) {
      const node = ref.current;
      if (node && node !== event.currentTarget && node.scrollLeft !== left) {
        node.scrollLeft = left;
      }
    }
  }, []);

  const fullscreen = fullscreenContent ?? children;

  return (
    <figure className="not-prose my-4 rounded-lg border bg-card text-foreground" aria-label={label}>
      <figcaption className="flex items-center justify-between gap-2 border-b px-2 py-1">
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{label}</span>
        <div className="flex shrink-0 items-center gap-1">
          {toolbar}
          <Dialog>
            <DialogTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`${FULLSCREEN_BUTTON_LABEL}: ${label}`}
                />
              }
            >
              <Maximize2 aria-hidden="true" />
            </DialogTrigger>
            <DialogContent className={DIALOG_CONTENT_CLASS}>
              <DialogHeader className="pr-8">
                <DialogTitle>{label}</DialogTitle>
              </DialogHeader>
              {zoomable ? (
                <Suspense
                  fallback={
                    <p className="p-3 text-xs text-muted-foreground">{ZOOM_LOADING_LABEL}</p>
                  }
                >
                  <Zoomable label={label}>{fullscreen}</Zoomable>
                </Suspense>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-background p-3">
                  {fullscreen}
                </div>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </figcaption>
      {overflowing && (
        <ScrollbarBar
          barRef={topBarRef}
          width={width}
          label={label}
          position={SCROLLBAR_TOP}
          onScroll={syncScroll}
        />
      )}
      <div
        ref={viewportRef}
        role="group"
        tabIndex={0}
        aria-label={`${label} content`}
        className="overflow-x-auto"
        // The proxy bars above and below are the visible scrollbars.
        style={{ scrollbarWidth: 'none' }}
        onScroll={syncScroll}
      >
        <div ref={contentRef} className={cn('w-max min-w-full', contentClassName)}>
          {children}
        </div>
      </div>
      {overflowing && (
        <ScrollbarBar
          barRef={bottomBarRef}
          width={width}
          label={label}
          position={SCROLLBAR_BOTTOM}
          onScroll={syncScroll}
        />
      )}
    </figure>
  );
}
