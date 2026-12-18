import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Folder,
  FolderOpen,
  Pencil,
} from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  Tree,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
  visibleTreeRows,
  type TreeItemData,
  type TreeRow,
} from '@ui-sdk/react/tree';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileIcon } from '../FileIcon';
import { matchingEntries } from '../../lib/tree';
import type { FileNode } from '../../lib/types';
import { useViewerStore } from '../../state/store';

export interface FileTreeProps {
  tree: FileNode;
  /** Non-empty turns the tree into a flat, VS Code-like search result list. */
  searchQuery?: string;
}

/** One row's height, shared by the row style and the windowing math. */
export const FILE_TREE_ROW_HEIGHT = 24;
const OVERSCAN_ROWS = 6;
const FALLBACK_VIEWPORT_HEIGHT = 480;
const DRAG_ACTIVATION_DISTANCE = 6;
const ROOT_DROP_ID = '__root__';

interface PendingMove {
  fromPath: string;
  targetDirectory: string;
  newName?: string;
}

function toItems(node: FileNode): TreeItemData[] {
  return (node.children ?? []).map((child) =>
    child.kind === 'directory'
      ? { value: child.path, label: child.name, children: toItems(child) }
      : { value: child.path, label: child.name },
  );
}

function collectDirectories(node: FileNode, into: Set<string>): void {
  for (const child of node.children ?? []) {
    if (child.kind !== 'directory') continue;
    into.add(child.path);
    collectDirectories(child, into);
  }
}

function parentOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}

interface RowProps {
  row: TreeRow;
  canRename: boolean;
  canMove: boolean;
  renaming: boolean;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
  onStartRename: () => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
}

function Row({
  row,
  canRename,
  canMove,
  renaming,
  renameValue,
  onRenameValueChange,
  onStartRename,
  onCommitRename,
  onCancelRename,
}: RowProps) {
  const { item, index } = row;
  const isDirectory = item.children !== undefined;
  const drag = useDraggable({ id: item.value, disabled: !canMove });
  const drop = useDroppable({
    id: item.value,
    disabled: !canMove || !isDirectory,
  });
  const dropTargeted =
    drop.isOver && drag.active?.id !== undefined && drag.active.id !== item.value;

  return (
    <TreeItem
      value={item.value}
      label={item.label}
      className="absolute inset-x-0"
      style={{ top: index * FILE_TREE_ROW_HEIGHT }}
    >
      <TreeItemLabel className="block select-none" style={{ height: FILE_TREE_ROW_HEIGHT }}>
        {(state) => (
          <div
            ref={(node) => {
              drag.setNodeRef(node);
              drop.setNodeRef(node);
            }}
            onPointerDown={(event) => {
              const handler = drag.listeners?.onPointerDown;
              if (typeof handler === 'function') handler(event);
            }}
            className={`group flex h-full w-full items-center gap-1.5 rounded-sm pr-1 pl-[calc((var(--tree-level,1)-1)*var(--tree-indent)+6px)] ${
              drag.isDragging ? 'opacity-50' : ''
            } ${
              dropTargeted
                ? 'bg-accent ring-1 ring-ring ring-inset'
                : 'hover:bg-accent/60'
            }`}
          >
            {isDirectory ? (
              <TreeItemIndicator className="transition-transform data-expanded:rotate-90">
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </TreeItemIndicator>
            ) : (
              <span className="w-3.5 shrink-0" aria-hidden="true" />
            )}

            {isDirectory ? (
              state.expanded ? (
                <FolderOpen
                  className="size-3.5 shrink-0 text-icon-folder"
                  aria-hidden="true"
                />
              ) : (
                <Folder
                  className="size-3.5 shrink-0 text-icon-folder"
                  aria-hidden="true"
                />
              )
            ) : (
              <FileIcon path={item.value} className="size-3.5" />
            )}

            {renaming ? (
              <input
                className="h-5 min-w-0 flex-1 rounded border bg-background px-1 text-xs outline-none focus-visible:border-ring"
                aria-label={`Rename ${item.label}`}
                value={renameValue}
                autoFocus
                onChange={(event) => onRenameValueChange(event.target.value)}
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onFocus={(event) => event.currentTarget.select()}
                onBlur={onCancelRename}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') onCommitRename();
                  else if (event.key === 'Escape') onCancelRename();
                }}
              />
            ) : (
              <span className="min-w-0 truncate">{item.label}</span>
            )}

            {canRename && !renaming && (
              <button
                type="button"
                className="ml-auto hidden size-5 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground group-hover:grid focus-visible:grid focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={`Rename ${item.label}`}
                title="Rename"
                onClick={(event) => {
                  event.stopPropagation();
                  onStartRename();
                }}
              >
                <Pencil size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </TreeItemLabel>
    </TreeItem>
  );
}

export function FileTree({ tree, searchQuery = '' }: FileTreeProps) {
  const items = useMemo(() => toItems(tree), [tree]);
  const directories = useMemo(() => {
    const into = new Set<string>();
    collectDirectories(tree, into);
    return into;
  }, [tree]);

  const [expanded, setExpanded] = useState<string[]>([]);
  const rows = useMemo(
    () => visibleTreeRows(items, expanded),
    [items, expanded],
  );
  // While searching the tree becomes a flat, VS Code-like result list.
  const flatMatches = useMemo(
    () => (searchQuery.trim() ? matchingEntries(tree, searchQuery) : null),
    [tree, searchQuery],
  );

  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(
    FALLBACK_VIEWPORT_HEIGHT,
  );
  const rootDrop = useDroppable({ id: ROOT_DROP_ID });
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE },
    }),
  );
  const [dragged, setDragged] = useState<TreeItemData | null>(null);
  const [pending, setPending] = useState<PendingMove | null>(null);

  useEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;
    const measure = () =>
      setViewportHeight(element.clientHeight || FALLBACK_VIEWPORT_HEIGHT);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const activePath = useViewerStore((state) => state.activePath);
  const openFile = useViewerStore((state) => state.openFile);
  const loadDirectory = useViewerStore((state) => state.loadDirectory);
  const canRename = useViewerStore((state) => state.project?.mode === 'handle');
  const canMove = canRename;
  const moveEntry = useViewerStore((state) => state.moveEntry);

  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const cancelRename = () => {
    setRenamingPath(null);
    setRenameValue('');
  };

  const requestMove = (
    fromPath: string,
    targetDirectory: string,
    newName?: string,
  ) => {
    const name = newName ?? baseName(fromPath);
    if (targetDirectory === parentOf(fromPath) && name === baseName(fromPath)) {
      return;
    }
    if (
      targetDirectory === fromPath ||
      targetDirectory.startsWith(`${fromPath}/`)
    ) {
      return;
    }
    if (directories.has(fromPath)) {
      // Recursive folder copies get a confirmation first.
      setPending({ fromPath, targetDirectory, newName });
      return;
    }
    void moveEntry(fromPath, targetDirectory, newName);
  };

  const commitRename = (item: TreeItemData, isDirectory: boolean) => {
    const value = renameValue.trim();
    setRenamingPath(null);
    if (value && value !== item.label) {
      requestMove(item.value, parentOf(item.value), value);
    } else if (isDirectory) {
      // Nothing to do; keep the branch state untouched.
    }
  };

  const confirmPending = () => {
    const move = pending;
    setPending(null);
    if (move) void moveEntry(move.fromPath, move.targetDirectory, move.newName);
  };

  const maxScrollTop = Math.max(
    0,
    (flatMatches ? flatMatches.length : rows.length) * FILE_TREE_ROW_HEIGHT -
      viewportHeight,
  );
  const offset = Math.min(scrollTop, maxScrollTop);
  const firstRow = Math.max(
    0,
    Math.floor(offset / FILE_TREE_ROW_HEIGHT) - OVERSCAN_ROWS,
  );
  const lastRow = Math.min(
    flatMatches ? flatMatches.length : rows.length,
    Math.ceil((offset + viewportHeight) / FILE_TREE_ROW_HEIGHT) + OVERSCAN_ROWS,
  );

  if (flatMatches) {
    return (
      <div
        ref={scrollerRef}
        className="h-full overflow-auto"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        {flatMatches.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            No matching files.
          </p>
        ) : (
          <div
            className="relative"
            style={{ height: flatMatches.length * FILE_TREE_ROW_HEIGHT }}
          >
            {flatMatches.slice(firstRow, lastRow).map((match, index) => {
              const rowIndex = firstRow + index;
              const content = (
                <>
                  {match.kind === 'directory' ? (
                    <Folder
                      className="size-3.5 shrink-0 text-icon-folder"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileIcon path={match.path} className="size-3.5 shrink-0" />
                  )}
                  <span className="shrink-0 font-medium">{match.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {parentOf(match.path)}
                  </span>
                </>
              );
              const className =
                'absolute right-0 left-0 flex items-center gap-2 px-3 text-left text-xs';
              const style = {
                top: rowIndex * FILE_TREE_ROW_HEIGHT,
                height: FILE_TREE_ROW_HEIGHT,
              };
              return match.kind === 'file' ? (
                <button
                  key={match.path}
                  type="button"
                  className={`${className} hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
                  style={style}
                  title={match.path}
                  onClick={() => void openFile(match.path)}
                >
                  {content}
                </button>
              ) : (
                <div
                  key={match.path}
                  className={`${className} text-muted-foreground`}
                  style={style}
                  title={match.path}
                >
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const onDragStart = (event: DragStartEvent) => {
    const row = rows.find((entry) => entry.item.value === event.active.id);
    setDragged(row?.item ?? null);
  };

  const onDragEnd = (event: DragEndEvent) => {
    setDragged(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const target = String(over.id);
    requestMove(String(active.id), target === ROOT_DROP_ID ? '' : target);
  };

  return (
    <div
      ref={(node) => {
        scrollerRef.current = node;
        rootDrop.setNodeRef(node);
      }}
      className="h-full overflow-auto"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      {items.length === 0 ? (
        <p className="px-3 py-2 text-xs text-muted-foreground">
          No files in this project.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDragged(null)}
        >
          <Tree
            aria-label={tree.name || 'Project files'}
            className="relative text-xs"
            style={{ height: rows.length * FILE_TREE_ROW_HEIGHT }}
            items={items}
            mode="none"
            current={activePath ?? undefined}
            expanded={expanded}
            onExpandedChange={setExpanded}
            onAction={(value) => {
              if (!directories.has(value)) void openFile(value);
            }}
            loadChildren={(value) => loadDirectory(value)}
            onHighlight={(_value, { index }) => {
              const element = scrollerRef.current;
              if (!element || index < 0) return;
              const height = element.clientHeight || viewportHeight;
              const top = index * FILE_TREE_ROW_HEIGHT;
              if (top < element.scrollTop) {
                element.scrollTop = top;
              } else if (
                top + FILE_TREE_ROW_HEIGHT >
                element.scrollTop + height
              ) {
                element.scrollTop = top + FILE_TREE_ROW_HEIGHT - height;
              }
              setScrollTop(element.scrollTop);
            }}
          >
            {rows.slice(firstRow, lastRow).map((row) => (
              <Row
                key={row.item.value}
                row={row}
                canRename={canRename}
                canMove={canMove}
                renaming={renamingPath === row.item.value}
                renameValue={renameValue}
                onRenameValueChange={setRenameValue}
                onStartRename={() => {
                  setRenameValue(row.item.label);
                  setRenamingPath(row.item.value);
                }}
                onCommitRename={() =>
                  commitRename(row.item, row.item.children !== undefined)
                }
                onCancelRename={cancelRename}
              />
            ))}
          </Tree>
          <DragOverlay dropAnimation={null}>
            {dragged && (
              <div className="flex h-6 items-center gap-1.5 rounded-sm border bg-popover px-2 text-xs shadow">
                {directories.has(dragged.value) ? (
                  <Folder className="size-3.5 text-icon-folder" aria-hidden="true" />
                ) : (
                  <FileIcon path={dragged.value} className="size-3.5" />
                )}
                {dragged.label}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {pending?.newName ? 'Rename' : 'Move'}{' '}
              {pending && directories.has(pending.fromPath) ? 'folder' : 'file'}?
            </DialogTitle>
            <DialogDescription>
              {pending
                ? `${pending.fromPath} → ${pending.targetDirectory ? `${pending.targetDirectory}/` : ''}${pending.newName ?? baseName(pending.fromPath)}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            The copy is verified before the original is deleted. Large folders
            can take a while.
          </p>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={confirmPending}>
              {pending?.newName ? 'Rename' : 'Move'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
