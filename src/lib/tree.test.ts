import { describe, expect, it } from 'vitest';
import { buildTree, filterTree } from './tree';
import type { FileNode, ProjectFile } from './types';

function file(path: string): ProjectFile {
  return { path, name: path.split('/').pop() ?? path };
}

function childNames(node: FileNode): string[] {
  return (node.children ?? []).map((child) => child.name);
}

describe('buildTree', () => {
  it('nests files under their directories', () => {
    const tree = buildTree('demo', [
      file('README.md'),
      file('src/main.ts'),
      file('src/components/Button.tsx'),
      file('docs/guide.md'),
    ]);

    expect(tree).toMatchObject({ name: 'demo', path: '', kind: 'directory' });
    expect(childNames(tree)).toEqual(['docs', 'src', 'README.md']);

    const src = tree.children?.find((node) => node.name === 'src');
    expect(src?.path).toBe('src');
    expect(childNames(src!)).toEqual(['components', 'main.ts']);

    const components = src?.children?.find((node) => node.name === 'components');
    expect(components?.path).toBe('src/components');
    expect(components?.children).toEqual([
      { name: 'Button.tsx', path: 'src/components/Button.tsx', kind: 'file' },
    ]);
  });

  it('sorts directories first, then files, case-insensitively', () => {
    const tree = buildTree('demo', [
      file('b.txt'),
      file('A.txt'),
      file('zeta/inner.txt'),
      file('Alpha/inner.txt'),
    ]);

    expect(childNames(tree)).toEqual(['Alpha', 'zeta', 'A.txt', 'b.txt']);
  });

  it('ignores empty paths', () => {
    const tree = buildTree('demo', [file('')]);
    expect(tree.children).toEqual([]);
  });
});

describe('filterTree', () => {
  const root = buildTree('demo', [
    file('README.md'),
    file('src/main.ts'),
    file('src/components/Button.tsx'),
    file('docs/guide.md'),
  ]);

  it('returns the root unchanged for an empty query', () => {
    expect(filterTree(root, '')).toBe(root);
    expect(filterTree(root, '   ')).toBe(root);
  });

  it('keeps matching files and their ancestor directories', () => {
    const filtered = filterTree(root, 'button');

    expect(filtered).not.toBeNull();
    expect(childNames(filtered!)).toEqual(['src']);
    const src = filtered!.children![0];
    expect(childNames(src)).toEqual(['components']);
    expect(childNames(src.children![0])).toEqual(['Button.tsx']);
  });

  it('matches paths case-insensitively', () => {
    const filtered = filterTree(root, 'SRC/COMP');
    expect(filtered).not.toBeNull();
    expect(childNames(filtered!)).toEqual(['src']);
    expect(childNames(filtered!.children![0])).toEqual(['components']);
  });

  it('returns null when nothing matches', () => {
    expect(filterTree(root, 'does-not-exist')).toBeNull();
  });

  it('does not mutate the input tree', () => {
    const before = JSON.stringify(root);
    filterTree(root, 'button');
    expect(JSON.stringify(root)).toBe(before);
  });
});
