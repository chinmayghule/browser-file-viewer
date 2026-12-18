import { describe, expect, it } from 'vitest';
import { buildTree, filterTree, insertChildren, matchingEntries, moveTreeNode, renameTreeNode } from './tree';
import type { FileNode, ProjectFile } from './types';

function file(path: string): ProjectFile {
  return { path, name: path.split('/').pop() ?? path };
}

function childNames(node: FileNode): string[] {
  return (node.children ?? []).map((child) => child.name);
}

describe('buildTree', () => {
  it('builds a wide directory in linear time', () => {
    const files = Array.from({ length: 20000 }, (_, index) =>
      file(`src/file-${index}.ts`),
    );
    const start = performance.now();
    const tree = buildTree('demo', files);
    const elapsed = performance.now() - start;

    expect(tree.children?.[0]?.children).toHaveLength(20000);
    expect(elapsed).toBeLessThan(1500);
  });

  it('keeps a file node when a longer path collides with it', () => {
    const tree = buildTree('demo', [file('a'), file('a/b.txt')]);

    expect(childNames(tree)).toEqual(['a']);
    expect(tree.children?.[0]?.kind).toBe('file');
  });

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

describe('insertChildren', () => {
  it('merges newly listed entries at a directory and keeps sort order', () => {
    const root = buildTree('demo', [file('a.txt')]);

    const next = insertChildren(root, '', [
      { name: 'src', path: 'src', kind: 'directory', children: [] },
      { name: 'b.txt', path: 'b.txt', kind: 'file' },
    ]);

    expect(childNames(next)).toEqual(['src', 'a.txt', 'b.txt']);
    expect(next).not.toBe(root);
    expect(childNames(root)).toEqual(['a.txt']);
  });

  it('does not duplicate nodes that already exist', () => {
    const root = buildTree('demo', [file('a.txt')]);

    const next = insertChildren(root, '', [
      { name: 'a.txt', path: 'a.txt', kind: 'file' },
    ]);

    expect(childNames(next)).toEqual(['a.txt']);
  });

  it('descends into nested directories', () => {
    const root = buildTree('demo', [file('src/app.ts')]);

    const next = insertChildren(root, 'src', [
      { name: 'lib', path: 'src/lib', kind: 'directory', children: [] },
    ]);

    expect(childNames(next.children![0]!)).toEqual(['lib', 'app.ts']);
  });

  it('returns the same root for an unknown directory', () => {
    const root = buildTree('demo', [file('a.txt')]);

    expect(
      insertChildren(root, 'missing', [
        { name: 'x', path: 'missing/x', kind: 'file' },
      ]),
    ).toBe(root);
  });
});

describe('moveTreeNode', () => {
  it('moves a file into another directory', () => {
    const root = buildTree('demo', [file('a.txt'), file('src/b.ts')]);

    const next = moveTreeNode(root, 'a.txt', 'src/a.txt');

    expect(childNames(next)).toEqual(['src']);
    expect(childNames(next.children![0]!)).toEqual(['a.txt', 'b.ts']);
  });

  it('moves a directory and rewrites descendant paths', () => {
    const root = buildTree('demo', [
      file('src/lib/x.ts'),
      file('other/y.ts'),
    ]);

    const next = moveTreeNode(root, 'src/lib', 'other/lib');

    const other = next.children?.find((node) => node.name === 'other');
    expect(other?.children?.map((node) => node.path)).toEqual([
      'other/lib',
      'other/y.ts',
    ]);
    expect(other?.children?.[0]?.children?.[0]?.path).toBe('other/lib/x.ts');
    expect(next.children?.find((node) => node.name === 'src')).toBeDefined();
  });

  it('renames a directory in place and updates its name', () => {
    const root = buildTree('demo', [file('src/a.ts')]);

    const next = moveTreeNode(root, 'src', 'app');

    expect(next.children?.[0]).toMatchObject({ name: 'app', path: 'app' });
    expect(next.children?.[0]?.children?.[0]?.path).toBe('app/a.ts');
  });

  it('leaves the tree alone for missing paths, targets or cycles', () => {
    const root = buildTree('demo', [file('src/a.ts')]);

    expect(moveTreeNode(root, 'missing', 'src/missing')).toBe(root);
    expect(moveTreeNode(root, 'src/a.ts', 'missing/a.ts')).toBe(root);
    expect(moveTreeNode(root, 'src', 'src/a.ts')).toBe(root);
    expect(moveTreeNode(root, 'src', 'src')).toBe(root);
  });
});

describe('renameTreeNode', () => {
  it('renames a file node and re-sorts its siblings', () => {
    const root = buildTree('demo', [file('a.txt'), file('b.txt')]);

    const next = renameTreeNode(root, 'a.txt', 'z.txt', 'z.txt');

    expect(childNames(next)).toEqual(['b.txt', 'z.txt']);
    expect(childNames(root)).toEqual(['a.txt', 'b.txt']);
  });

  it('leaves the tree unchanged for a missing path', () => {
    const root = buildTree('demo', [file('a.txt')]);

    expect(renameTreeNode(root, 'missing', 'x', 'x')).toBe(root);
  });
});

describe('matchingEntries', () => {
  it('lists matching nodes flat, files and directories, sorted by path', () => {
    const root = buildTree('demo', [
      file('src/auth/login.ts'),
      file('src/auth/session.ts'),
      file('src/catalog/products.ts'),
      file('docs/auth.md'),
    ]);

    const found = matchingEntries(root, 'auth');

    expect(found.map((entry) => [entry.path, entry.kind])).toEqual([
      ['docs/auth.md', 'file'],
      ['src/auth', 'directory'],
      ['src/auth/login.ts', 'file'],
      ['src/auth/session.ts', 'file'],
    ]);
  });

  it('returns nothing for an empty query', () => {
    const root = buildTree('demo', [file('a.txt')]);
    expect(matchingEntries(root, '  ')).toEqual([]);
  });
});
