import { useMemo, useState } from 'react';
import {
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Pencil,
} from 'lucide-react';
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
  type TreeItemData,
} from '@ui-sdk/react/tree';
import type { FileNode } from '../../lib/types';
import { useViewerStore } from '../../state/store';

export interface FileTreeProps {
  tree: FileNode;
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

function Items({ items }: { items: TreeItemData[] }) {
  const canRename = useViewerStore((state) => state.project?.mode === 'handle');
  const renameFile = useViewerStore((state) => state.renameFile);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  return items.map((item) => {
    const isDirectory = item.children !== undefined;
    const renaming = renamingPath === item.value;

    const cancelRename = () => {
      setRenamingPath(null);
      setRenameValue('');
    };

    const commitRename = () => {
      const value = renameValue.trim();
      setRenamingPath(null);
      if (value && value !== item.label) void renameFile(item.value, value);
    };

    return (
      <TreeItem key={item.value} value={item.value} label={item.label}>
        <TreeItemLabel className="group flex h-6 cursor-pointer items-center gap-1.5 rounded-sm pr-1 pl-[calc((var(--tree-level,1)-1)*12px+6px)] select-none hover:bg-accent/60">
          {(state) => (
            <>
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
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <Folder
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                )
              ) : (
                <FileText
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}

              {renaming ? (
                <input
                  className="h-5 min-w-0 flex-1 rounded border bg-background px-1 text-xs outline-none focus-visible:border-ring"
                  aria-label={`Rename ${item.label}`}
                  value={renameValue}
                  autoFocus
                  onChange={(event) => setRenameValue(event.target.value)}
                  onClick={(event) => event.stopPropagation()}
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={cancelRename}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === 'Enter') commitRename();
                    else if (event.key === 'Escape') cancelRename();
                  }}
                />
              ) : (
                <span className="min-w-0 truncate">{item.label}</span>
              )}

              {!isDirectory && canRename && !renaming && (
                <button
                  type="button"
                  className="ml-auto hidden size-5 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground group-hover:grid focus-visible:grid focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label={`Rename ${item.label}`}
                  title="Rename"
                  onClick={(event) => {
                    event.stopPropagation();
                    setRenameValue(item.label);
                    setRenamingPath(item.value);
                  }}
                >
                  <Pencil size={12} aria-hidden="true" />
                </button>
              )}
            </>
          )}
        </TreeItemLabel>
        {isDirectory && (
          <TreeGroup>
            <Items items={item.children ?? []} />
          </TreeGroup>
        )}
      </TreeItem>
    );
  });
}

export function FileTree({ tree }: FileTreeProps) {
  const items = useMemo(() => toItems(tree), [tree]);
  const directories = useMemo(() => {
    const into = new Set<string>();
    collectDirectories(tree, into);
    return into;
  }, [tree]);
  const activePath = useViewerStore((state) => state.activePath);
  const openFile = useViewerStore((state) => state.openFile);
  const loadDirectory = useViewerStore((state) => state.loadDirectory);

  if (items.length === 0) {
    return (
      <p className="px-3 py-2 text-xs text-muted-foreground">
        No files in this project.
      </p>
    );
  }

  return (
    <Tree
      aria-label={tree.name || 'Project files'}
      className="py-1 text-xs"
      items={items}
      mode="none"
      current={activePath}
      onAction={(value) => {
        if (!directories.has(value)) void openFile(value);
      }}
      loadChildren={(value) => loadDirectory(value)}
    >
      <Items items={items} />
    </Tree>
  );
}
