/** Builds and filters the project file tree. */

import type { FileNode, ProjectFile } from './types';

function compareNodes(a: FileNode, b: FileNode): number {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

function sortTree(node: FileNode): void {
  if (!node.children) return;
  node.children.sort(compareNodes);
  for (const child of node.children) sortTree(child);
}

export function buildTree(
  rootName: string,
  files: Iterable<ProjectFile>,
): FileNode {
  const root: FileNode = {
    name: rootName,
    path: '',
    kind: 'directory',
    children: [],
  };

  for (const file of files) {
    const segments = file.path.split('/').filter((segment) => segment !== '');
    if (segments.length === 0) continue;

    let current = root;
    for (let index = 0; index < segments.length; index += 1) {
      if (!current.children) break;
      const segment = segments[index];
      const path = segments.slice(0, index + 1).join('/');
      const kind: FileNode['kind'] =
        index === segments.length - 1 ? 'file' : 'directory';

      let child = current.children.find((node) => node.path === path);
      if (!child) {
        child = {
          name: segment,
          path,
          kind,
          ...(kind === 'directory' ? { children: [] } : {}),
        };
        current.children.push(child);
      }
      current = child;
    }
  }

  sortTree(root);
  return root;
}

function matches(node: FileNode, needle: string): boolean {
  return (
    node.name.toLowerCase().includes(needle) ||
    node.path.toLowerCase().includes(needle)
  );
}

function filterNode(node: FileNode, needle: string): FileNode | null {
  if (node.kind === 'file') {
    return matches(node, needle) ? { ...node } : null;
  }

  const children = (node.children ?? [])
    .map((child) => filterNode(child, needle))
    .filter((child): child is FileNode => child !== null);

  if (children.length === 0) return null;
  return { ...node, children };
}

export function filterTree(root: FileNode, query: string): FileNode | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return root;
  return filterNode(root, needle);
}

function mergeChildren(node: FileNode, children: FileNode[]): FileNode {
  const byPath = new Map(
    (node.children ?? []).map((child) => [child.path, child]),
  );
  for (const child of children) {
    if (!byPath.has(child.path)) byPath.set(child.path, child);
  }
  return {
    ...node,
    children: [...byPath.values()].sort(compareNodes),
  };
}

/**
 * Merge freshly listed entries into the tree at `directoryPath`, immutably.
 * Returns the same root when nothing changed.
 */
export function insertChildren(
  root: FileNode,
  directoryPath: string,
  children: FileNode[],
): FileNode {
  if (root.path === directoryPath) return mergeChildren(root, children);
  if (!root.children) return root;

  let changed = false;
  const next = root.children.map((child) => {
    if (
      child.path === directoryPath ||
      directoryPath.startsWith(`${child.path}/`)
    ) {
      const updated = insertChildren(child, directoryPath, children);
      if (updated !== child) changed = true;
      return updated;
    }
    return child;
  });

  return changed ? { ...root, children: next } : root;
}

/** Rename a file node in the tree, keeping siblings sorted. Immutable. */
export function renameTreeNode(
  root: FileNode,
  oldPath: string,
  newPath: string,
  newName: string,
): FileNode {
  if (root.path === oldPath) return { ...root, name: newName, path: newPath };
  if (!root.children) return root;

  let changed = false;
  const children = root.children.map((child) => {
    const updated = renameTreeNode(child, oldPath, newPath, newName);
    if (updated !== child) changed = true;
    return updated;
  });

  return changed ? { ...root, children: children.sort(compareNodes) } : root;
}
