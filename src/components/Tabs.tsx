import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToHorizontalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronLeft, ChevronRight, PanelLeft, PanelRight, X } from 'lucide-react';
import { FileIcon } from './FileIcon';
import type { OpenTab } from '../lib/types';
import { useViewerStore } from '../state/store';

const DRAG_ACTIVATION_DISTANCE = 5;
/** How far the arrow buttons scroll the strip per click. */
const TAB_SCROLL_STEP = 200;

function Tab({ tab, active }: { tab: OpenTab; active: boolean }) {
  const setActive = useViewerStore((state) => state.setActive);
  const closeTab = useViewerStore((state) => state.closeTab);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: tab.path });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex max-w-[var(--tab-max-width)] flex-none items-center border-r ${
        isDragging ? 'z-10 opacity-60' : ''
      } ${
        active
          ? 'bg-background text-foreground shadow-[inset_0_-2px_0_var(--primary)]'
          : 'text-muted-foreground hover:bg-muted'
      }`}
    >
      <button
        type="button"
        className="flex h-8 min-w-0 cursor-grab items-center rounded-none px-2.5 text-left text-inherit focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
        title={`${tab.path} (drag to reorder)`}
        onClick={() => setActive(tab.path)}
        {...attributes}
        {...listeners}
        role="tab"
        aria-selected={active}
      >
        <FileIcon path={tab.path} className="mr-1.5 size-3" />
        <span className="truncate">{tab.name}</span>
      </button>
      <button
        type="button"
        className="mr-1.5 grid size-4.5 flex-none place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={`Close ${tab.name}`}
        onClick={(event) => {
          event.stopPropagation();
          closeTab(tab.path);
        }}
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}

interface OverflowState {
  scrollable: boolean;
  atStart: boolean;
  atEnd: boolean;
}

const NO_OVERFLOW: OverflowState = { scrollable: false, atStart: true, atEnd: true };

export function Tabs() {
  const tabs = useViewerStore((state) => state.tabs);
  const activePath = useViewerStore((state) => state.activePath);
  const moveTab = useViewerStore((state) => state.moveTab);
  const toggleSidebar = useViewerStore((state) => state.toggleSidebar);
  const sidebarOpen = useViewerStore((state) => state.sidebarOpen);
  const sidebarSide = useViewerStore((state) => state.settings.sidebarSide);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const stripRef = useRef<HTMLDivElement | null>(null);
  const [overflow, setOverflow] = useState<OverflowState>(NO_OVERFLOW);
  const [panning, setPanning] = useState(false);

  const updateOverflow = useCallback(() => {
    const element = stripRef.current;
    if (!element) return;
    const scrollable = element.scrollWidth > element.clientWidth + 1;
    setOverflow({
      scrollable,
      atStart: element.scrollLeft <= 1,
      atEnd: element.scrollLeft + element.clientWidth >= element.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    updateOverflow();
    const element = stripRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(element);
    return () => observer.disconnect();
  }, [updateOverflow, tabs.length]);

  // React's wheel listener is passive; a native one can stop the vertical
  // wheel from scrolling the page while the strip scrolls horizontally.
  useEffect(() => {
    const element = stripRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (element.scrollWidth <= element.clientWidth) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      element.scrollLeft += event.deltaY;
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [tabs.length]);

  const panStart = useRef<{ x: number; left: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 1) return;
    const element = stripRef.current;
    if (!element) return;
    // Also suppresses Firefox's middle-click autoscroll.
    event.preventDefault();
    panStart.current = { x: event.clientX, left: element.scrollLeft };
    element.setPointerCapture(event.pointerId);
    setPanning(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panStart.current;
    const element = stripRef.current;
    if (!pan || !element) return;
    element.scrollLeft = pan.left - (event.clientX - pan.x);
  };

  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panStart.current) return;
    panStart.current = null;
    setPanning(false);
    stripRef.current?.releasePointerCapture(event.pointerId);
  };

  const scrollStrip = (delta: number) => {
    stripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = tabs.findIndex((tab) => tab.path === active.id);
    const to = tabs.findIndex((tab) => tab.path === over.id);
    if (from !== -1 && to !== -1) moveTab(from, to);
  };

  const ToggleIcon = sidebarSide === 'left' ? PanelLeft : PanelRight;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToHorizontalAxis]}
      onDragEnd={onDragEnd}
    >
      <SortableContext
        items={tabs.map((tab) => tab.path)}
        strategy={horizontalListSortingStrategy}
      >
        <div className="flex items-stretch border-b bg-muted/40 text-xs">
          <div className="flex flex-none items-center px-1">
            <button
              type="button"
              className="grid size-6 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label="Toggle sidebar"
              aria-pressed={sidebarOpen}
              title="Toggle sidebar (Ctrl+B)"
              onClick={toggleSidebar}
            >
              <ToggleIcon size={14} aria-hidden="true" />
            </button>
          </div>
          <div
            ref={stripRef}
            className={`tab-strip flex min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden ${
              panning ? 'cursor-grabbing select-none' : ''
            }`}
            role="tablist"
            aria-label="Open files"
            onScroll={updateOverflow}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPan}
            onPointerCancel={endPan}
          >
            {tabs.map((tab) => (
              <Tab key={tab.path} tab={tab} active={tab.path === activePath} />
            ))}
          </div>
          {overflow.scrollable && (
            <div className="flex flex-none items-center border-l px-0.5">
              <button
                type="button"
                className="grid size-6 place-items-center rounded-sm text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label="Scroll tabs left"
                disabled={overflow.atStart}
                onClick={() => scrollStrip(-TAB_SCROLL_STEP)}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="grid size-6 place-items-center rounded-sm text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label="Scroll tabs right"
                disabled={overflow.atEnd}
                onClick={() => scrollStrip(TAB_SCROLL_STEP)}
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </SortableContext>
    </DndContext>
  );
}
