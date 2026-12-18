/** Builds and filters the project file tree. */

import type { FileNode, ProjectFile } from './types';

const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

function compareNodes(a: FileNode, b: FileNode): number {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
  return nameCollator.compare(a.name, b.name);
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
  // Index every node by path: inserting into a wide directory stays O(1)
  // instead of scanning all its siblings for each file.
  const byPath = new Map<string, FileNode>([['', root]]);

  for (const file of files) {
    const segments = file.path.split('/').filter((segment) => segment !== '');
    if (segments.length === 0) continue;

    let parentPath = '';
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      const path = parentPath ? `${parentPath}/${segment}` : segment;
      const isFile = index === segments.length - 1;
      let node = byPath.get(path);

      if (!node) {
        node = {
          name: segment,
          path,
          kind: isFile ? 'file' : 'directory',
          ...(isFile ? {} : { children: [] }),
        };
        byPath.set(path, node);
        byPath.get(parentPath)?.children?.push(node);
      }

      // A file already occupies this path: the rest cannot be placed under it.
      if (isFile || node.kind === 'file') break;
      parentPath = path;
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

export interface TreeMatch {
  name: string;
  path: string;
  kind: 'file' | 'directory';
}

/**
 * Flat list of every node whose name or path matches, for a VS Code-like
 * search result list instead of a fully expanded tree.
 */
export function matchingEntries(root: FileNode, query: string): TreeMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const found: TreeMatch[] = [];
  const walk = (node: FileNode) => {
    if (node.path && matches(node, needle)) {
      found.push({ name: node.name, path: node.path, kind: node.kind });
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return found.sort((a, b) => a.path.localeCompare(b.path));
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

/**
 * First directory in the tree whose children were never listed from disk.
 * Used to walk a project lazily, e.g. while searching. Null when fully listed.
 */
export function firstUnloadedDirectory(
  root: FileNode,
  loaded: ReadonlySet<string> | undefined,
): string | null {
  if (root.kind !== 'directory') return null;
  if (!loaded?.has(root.path)) return root.path;
  for (const child of root.children ?? []) {
    const found = firstUnloadedDirectory(child, loaded);
    if (found !== null) return found;
  }
  return null;
}

function startsWithPath(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function findNode(node: FileNode, path: string): FileNode | null {
  if (node.path === path) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, path);
    if (found) return found;
  }
  return null;
}

function removeNode(node: FileNode, path: string): FileNode {
  if (!node.children) return node;
  return {
    ...node,
    children: node.children
      .filter((child) => child.path !== path)
      .map((child) => removeNode(child, path)),
  };
}

function renamePrefix(node: FileNode, from: string, to: string): FileNode {
  const isRoot = node.path === from;
  const path = startsWithPath(node.path, from)
    ? to + node.path.slice(from.length)
    : node.path;
  return {
    ...node,
    path,
    ...(isRoot ? { name: to.split('/').pop() ?? node.name } : {}),
    ...(node.children
      ? { children: node.children.map((child) => renamePrefix(child, from, to)) }
      : {}),
  };
}

function insertNode(
  node: FileNode,
  parentPath: string,
  child: FileNode,
): FileNode {
  if (node.path === parentPath) {
    return {
      ...node,
      children: [...(node.children ?? []), child].sort(compareNodes),
    };
  }
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.map((entry) =>
      startsWithPath(parentPath, entry.path)
        ? insertNode(entry, parentPath, child)
        : entry,
    ),
  };
}

/** Move (or rename) a node and every descendant path. Immutable. */
export function moveTreeNode(
  root: FileNode,
  fromPath: string,
  toPath: string,
): FileNode {
  if (fromPath === toPath || startsWithPath(toPath, fromPath)) return root;
  const moved = findNode(root, fromPath);
  if (!moved) return root;
  if (findNode(root, toPath)) return root;
  const parentPath = toPath.includes('/')
    ? toPath.slice(0, toPath.lastIndexOf('/'))
    : '';
  if (parentPath && findNode(root, parentPath)?.kind !== 'directory') return root;
  const without = removeNode(root, fromPath);
  return insertNode(without, parentPath, renamePrefix(moved, fromPath, toPath));
}
