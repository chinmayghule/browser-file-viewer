import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_FILE_SIZE,
  listDirectory,
  openProjectFromFiles,
  openProjectWithPicker,
  readFileText,
  renameProjectFile,
  supportsDirectoryPicker,
} from './fs';
import type { ProjectFile, ProjectSource } from './types';

function makeFile(content: string, name: string, relativePath?: string): File {
  const file = new File([content], name, {
    type: 'text/plain',
    lastModified: 1234,
  });
  if (relativePath !== undefined) {
    Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  }
  return file;
}

function mockFileHandle(
  name: string,
  getFile?: () => Promise<File>,
): FileSystemFileHandle {
  return { kind: 'file', name, getFile } as unknown as FileSystemFileHandle;
}

function mockDirectoryHandle(
  name: string,
  entries: Array<[string, FileSystemDirectoryHandle | FileSystemFileHandle]>,
  options: { fail?: boolean } = {},
): FileSystemDirectoryHandle {
  return {
    kind: 'directory',
    name,
    async *entries() {
      if (options.fail) throw new Error(`Cannot read ${name}`);
      for (const entry of entries) yield entry;
    },
    async getDirectoryHandle(childName: string) {
      const found = entries.find(
        ([entryName, handle]) =>
          entryName === childName && handle.kind === 'directory',
      );
      if (!found) throw new Error(`No directory: ${childName}`);
      return found[1] as FileSystemDirectoryHandle;
    },
  } as unknown as FileSystemDirectoryHandle;
}

function handleProject(
  root: FileSystemDirectoryHandle,
  paths: string[] = ['src/a.txt'],
): ProjectSource {
  const files = new Map<string, ProjectFile>();
  for (const path of paths) {
    files.set(path, {
      path,
      name: path.split('/').pop() ?? path,
      handle: mockFileHandle(path),
    });
  }
  return { name: 'demo', mode: 'handle', root, files };
}

afterEach(() => {
  Reflect.deleteProperty(window, 'showDirectoryPicker');
  vi.restoreAllMocks();
});

describe('supportsDirectoryPicker', () => {
  it('reflects whether window.showDirectoryPicker exists', async () => {
    expect(supportsDirectoryPicker).toBe(false);

    Object.defineProperty(window, 'showDirectoryPicker', {
      value: vi.fn(),
      configurable: true,
    });
    vi.resetModules();
    const fresh = await import('./fs');
    expect(fresh.supportsDirectoryPicker).toBe(true);

    Reflect.deleteProperty(window, 'showDirectoryPicker');
    vi.resetModules();
  });
});

describe('openProjectWithPicker', () => {
  it('returns null when the picker is unavailable', async () => {
    await expect(openProjectWithPicker()).resolves.toBeNull();
  });

  it('opens the picked directory without walking it', async () => {
    const getFile = vi.fn();
    const root = mockDirectoryHandle('demo', [
      ['readme.md', mockFileHandle('readme.md', getFile)],
      [
        'src',
        mockDirectoryHandle('src', [
          ['main.ts', mockFileHandle('main.ts')],
        ]),
      ],
    ]);
    const picker = vi.fn(async () => root);
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: picker,
      configurable: true,
    });

    const project = await openProjectWithPicker();

    expect(picker).toHaveBeenCalledWith({ mode: 'read' });
    expect(project).not.toBeNull();
    expect(project?.name).toBe('demo');
    expect(project?.mode).toBe('handle');
    expect(project?.root).toBe(root);
    expect(project?.files.size).toBe(0);
    expect(project?.loadedDirectories?.size).toBe(0);
    expect(getFile).not.toHaveBeenCalled();
  });
});

describe('listDirectory', () => {
  const root = mockDirectoryHandle('demo', [
    ['readme.md', mockFileHandle('readme.md')],
    [
      'src',
      mockDirectoryHandle('src', [['main.ts', mockFileHandle('main.ts')]]),
    ],
  ]);
  const project: ProjectSource = {
    name: 'demo',
    mode: 'handle',
    root,
    files: new Map(),
  };

  it('lists one level without recursing', async () => {
    const listing = await listDirectory(project, '');

    expect(listing.files.map((file) => file.path)).toEqual(['readme.md']);
    expect(listing.directories).toEqual([{ name: 'src', path: 'src' }]);
    expect(listing.files[0]?.handle).toBeDefined();
  });

  it('resolves nested directory paths', async () => {
    const listing = await listDirectory(project, 'src');

    expect(listing.files.map((file) => file.path)).toEqual(['src/main.ts']);
    expect(listing.directories).toEqual([]);
  });

  it('rejects projects without a directory handle', async () => {
    const snapshot = openProjectFromFiles([]);

    await expect(listDirectory(snapshot, '')).rejects.toThrow(
      'Listing directories requires a directory handle.',
    );
  });
});

describe('openProjectFromFiles', () => {
  it('builds snapshot entries and strips the root folder', () => {
    const a = makeFile('alpha', 'a.txt', 'project/a.txt');
    const b = makeFile('beta', 'b.ts', 'project/src/b.ts');

    const project = openProjectFromFiles([a, b]);

    expect(project.mode).toBe('snapshot');
    expect(project.root).toBeNull();
    expect(project.name).toBe('project');
    expect([...project.files.keys()].sort()).toEqual(['a.txt', 'src/b.ts']);
    const entry = project.files.get('src/b.ts');
    expect(entry?.file).toBe(b);
    expect(entry?.name).toBe('b.ts');
    expect(entry?.size).toBe(b.size);
    expect(entry?.lastModified).toBe(b.lastModified);
  });

  it('falls back to "Project" and plain file names without relative paths', () => {
    const file = makeFile('hello', 'notes.md');
    const project = openProjectFromFiles([file]);

    expect(project.name).toBe('Project');
    expect(project.files.get('notes.md')?.file).toBe(file);
  });

  it('normalizes backslashes to forward slashes', () => {
    const project = openProjectFromFiles([
      makeFile('x', 'c.txt', 'project\\dir\\c.txt'),
    ]);

    expect(project.name).toBe('project');
    expect([...project.files.keys()]).toEqual(['dir/c.txt']);
  });

  it('skips empty paths and duplicate paths', () => {
    const first = makeFile('one', 'a.txt', 'project/a.txt');
    const duplicate = makeFile('two', 'a.txt', 'project/a.txt');
    const empty = makeFile('empty', 'e.txt', 'project/');

    const project = openProjectFromFiles([first, duplicate, empty]);

    expect(project.files.size).toBe(1);
    expect(project.files.get('a.txt')?.file).toBe(first);
  });

  it('accepts an array-like FileList', () => {
    const file = makeFile('x', 'a.txt', 'project/a.txt');
    const fileList = { 0: file, length: 1 } as unknown as FileList;

    const project = openProjectFromFiles(fileList);

    expect(project.files.get('a.txt')?.file).toBe(file);
  });
});

describe('readFileText', () => {
  it('reads snapshot files', async () => {
    const project = openProjectFromFiles([
      makeFile('hello', 'a.txt', 'project/a.txt'),
    ]);

    await expect(readFileText(project, 'a.txt')).resolves.toBe('hello');
  });

  it('throws for a missing path', async () => {
    const project = openProjectFromFiles([]);

    await expect(readFileText(project, 'missing.txt')).rejects.toThrow(
      'File not found: missing.txt',
    );
  });

  it('reads handle files', async () => {
    const handle = {
      kind: 'file',
      name: 'a.txt',
      getFile: async () => ({ size: 5, text: async () => 'hello' }),
    } as unknown as FileSystemFileHandle;
    const project: ProjectSource = {
      name: 'p',
      mode: 'handle',
      root: null,
      files: new Map([['a.txt', { path: 'a.txt', name: 'a.txt', handle }]]),
    };

    await expect(readFileText(project, 'a.txt')).resolves.toBe('hello');
  });

  it('rejects handle files over the size limit', async () => {
    const text = vi.fn(async () => 'big');
    const handle = {
      kind: 'file',
      name: 'big.txt',
      getFile: async () => ({ size: MAX_FILE_SIZE + 1, text }),
    } as unknown as FileSystemFileHandle;
    const project: ProjectSource = {
      name: 'p',
      mode: 'handle',
      root: null,
      files: new Map([['big.txt', { path: 'big.txt', name: 'big.txt', handle }]]),
    };

    await expect(readFileText(project, 'big.txt')).rejects.toThrow(
      `File is too large (${MAX_FILE_SIZE + 1} bytes). Limit is ${MAX_FILE_SIZE} bytes.`,
    );
    expect(text).not.toHaveBeenCalled();
  });

  it('rejects snapshot files over the size limit', async () => {
    const project = openProjectFromFiles([
      makeFile('x'.repeat(MAX_FILE_SIZE + 1), 'big.txt', 'project/big.txt'),
    ]);

    await expect(readFileText(project, 'big.txt')).rejects.toThrow(
      `File is too large (${MAX_FILE_SIZE + 1} bytes). Limit is ${MAX_FILE_SIZE} bytes.`,
    );
  });
});

describe('renameProjectFile', () => {
  it('rejects snapshot projects', async () => {
    const project = openProjectFromFiles([
      makeFile('x', 'a.txt', 'project/a.txt'),
    ]);

    await expect(renameProjectFile(project, 'a.txt', 'b.txt')).rejects.toThrow(
      'Renaming requires a Chromium browser with directory access.',
    );
  });

  it('validates the new name before touching the file system', async () => {
    const requestPermission = vi.fn(async () => 'granted' as PermissionState);
    const root = {
      kind: 'directory',
      name: 'demo',
      requestPermission,
    } as unknown as FileSystemDirectoryHandle;
    const project = handleProject(root);

    for (const name of ['', '.', '..', 'a/b', 'a\\b']) {
      await expect(
        renameProjectFile(project, 'src/a.txt', name),
      ).rejects.toThrow('Invalid file name');
    }
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('throws for a missing source path', async () => {
    const requestPermission = vi.fn(async () => 'granted' as PermissionState);
    const root = {
      kind: 'directory',
      name: 'demo',
      requestPermission,
    } as unknown as FileSystemDirectoryHandle;
    const project = handleProject(root);

    await expect(
      renameProjectFile(project, 'missing.txt', 'b.txt'),
    ).rejects.toThrow('File not found: missing.txt');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('refuses to overwrite an existing file', async () => {
    const requestPermission = vi.fn(async () => 'granted' as PermissionState);
    const root = {
      kind: 'directory',
      name: 'demo',
      requestPermission,
    } as unknown as FileSystemDirectoryHandle;
    const project = handleProject(root, ['src/a.txt', 'src/b.txt']);

    await expect(
      renameProjectFile(project, 'src/a.txt', 'b.txt'),
    ).rejects.toThrow('A file named "b.txt" already exists.');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('throws when write permission is denied', async () => {
    const requestPermission = vi.fn(async () => 'denied' as PermissionState);
    const root = {
      kind: 'directory',
      name: 'demo',
      requestPermission,
    } as unknown as FileSystemDirectoryHandle;
    const project = handleProject(root);

    await expect(
      renameProjectFile(project, 'src/a.txt', 'b.txt'),
    ).rejects.toThrow('Write permission was denied.');
  });

  it('renames the file and rebuilds the project map', async () => {
    const write = vi.fn(async () => {});
    const close = vi.fn(async () => {});
    const newHandle = {
      kind: 'file',
      name: 'b.txt',
      createWritable: vi.fn(async () => ({ write, close })),
    };
    const oldHandle = {
      kind: 'file',
      name: 'a.txt',
      getFile: vi.fn(async () => ({ size: 7, text: async () => 'content' })),
    };
    const parent = {
      kind: 'directory',
      name: 'src',
      getFileHandle: vi.fn(
        async (name: string, options?: { create?: boolean }) => {
          if (name === 'a.txt') return oldHandle;
          if (name === 'b.txt' && options?.create) return newHandle;
          throw new Error(`unexpected file: ${name}`);
        },
      ),
      removeEntry: vi.fn(async () => {}),
    };
    const requestPermission = vi.fn(async () => 'granted' as PermissionState);
    const root = {
      kind: 'directory',
      name: 'demo',
      requestPermission,
      getDirectoryHandle: vi.fn(async (name: string) => {
        if (name === 'src') return parent;
        throw new Error(`unexpected directory: ${name}`);
      }),
    } as unknown as FileSystemDirectoryHandle;

    const project: ProjectSource = {
      name: 'demo',
      mode: 'handle',
      root,
      files: new Map([
        [
          'src/a.txt',
          {
            path: 'src/a.txt',
            name: 'a.txt',
            handle: oldHandle as unknown as FileSystemFileHandle,
          },
        ],
        [
          'README.md',
          {
            path: 'README.md',
            name: 'README.md',
            handle: mockFileHandle('README.md'),
          },
        ],
      ]),
    };

    const next = await renameProjectFile(project, 'src/a.txt', 'b.txt');

    expect(requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect(root.getDirectoryHandle).toHaveBeenCalledWith('src');
    expect(parent.getFileHandle).toHaveBeenCalledWith('a.txt');
    expect(parent.getFileHandle).toHaveBeenCalledWith('b.txt', {
      create: true,
    });
    expect(write).toHaveBeenCalledWith('content');
    expect(close).toHaveBeenCalled();
    expect(parent.removeEntry).toHaveBeenCalledWith('a.txt');

    expect(next).not.toBe(project);
    expect(next.files).not.toBe(project.files);
    expect(next.name).toBe('demo');
    expect(next.mode).toBe('handle');
    expect(next.root).toBe(root);
    expect(next.files.has('src/a.txt')).toBe(false);
    expect(next.files.get('src/b.txt')).toMatchObject({
      path: 'src/b.txt',
      name: 'b.txt',
      handle: newHandle,
    });
    expect(next.files.get('README.md')).toBe(project.files.get('README.md'));
    expect(project.files.has('src/a.txt')).toBe(true);
  });

  it('renames a file at the project root', async () => {
    const write = vi.fn(async () => {});
    const close = vi.fn(async () => {});
    const newHandle = {
      kind: 'file',
      name: 'b.txt',
      createWritable: vi.fn(async () => ({ write, close })),
    };
    const oldHandle = {
      kind: 'file',
      name: 'a.txt',
      getFile: vi.fn(async () => ({ size: 3, text: async () => 'old' })),
    };
    const root = {
      kind: 'directory',
      name: 'demo',
      requestPermission: vi.fn(async () => 'granted' as PermissionState),
      getFileHandle: vi.fn(
        async (name: string, options?: { create?: boolean }) => {
          if (name === 'a.txt') return oldHandle;
          if (name === 'b.txt' && options?.create) return newHandle;
          throw new Error(`unexpected file: ${name}`);
        },
      ),
      removeEntry: vi.fn(async () => {}),
    } as unknown as FileSystemDirectoryHandle;
    const project = handleProject(root, ['a.txt']);

    const next = await renameProjectFile(project, 'a.txt', 'b.txt');

    expect(root.getDirectoryHandle).toBeUndefined();
    expect(next.files.has('b.txt')).toBe(true);
    expect(next.files.has('a.txt')).toBe(false);
  });
});
