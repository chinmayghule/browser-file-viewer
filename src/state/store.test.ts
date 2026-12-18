import { beforeEach, describe, expect, it } from 'vitest';
import {
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  DEFAULT_SETTINGS,
  effectiveFontSize,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  useViewerStore,
} from './store';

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
    fileFontSizes: {},
    sidebarOpen: true,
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

  it('clamps per-file font size and falls back to the default', () => {
    useViewerStore.getState().setFileFontSize('a.md', 999);
    expect(useViewerStore.getState().fileFontSizes['a.md']).toBe(FONT_SIZE_MAX);

    const state = useViewerStore.getState();
    expect(effectiveFontSize(state, 'a.md')).toBe(FONT_SIZE_MAX);
    expect(effectiveFontSize(state, 'unknown.md')).toBe(
      state.settings.fontSize,
    );
  });

  it('persists settings and file font sizes but not file contents', async () => {
    useViewerStore
      .getState()
      .openProjectSnapshot([makeFile('secret', 'a.txt', 'p/a.txt')]);
    await useViewerStore.getState().openFile('a.txt');
    useViewerStore.getState().updateSettings({ theme: 'dark' });
    useViewerStore.getState().setFileFontSize('a.txt', 20);

    const raw = localStorage.getItem('bfv:state') ?? '';
    expect(raw).toContain('"theme":"dark"');
    expect(raw).toContain('"a.txt":20');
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
});
