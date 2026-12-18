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
import { X } from 'lucide-react';
import { FileIcon } from './FileIcon';
import type { OpenTab } from '../lib/types';
import { useViewerStore } from '../state/store';

const DRAG_ACTIVATION_DISTANCE = 5;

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

export function Tabs() {
  const tabs = useViewerStore((state) => state.tabs);
  const activePath = useViewerStore((state) => state.activePath);
  const moveTab = useViewerStore((state) => state.moveTab);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  if (tabs.length === 0) return null;

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = tabs.findIndex((tab) => tab.path === active.id);
    const to = tabs.findIndex((tab) => tab.path === over.id);
    if (from !== -1 && to !== -1) moveTab(from, to);
  };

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
        <div
          className="flex items-stretch overflow-x-auto overflow-y-hidden border-b bg-muted/40 text-xs"
          role="tablist"
          aria-label="Open files"
        >
          {tabs.map((tab) => (
            <Tab key={tab.path} tab={tab} active={tab.path === activePath} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
