import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Pencil,
} from 'lucide-react';
import type { FileNode } from '../../lib/types';
import { useViewerStore } from '../../state/store';
import './FileTree.css';

export interface FileTreeProps {
  tree: FileNode;
}

interface TreeItemProps {
  node: FileNode;
  depth: number;
  expanded: ReadonlySet<string>;
  onToggle: (path: string) => void;
}

function TreeItem({ node, depth, expanded, onToggle }: TreeItemProps) {
  const activePath = useViewerStore((state) => state.activePath);
  const openFile = useViewerStore((state) => state.openFile);
  const renameFile = useViewerStore((state) => state.renameFile);
  const canRename = useViewerStore((state) => state.project?.mode === 'handle');

  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.name);

  const isDirectory = node.kind === 'directory';
  const isExpanded = expanded.has(node.path);
  const isActive = !isDirectory && activePath === node.path;
  const hasChildren = isDirectory && (node.children?.length ?? 0) > 0;

  const activate = () => {
    if (renaming) return;
    if (isDirectory) {
      onToggle(node.path);
    } else {
      void openFile(node.path);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate();
    }
  };

  const startRename = () => {
    setRenameValue(node.name);
    setRenaming(true);
  };

  const cancelRename = () => {
    setRenaming(false);
    setRenameValue(node.name);
  };

  const commitRename = () => {
    const value = renameValue.trim();
    setRenaming(false);
    if (value && value !== node.name) void renameFile(node.path, value);
  };

  return (
    <div
      role="treeitem"
      aria-label={node.name}
      aria-expanded={isDirectory ? isExpanded : undefined}
      aria-selected={isDirectory ? undefined : isActive}
      tabIndex={0}
      className="file-tree-item"
      onKeyDown={handleKeyDown}
    >
      <div
        className={`file-tree-row${isActive ? ' is-active' : ''}`}
        style={{ paddingLeft: 6 + depth * 12 }}
        onClick={activate}
      >
        {isDirectory ? (
          isExpanded ? (
            <ChevronDown
              className="file-tree-chevron"
              size={14}
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="file-tree-chevron"
              size={14}
              aria-hidden="true"
            />
          )
        ) : (
          <span className="file-tree-chevron-spacer" aria-hidden="true" />
        )}

        {isDirectory ? (
          isExpanded ? (
            <FolderOpen
              className="file-tree-icon"
              size={14}
              aria-hidden="true"
            />
          ) : (
            <Folder className="file-tree-icon" size={14} aria-hidden="true" />
          )
        ) : (
          <FileText className="file-tree-icon" size={14} aria-hidden="true" />
        )}

        {renaming ? (
          <input
            className="file-tree-input"
            aria-label={`Rename ${node.name}`}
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
          <span className="file-tree-name">{node.name}</span>
        )}

        {!isDirectory && canRename && !renaming && (
          <button
            type="button"
            className="file-tree-rename"
            aria-label={`Rename ${node.name}`}
            title="Rename"
            onClick={(event) => {
              event.stopPropagation();
              startRename();
            }}
          >
            <Pencil size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div role="group">
          {node.children?.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTree({ tree }: FileTreeProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  const toggle = (path: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const children = tree.children ?? [];
  if (children.length === 0) {
    return <p className="file-tree-empty">No files in this project.</p>;
  }

  return (
    <div
      className="file-tree"
      role="tree"
      aria-label={tree.name || 'Project files'}
    >
      {children.map((child) => (
        <TreeItem
          key={child.path}
          node={child}
          depth={0}
          expanded={expanded}
          onToggle={toggle}
        />
      ))}
    </div>
  );
}
