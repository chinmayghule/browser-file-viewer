import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  DEFAULT_SETTINGS,
  effectiveFileZoom,
  FILE_ZOOM_MAX,
  FILE_ZOOM_MIN,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  useViewerStore,
} from './store';
import { getRecentProject } from '../lib/recentProjects';
import { buildTree } from '../lib/tree';
import { FakeDirectoryHandle, projectFromFake } from '../test/fakeFs';

function makeFile(content: string, name: string, relativePath: string): File {
  const file = new File([content], name, { type: 'text/plain' });
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  return file;
}

function resetStore(): void {
  localStorage.clear();
  useViewerStore.setState({
    project: null,
    tree: null,
    tabs: [],
    activePath: null,
    contents: {},
    loading: false,
    error: null,
    settings: DEFAULT_SETTINGS,
    fileZooms: {},
    sidebarOpen: true,
    recentProjects: [],
    recentProjectId: null,
  });
}

describe('viewer store', () => {
  beforeEach(resetStore);

  it('opens a snapshot project and builds the tree', () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([
        makeFile('# hi', 'README.md', 'project/README.md'),
        makeFile('x', 'index.ts', 'project/src/index.ts'),
      ]);

    const { project, tree } = useViewerStore.getState();
    expect(project?.name).toBe('project');
    expect(project?.mode).toBe('snapshot');
    expect(tree?.children?.map((node) => node.name)).toEqual(['src', 'README.md']);
  });

  it('opens files with a mode based on their type', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([
        makeFile('# hi', 'README.md', 'project/README.md'),
        makeFile('const a = 1;', 'a.ts', 'project/a.ts'),
      ]);

    await useViewerStore.getState().openFile('README.md');
    await useViewerStore.getState().openFile('a.ts');

    const { tabs, activePath, contents } = useViewerStore.getState();
    expect(tabs.map((tab) => [tab.path, tab.mode])).toEqual([
      ['README.md', 'preview'],
      ['a.ts', 'code'],
    ]);
    expect(activePath).toBe('a.ts');
    expect(contents['README.md']).toBe('# hi');
  });

  it('activates an already open tab instead of duplicating it', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([makeFile('a', 'a.txt', 'p/a.txt')]);
    await useViewerStore.getState().openFile('a.txt');
    await useViewerStore.getState().openFile('a.txt');

    expect(useViewerStore.getState().tabs).toHaveLength(1);
  });

  it('closes the active tab and activates a neighbor', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([
        makeFile('a', 'a.txt', 'p/a.txt'),
        makeFile('b', 'b.txt', 'p/b.txt'),
      ]);
    await useViewerStore.getState().openFile('a.txt');
    await useViewerStore.getState().openFile('b.txt');

    useViewerStore.getState().closeTab('b.txt');

    const { tabs, activePath, contents } = useViewerStore.getState();
    expect(tabs.map((tab) => tab.path)).toEqual(['a.txt']);
    expect(activePath).toBe('a.txt');
    expect(contents['b.txt']).toBeUndefined();
  });

  it('reorders tabs and ignores invalid moves', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([
        makeFile('a', 'a.txt', 'p/a.txt'),
        makeFile('b', 'b.txt', 'p/b.txt'),
        makeFile('c', 'c.txt', 'p/c.txt'),
      ]);
    for (const name of ['a.txt', 'b.txt', 'c.txt']) {
      await useViewerStore.getState().openFile(name);
    }

    useViewerStore.getState().moveTab(0, 2);
    expect(useViewerStore.getState().tabs.map((tab) => tab.path)).toEqual([
      'b.txt',
      'c.txt',
      'a.txt',
    ]);

    useViewerStore.getState().moveTab(-1, 0);
    useViewerStore.getState().moveTab(0, 9);
    expect(useViewerStore.getState().tabs.map((tab) => tab.path)).toEqual([
      'b.txt',
      'c.txt',
      'a.txt',
    ]);
  });

  it('toggles the view mode of a tab', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([makeFile('# a', 'a.md', 'p/a.md')]);
    await useViewerStore.getState().openFile('a.md');

    useViewerStore.getState().toggleMode('a.md');
    expect(useViewerStore.getState().tabs[0]?.mode).toBe('code');
    useViewerStore.getState().toggleMode('a.md');
    expect(useViewerStore.getState().tabs[0]?.mode).toBe('preview');
  });

  it('clamps app zoom and font size in settings', () => {
    useViewerStore.getState().updateSettings({ appZoom: 99 });
    expect(useViewerStore.getState().settings.appZoom).toBe(APP_ZOOM_MAX);

    useViewerStore.getState().updateSettings({ appZoom: 0 });
    expect(useViewerStore.getState().settings.appZoom).toBe(APP_ZOOM_MIN);

    useViewerStore.getState().updateSettings({ fontSize: 999 });
    expect(useViewerStore.getState().settings.fontSize).toBe(FONT_SIZE_MAX);

    useViewerStore.getState().updateSettings({ fontSize: 1 });
    expect(useViewerStore.getState().settings.fontSize).toBe(FONT_SIZE_MIN);
  });

  it('clamps per-file zoom and falls back to 100%', () => {
    useViewerStore.getState().setFileZoom('a.md', 999);
    expect(useViewerStore.getState().fileZooms['a.md']).toBe(FILE_ZOOM_MAX);

    useViewerStore.getState().setFileZoom('b.md', 0);
    expect(useViewerStore.getState().fileZooms['b.md']).toBe(FILE_ZOOM_MIN);

    const state = useViewerStore.getState();
    expect(effectiveFileZoom(state, 'a.md')).toBe(FILE_ZOOM_MAX);
    expect(effectiveFileZoom(state, 'unknown.md')).toBe(1);
  });

  it('persists settings and file zooms but not file contents', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([makeFile('secret', 'a.txt', 'p/a.txt')]);
    await useViewerStore.getState().openFile('a.txt');
    useViewerStore.getState().updateSettings({ theme: 'dark' });
    useViewerStore.getState().setFileZoom('a.txt', 2);

    const raw = localStorage.getItem('bfv:state') ?? '';
    expect(raw).toContain('"theme":"dark"');
    expect(raw).toContain('"a.txt":2');
    expect(raw).not.toContain('secret');
  });

  it('toggles the sidebar', () => {
    expect(useViewerStore.getState().sidebarOpen).toBe(true);
    useViewerStore.getState().toggleSidebar();
    expect(useViewerStore.getState().sidebarOpen).toBe(false);
  });
});

describe('lazy handle projects', () => {
  beforeEach(resetStore);

  it('lists directories on demand and caches them', async () => {
    const calls: string[] = [];
    const nested = {
      kind: 'directory',
      name: 'src',
      async *entries() {
        calls.push('src');
        yield ['main.ts', { kind: 'file', name: 'main.ts' }];
      },
      async getDirectoryHandle() {
        throw new Error('no deeper directory');
      },
    } as unknown as FileSystemDirectoryHandle;
    const root = {
      kind: 'directory',
      name: 'demo',
      async *entries() {
        calls.push('');
        yield ['readme.md', { kind: 'file', name: 'readme.md' }];
        yield ['src', nested];
      },
      async getDirectoryHandle(name: string) {
        if (name === 'src') return nested;
        throw new Error(`missing directory: ${name}`);
      },
    } as unknown as FileSystemDirectoryHandle;

    Object.defineProperty(window, 'showDirectoryPicker', {
      value: async () => root,
      configurable: true,
    });

    try {
      await useViewerStore.getState().openProject();

      expect(calls).toEqual(['']);
      expect(
        useViewerStore.getState().tree?.children?.map((node) => node.name),
      ).toEqual(['src', 'readme.md']);
      expect(useViewerStore.getState().project?.files.has('readme.md')).toBe(
        true,
      );
      expect(useViewerStore.getState().project?.files.has('src/main.ts')).toBe(
        false,
      );

      await useViewerStore.getState().loadDirectory('src');

      expect(calls).toEqual(['', 'src']);
      expect(useViewerStore.getState().project?.files.has('src/main.ts')).toBe(
        true,
      );

      await useViewerStore.getState().loadDirectory('src');
      expect(calls).toEqual(['', 'src']);
    } finally {
      Reflect.deleteProperty(window, 'showDirectoryPicker');
    }
  });

  it('opens a remembered handle and closes it again', async () => {
    const root = new FakeDirectoryHandle('demo');
    root.addFile('a.txt', 'a');

    await useViewerStore
      .getState()
      .openProjectHandle(root as unknown as FileSystemDirectoryHandle);

    expect(useViewerStore.getState().project?.name).toBe('demo');
    expect(
      useViewerStore.getState().tree?.children?.map((node) => node.name),
    ).toEqual(['a.txt']);

    useViewerStore.getState().closeProject();

    expect(useViewerStore.getState().project).toBeNull();
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().tabs).toEqual([]);
    expect(useViewerStore.getState().activePath).toBeNull();
  });
});

describe('session restore', () => {
  beforeEach(resetStore);

  function fakeRoot(): FakeDirectoryHandle {
    const root = new FakeDirectoryHandle('demo');
    root.addDirectory('src').addFile('a.ts', 'const a = 1;');
    root.addFile('b.md', '# b');
    return root;
  }

  it('restores tabs, modes, order, active file and contents after reopening', async () => {
    const first = fakeRoot();
    await useViewerStore
      .getState()
      .openProjectHandle(first as unknown as FileSystemDirectoryHandle);
    await useViewerStore.getState().loadDirectory('src');
    await useViewerStore.getState().openFile('src/a.ts');
    await useViewerStore.getState().openFile('b.md');
    useViewerStore.getState().setMode('b.md', 'code');

    const recentId = useViewerStore.getState().recentProjectId;
    expect(recentId).not.toBeNull();
    useViewerStore.getState().saveSession();
    await vi.waitFor(async () => {
      const record = await getRecentProject(recentId as string);
      expect(record?.session?.tabs).toHaveLength(2);
    });

    // A reload keeps storage but drops everything tied to the old handles.
    useViewerStore.setState({
      project: null,
      tree: null,
      tabs: [],
      activePath: null,
      contents: {},
      loading: false,
      error: null,
      recentProjectId: null,
    });

    await useViewerStore
      .getState()
      .openProjectHandle(
        fakeRoot() as unknown as FileSystemDirectoryHandle,
        recentId as string,
      );

    const state = useViewerStore.getState();
    expect(state.tabs.map(({ path, mode }) => [path, mode])).toEqual([
      ['src/a.ts', 'code'],
      ['b.md', 'code'],
    ]);
    expect(state.activePath).toBe('b.md');
    expect(state.contents['src/a.ts']).toBe('const a = 1;');
    expect(state.contents['b.md']).toBe('# b');
  });

  it('restores a snapshot session when the same folder is picked again', async () => {
    const files = [
      makeFile('# one', 'demo.md', 'work/demo.md'),
      makeFile('# two', 'second.md', 'work/second.md'),
    ];
    await useViewerStore.getState().openProjectSnapshot(files);
    expect(useViewerStore.getState().project?.name).toBe('work');
    const recentId = useViewerStore.getState().recentProjectId;
    expect(recentId).not.toBeNull();

    await useViewerStore.getState().openFile('demo.md');
    await useViewerStore.getState().openFile('second.md');
    useViewerStore.getState().setMode('demo.md', 'code');
    useViewerStore.getState().saveSession();
    await vi.waitFor(async () => {
      const record = await getRecentProject(recentId as string);
      expect(record?.session?.tabs).toHaveLength(2);
    });

    // A reload keeps IndexedDB but drops in-memory state (no handle exists).
    useViewerStore.setState({
      project: null,
      tree: null,
      tabs: [],
      activePath: null,
      contents: {},
      recentProjectId: null,
      recentProjects: [],
      pendingSnapshotRestore: null,
    });
    await useViewerStore.getState().loadRecentProjects();
    const recent = useViewerStore
      .getState()
      .recentProjects.find((entry) => entry.name === 'work');
    expect(recent?.handle).toBeUndefined();

    useViewerStore.getState().prepareSnapshotRestore(recent?.id as string);
    await useViewerStore.getState().openProjectSnapshot(files);

    const state = useViewerStore.getState();
    expect(state.tabs.map(({ path, mode }) => [path, mode])).toEqual([
      ['demo.md', 'code'],
      ['second.md', 'preview'],
    ]);
    expect(state.activePath).toBe('second.md');
    expect(state.contents['demo.md']).toBe('# one');
  });
});

describe('reload actions', () => {
  beforeEach(resetStore);

  it('reloads an open file from disk', async () => {
    const root = new FakeDirectoryHandle('demo');
    const file = root.addFile('a.txt', 'first');
    await useViewerStore
      .getState()
      .openProjectHandle(root as unknown as FileSystemDirectoryHandle);
    await useViewerStore.getState().openFile('a.txt');
    expect(useViewerStore.getState().contents['a.txt']).toBe('first');

    // Same handle, new bytes on disk - like editing the file in another app.
    file.content = new TextEncoder().encode('second');
    await useViewerStore.getState().reloadFile('a.txt');
    expect(useViewerStore.getState().contents['a.txt']).toBe('second');
  });

  it('reloads the project tree and keeps open tabs', async () => {
    const root = new FakeDirectoryHandle('demo');
    root.addFile('a.txt', 'first');
    await useViewerStore
      .getState()
      .openProjectHandle(root as unknown as FileSystemDirectoryHandle);
    await useViewerStore.getState().openFile('a.txt');

    root.addFile('b.txt', 'new file');
    await useViewerStore.getState().reloadProject();

    const state = useViewerStore.getState();
    expect(state.error).toBeNull();
    expect(state.tree?.children?.map((node) => node.name)).toEqual(['a.txt', 'b.txt']);
    expect(state.tabs.map((tab) => tab.path)).toEqual(['a.txt']);
    expect(state.contents['a.txt']).toBe('first');
  });
});

describe('moveEntry', () => {
  beforeEach(resetStore);

  it('moves a file on disk and remaps tree, tabs, contents and zoom', async () => {
    const root = new FakeDirectoryHandle('demo');
    root.addDirectory('src').addFile('a.ts', 'const a = 1;');
    root.addDirectory('lib').addFile('keep.txt', 'keep');
    const project = projectFromFake(root);
    useViewerStore.setState({
      project,
      tree: buildTree('demo', project.files.values()),
    });
    await useViewerStore.getState().openFile('src/a.ts');
    useViewerStore.getState().setFileZoom('src/a.ts', 1.5);

    await useViewerStore.getState().moveEntry('src/a.ts', 'lib');

    const state = useViewerStore.getState();
    expect(state.error).toBeNull();
    expect(state.project?.files.has('lib/a.ts')).toBe(true);
    expect(state.project?.files.has('src/a.ts')).toBe(false);
    expect(state.tabs[0]?.path).toBe('lib/a.ts');
    expect(state.activePath).toBe('lib/a.ts');
    expect(state.contents['lib/a.ts']).toBe('const a = 1;');
    expect(state.fileZooms['lib/a.ts']).toBe(1.5);
    expect(state.fileZooms['src/a.ts']).toBeUndefined();
    expect(
      state.tree?.children
        ?.find((node) => node.name === 'lib')
        ?.children?.map((node) => node.name),
    ).toEqual(['a.ts', 'keep.txt']);
  });
});
