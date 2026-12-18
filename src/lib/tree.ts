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
