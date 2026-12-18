import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  listDirectory,
  openProjectFromFiles,
  openProjectWithPicker,
  readFileText,
  renameProjectFile,
} from '../lib/fs';
import { isMarkdownPath } from '../lib/highlight';
import { buildTree, insertChildren, renameTreeNode } from '../lib/tree';
import type {
  FileNode,
  OpenTab,
  ProjectSource,
  Settings,
  ViewMode,
} from '../lib/types';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  appZoom: 1,
  fontSize: 14,
  fontFamily: 'ui-sans-serif, system-ui, sans-serif',
  wordWrap: true,
};

export const APP_ZOOM_MIN = 0.75;
export const APP_ZOOM_MAX = 2;
export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 32;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Effective font size for a file: its saved size, else the default. */
export function effectiveFontSize(
  state: Pick<ViewerState, 'fileFontSizes' | 'settings'>,
  path: string,
): number {
  return state.fileFontSizes[path] ?? state.settings.fontSize;
}

interface ViewerState {
  project: ProjectSource | null;
  tree: FileNode | null;
  tabs: OpenTab[];
  activePath: string | null;
  contents: Record<string, string>;
  loading: boolean;
  error: string | null;
  settings: Settings;
  fileFontSizes: Record<string, number>;
  sidebarOpen: boolean;

  openProject: () => Promise<void>;
  openProjectSnapshot: (files: FileList | File[]) => void;
  loadDirectory: (path: string) => Promise<void>;
  openFile: (path: string) => Promise<void>;
  closeTab: (path: string) => void;
  setActive: (path: string) => void;
  setMode: (path: string, mode: ViewMode) => void;
  toggleMode: (path: string) => void;
  renameFile: (path: string, newName: string) => Promise<void>;
  updateSettings: (partial: Partial<Settings>) => void;
  setFileFontSize: (path: string, size: number) => void;
  bumpFileFontSize: (path: string, delta: number) => void;
  bumpAppZoom: (delta: number) => void;
  resetAppZoom: () => void;
  toggleSidebar: () => void;
  setError: (error: string | null) => void;
}

function projectState(project: ProjectSource) {
  return {
    project,
    tree: buildTree(project.name, project.files.values()),
    tabs: [] as OpenTab[],
    activePath: null,
    contents: {} as Record<string, string>,
    loading: false,
    error: null,
  };
}

/** Initial state for handle mode: the tree is filled lazily, directory by directory. */
function handleProjectState(project: ProjectSource) {
  return {
    project,
    tree: {
      name: project.name,
      path: '',
      kind: 'directory' as const,
      children: [],
    },
    tabs: [] as OpenTab[],
    activePath: null,
    contents: {} as Record<string, string>,
    loading: false,
    error: null,
  };
}

export const useViewerStore = create<ViewerState>()(
  persist(
    (set, get) => ({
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

      openProject: async () => {
        try {
          set({ loading: true, error: null });
          const project = await openProjectWithPicker();
          if (!project) {
            set({ loading: false });
            return;
          }
          set(handleProjectState(project));
          await get().loadDirectory('');
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      loadDirectory: async (path) => {
        const { project } = get();
        if (!project || project.mode !== 'handle' || !project.root) return;
        if (project.loadedDirectories?.has(path)) return;

        try {
          set({ loading: true, error: null });
          const listing = await listDirectory(project, path);
          // A different project may have been opened while listing.
          if (get().project !== project) return;

          const files = new Map(project.files);
          for (const file of listing.files) files.set(file.path, file);

          const loadedDirectories = new Set(project.loadedDirectories ?? []);
          loadedDirectories.add(path);

          const children: FileNode[] = [
            ...listing.directories.map((directory) => ({
              name: directory.name,
              path: directory.path,
              kind: 'directory' as const,
              children: [],
            })),
            ...listing.files.map((file) => ({
              name: file.name,
              path: file.path,
              kind: 'file' as const,
            })),
          ];

          set((state) => ({
            project: { ...project, files, loadedDirectories },
            tree: state.tree
              ? insertChildren(state.tree, path, children)
              : state.tree,
            loading: false,
          }));
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      openProjectSnapshot: (files) => {
        try {
          const project = openProjectFromFiles(files);
          set(projectState(project));
        } catch (error) {
          set({ error: errorMessage(error) });
        }
      },

      openFile: async (path) => {
        const { project, tabs } = get();
        if (!project) return;
        if (tabs.some((tab) => tab.path === path)) {
          set({ activePath: path });
          return;
        }
        try {
          set({ loading: true, error: null });
          const text = await readFileText(project, path);
          const name = path.split('/').pop() ?? path;
          const tab: OpenTab = {
            path,
            name,
            mode: isMarkdownPath(path) ? 'preview' : 'code',
          };
          set((state) => ({
            tabs: [...state.tabs, tab],
            activePath: path,
            contents: { ...state.contents, [path]: text },
            loading: false,
          }));
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      closeTab: (path) =>
        set((state) => {
          const index = state.tabs.findIndex((tab) => tab.path === path);
          const tabs = state.tabs.filter((tab) => tab.path !== path);
          const contents = { ...state.contents };
          delete contents[path];
          const activePath =
            state.activePath === path
              ? (tabs[Math.min(index, tabs.length - 1)]?.path ?? null)
              : state.activePath;
          return { tabs, contents, activePath };
        }),

      setActive: (path) => set({ activePath: path }),

      setMode: (path, mode) =>
        set((state) => ({
          tabs: state.tabs.map((tab) =>
            tab.path === path ? { ...tab, mode } : tab,
          ),
        })),

      toggleMode: (path) =>
        set((state) => ({
          tabs: state.tabs.map((tab) =>
            tab.path === path
              ? { ...tab, mode: tab.mode === 'preview' ? 'code' : 'preview' }
              : tab,
          ),
        })),

      renameFile: async (path, newName) => {
        const { project, tabs, contents, fileFontSizes, activePath } = get();
        if (!project) return;
        const trimmed = newName.trim();
        const oldName = path.split('/').pop() ?? path;
        if (!trimmed || trimmed === oldName) return;
        try {
          set({ loading: true, error: null });
          const next = await renameProjectFile(project, path, trimmed);
          const dir = path.includes('/')
            ? path.slice(0, path.lastIndexOf('/'))
            : '';
          const newPath = dir ? `${dir}/${trimmed}` : trimmed;
          const nextFontSizes = { ...fileFontSizes };
          if (path in nextFontSizes) {
            nextFontSizes[newPath] = nextFontSizes[path];
            delete nextFontSizes[path];
          }
          const nextContents = { ...contents };
          if (path in nextContents) {
            nextContents[newPath] = nextContents[path];
            delete nextContents[path];
          }
          set((state) => ({
            project: next,
            tree: state.tree
              ? renameTreeNode(state.tree, path, newPath, trimmed)
              : state.tree,
            tabs: tabs.map((tab) =>
              tab.path === path
                ? { ...tab, path: newPath, name: trimmed }
                : tab,
            ),
            contents: nextContents,
            fileFontSizes: nextFontSizes,
            activePath: activePath === path ? newPath : activePath,
            loading: false,
          }));
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      updateSettings: (partial) =>
        set((state) => ({
          settings: {
            ...state.settings,
            ...partial,
            appZoom:
              partial.appZoom === undefined
                ? state.settings.appZoom
                : clamp(partial.appZoom, APP_ZOOM_MIN, APP_ZOOM_MAX),
            fontSize:
              partial.fontSize === undefined
                ? state.settings.fontSize
                : clamp(partial.fontSize, FONT_SIZE_MIN, FONT_SIZE_MAX),
          },
        })),

      setFileFontSize: (path, size) =>
        set((state) => ({
          fileFontSizes: {
            ...state.fileFontSizes,
            [path]: clamp(size, FONT_SIZE_MIN, FONT_SIZE_MAX),
          },
        })),

      bumpFileFontSize: (path, delta) =>
        get().setFileFontSize(path, effectiveFontSize(get(), path) + delta),

      bumpAppZoom: (delta) =>
        get().updateSettings({ appZoom: get().settings.appZoom + delta }),

      resetAppZoom: () => get().updateSettings({ appZoom: 1 }),

      toggleSidebar: () =>
        set((state) => ({ sidebarOpen: !state.sidebarOpen })),

      setError: (error) => set({ error }),
    }),
    {
      name: 'bfv:state',
      version: 1,
      partialize: (state) => ({
        settings: state.settings,
        fileFontSizes: state.fileFontSizes,
      }),
    },
  ),
);
