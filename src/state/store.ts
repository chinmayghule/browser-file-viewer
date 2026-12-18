import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  addRecentProject,
  addSnapshotRecentProject,
  getRecentProject,
  listRecentProjects,
  removeRecentProject,
  requestProjectAccess,
  updateRecentProjectSession,
  type ProjectSession,
} from '../lib/recentProjects';
import {
  listDirectory,
  moveProjectEntry,
  openProjectFromFiles,
  openProjectFromHandle,
  openProjectWithPicker,
  readFileText,
  renameProjectFile,
} from '../lib/fs';
import { isMarkdownPath } from '../lib/highlight';
import type { RecentProject } from '../lib/recentProjects';
import { buildTree, insertChildren, moveTreeNode, renameTreeNode } from '../lib/tree';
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
  sidebarSide: 'left',
  sidebarWidth: 260,
  lspEnabled: true,
  shortcuts: {
    fileZoomIn: 'Alt+=',
    fileZoomOut: 'Alt+-',
    fileZoomReset: 'Alt+0',
  },
};

export const APP_ZOOM_MIN = 0.75;
export const APP_ZOOM_MAX = 2;
export const APP_ZOOM_STEP = 0.05;
export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 32;
export const FONT_SIZE_STEP = 1;
export const SIDEBAR_WIDTH_MIN = 200;
export const SIDEBAR_WIDTH_MAX = 480;
export const SIDEBAR_WIDTH_STEP = 8;
export const SIDEBAR_RESIZE_STEP = 16;
export const FILE_ZOOM_MIN = 0.5;
export const FILE_ZOOM_MAX = 3;
export const FILE_ZOOM_STEP = 0.05;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Recents are best-effort: never lose an open project over storage errors. */
async function rememberProject(
  handle: FileSystemDirectoryHandle,
): Promise<string | null> {
  try {
    const recent = await addRecentProject(handle);
    return recent?.id ?? null;
  } catch {
    return null;
  }
}

/** Effective zoom for a file: its saved zoom, else 100%. */
export function effectiveFileZoom(
  state: Pick<ViewerState, 'fileZooms'>,
  path: string,
): number {
  return state.fileZooms[path] ?? 1;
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
  fileZooms: Record<string, number>;
  sidebarOpen: boolean;
  recentProjects: RecentProject[];
  /** Recent-project record backing the open project, for session restore. */
  recentProjectId: string | null;
  /** True while a saved session is being reopened; saves must not clobber it. */
  restoringSession: boolean;
  /** Session waiting for the user to re-pick a snapshot project's folder. */
  pendingSnapshotRestore: { name: string; session?: ProjectSession } | null;

  openProject: () => Promise<void>;
  openProjectSnapshot: (files: FileList | File[]) => Promise<void>;
  openProjectHandle: (
    handle: FileSystemDirectoryHandle,
    recentId?: string,
  ) => Promise<void>;
  restoreSession: (id: string) => Promise<void>;
  saveSession: () => void;
  revealPath: (path: string) => Promise<void>;
  reloadFile: (path?: string) => Promise<void>;
  reloadProject: () => Promise<void>;
  loadRecentProjects: () => Promise<void>;
  openRecentProject: (id: string) => Promise<void>;
  prepareSnapshotRestore: (id: string) => void;
  forgetRecentProject: (id: string) => Promise<void>;
  closeProject: () => void;
  loadDirectory: (path: string) => Promise<void>;
  openFile: (path: string) => Promise<void>;
  closeTab: (path: string) => void;
  moveTab: (from: number, to: number) => void;
  setActive: (path: string) => void;
  setMode: (path: string, mode: ViewMode) => void;
  toggleMode: (path: string) => void;
  renameFile: (path: string, newName: string) => Promise<void>;
  moveEntry: (
    fromPath: string,
    targetDirectory: string,
    newName?: string,
  ) => Promise<void>;
  updateSettings: (partial: Partial<Settings>) => void;
  setFileZoom: (path: string, zoom: number) => void;
  bumpFileZoom: (path: string, delta: number) => void;
  resetFileZoom: (path: string) => void;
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
      fileZooms: {},
      sidebarOpen: true,
      recentProjects: [],
      recentProjectId: null,
      restoringSession: false,
      pendingSnapshotRestore: null,

      openProject: async () => {
        try {
          set({ loading: true, error: null });
          const project = await openProjectWithPicker();
          if (!project) {
            set({ loading: false });
            return;
          }
          set(handleProjectState(project));
          // Remember the project before anything slow: a huge tree must never
          // cost the user their recents entry. The restore guard is set in the
          // same update so the session subscriber never saves an empty session.
          const recentId = project.root ? await rememberProject(project.root) : null;
          set({ recentProjectId: recentId, restoringSession: true });
          try {
            await get().loadDirectory('');
            if (recentId) await get().restoreSession(recentId);
          } finally {
            set({ restoringSession: false });
          }
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      openProjectHandle: async (handle, recentId) => {
        try {
          set({ loading: true, error: null });
          const project = openProjectFromHandle(handle);
          set(handleProjectState(project));
          set({ recentProjectId: recentId ?? null, restoringSession: true });
          try {
            if (!recentId) {
              set({ recentProjectId: await rememberProject(handle) });
            }
            await get().loadDirectory('');
            const id = get().recentProjectId;
            if (id) await get().restoreSession(id);
          } finally {
            set({ restoringSession: false });
          }
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      restoreSession: async (id) => {
        const record = await getRecentProject(id).catch(() => null);
        const session = record?.session;
        if (!session || !get().project) return;

        // Tabs can point into directories that were not expanded this visit.
        for (const saved of session.tabs) {
          await get().revealPath(saved.path);
        }

        const tabs: OpenTab[] = [];
        const contents: Record<string, string> = {};
        let skipped = 0;
        for (const saved of session.tabs) {
          const project = get().project;
          if (!project) return;
          try {
            const text = await readFileText(project, saved.path);
            tabs.push({
              path: saved.path,
              name: saved.path.split('/').pop() ?? saved.path,
              mode: saved.mode,
            });
            contents[saved.path] = text;
          } catch {
            skipped += 1;
          }
        }

        const activePath =
          session.activePath && tabs.some((tab) => tab.path === session.activePath)
            ? session.activePath
            : (tabs[0]?.path ?? null);

        set({
          tabs,
          contents,
          activePath,
          loading: false,
          error:
            skipped > 0
              ? `${skipped} file${skipped === 1 ? '' : 's'} from the last session could not be restored.`
              : null,
        });

        if (activePath) await get().revealPath(activePath);
      },

      saveSession: () => {
        const { recentProjectId, restoringSession, tabs, activePath } = get();
        if (!recentProjectId || restoringSession) return;
        void updateRecentProjectSession(recentProjectId, {
          tabs: tabs.map(({ path, mode }) => ({ path, mode })),
          activePath,
          savedAt: Date.now(),
        }).catch(() => {
          // Session saving is best-effort; never break the viewer for it.
        });
      },

      revealPath: async (path) => {
        const segments = path.split('/').slice(0, -1);
        let current = '';
        for (const segment of segments) {
          current = current ? `${current}/${segment}` : segment;
          await get().loadDirectory(current);
        }
      },

      reloadFile: async (path) => {
        const { project, activePath } = get();
        const target = path ?? activePath;
        if (!project || !target) return;
        try {
          const text = await readFileText(project, target);
          set((state) => ({
            contents: { ...state.contents, [target]: text },
            error: null,
          }));
        } catch (error) {
          set({ error: errorMessage(error) });
        }
      },

      reloadProject: async () => {
        const { project } = get();
        if (!project) return;
        try {
          set({ loading: true, error: null });
          if (project.mode === 'handle' && project.root) {
            const rootName = get().tree?.name ?? project.name;
            set({
              tree: { name: rootName, path: '', kind: 'directory', children: [] },
              project: {
                ...project,
                files: new Map(),
                loadedDirectories: new Set(),
              },
            });
            await get().loadDirectory('');
          }
          const paths = get().tabs.map((tab) => tab.path);
          for (const path of paths) {
            await get().revealPath(path);
            await get().reloadFile(path);
          }
          set({ loading: false });
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      loadRecentProjects: async () => {
        try {
          set({ recentProjects: await listRecentProjects() });
        } catch (error) {
          set({ error: errorMessage(error) });
        }
      },

      openRecentProject: async (id) => {
        const recent = get().recentProjects.find((entry) => entry.id === id);
        if (!recent?.handle) return;
        try {
          set({ loading: true, error: null });
          if (!(await requestProjectAccess(recent.handle))) {
            set({ loading: false, error: 'Access to the project was denied.' });
            return;
          }
          await get().openProjectHandle(recent.handle, recent.id);
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      prepareSnapshotRestore: (id) => {
        const recent = get().recentProjects.find((entry) => entry.id === id);
        set({
          pendingSnapshotRestore: recent
            ? { name: recent.name, session: recent.session }
            : null,
        });
      },

      forgetRecentProject: async (id) => {
        try {
          await removeRecentProject(id);
          set((state) => ({
            recentProjects: state.recentProjects.filter(
              (entry) => entry.id !== id,
            ),
          }));
        } catch (error) {
          set({ error: errorMessage(error) });
        }
      },

      closeProject: () => {
        get().saveSession();
        set({
          project: null,
          tree: null,
          tabs: [],
          activePath: null,
          contents: {},
          loading: false,
          error: null,
          recentProjectId: null,
        });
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

      openProjectSnapshot: async (files) => {
        try {
          const project = openProjectFromFiles(files);
          set(projectState(project));
          const pending = get().pendingSnapshotRestore;
          set({ pendingSnapshotRestore: null, restoringSession: true });
          try {
            let recentId: string | null = null;
            try {
              const recent = await addSnapshotRecentProject(project.name);
              recentId = recent?.id ?? null;
            } catch {
              // Recents are best-effort.
            }
            set({ recentProjectId: recentId });
            if (pending && pending.name === project.name && pending.session) {
              const tabs: OpenTab[] = [];
              const contents: Record<string, string> = {};
              for (const saved of pending.session.tabs) {
                const entry = project.files.get(saved.path);
                if (!entry?.file) continue;
                try {
                  contents[saved.path] = await entry.file.text();
                  tabs.push({
                    path: saved.path,
                    name: saved.path.split('/').pop() ?? saved.path,
                    mode: saved.mode,
                  });
                } catch {
                  // Skip files that cannot be read again.
                }
              }
              const activePath =
                pending.session.activePath &&
                tabs.some((tab) => tab.path === pending.session?.activePath)
                  ? pending.session.activePath
                  : (tabs[0]?.path ?? null);
              set({ tabs, contents, activePath });
            }
          } finally {
            set({ restoringSession: false });
          }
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

      moveTab: (from, to) =>
        set((state) => {
          if (
            from === to ||
            from < 0 ||
            to < 0 ||
            from >= state.tabs.length ||
            to >= state.tabs.length
          ) {
            return state;
          }
          const tabs = [...state.tabs];
          const [tab] = tabs.splice(from, 1);
          tabs.splice(to, 0, tab);
          return { tabs };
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
        const { project, tabs, contents, fileZooms, activePath } = get();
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
          const nextZooms = { ...fileZooms };
          if (path in nextZooms) {
            nextZooms[newPath] = nextZooms[path];
            delete nextZooms[path];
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
            fileZooms: nextZooms,
            activePath: activePath === path ? newPath : activePath,
            loading: false,
          }));
        } catch (error) {
          set({ loading: false, error: errorMessage(error) });
        }
      },

      moveEntry: async (fromPath, targetDirectory, newName) => {
        const { project, tabs, contents, fileZooms, activePath } = get();
        if (!project) return;
        try {
          set({ loading: true, error: null });
          const result = await moveProjectEntry(
            project,
            fromPath,
            targetDirectory,
            { newName },
          );
          const { fromPath: from, toPath: to, project: nextProject } = result;
          if (from === to) {
            set({ loading: false });
            return;
          }
          const remap = (path: string) =>
            path === from || path.startsWith(`${from}/`)
              ? to + path.slice(from.length)
              : path;
          const remapRecord = <T,>(record: Record<string, T>): Record<string, T> => {
            const next: Record<string, T> = {};
            for (const [path, value] of Object.entries(record)) {
              next[remap(path)] = value;
            }
            return next;
          };
          set((state) => ({
            project: nextProject,
            tree: state.tree ? moveTreeNode(state.tree, from, to) : state.tree,
            tabs: tabs.map((tab) => {
              const path = remap(tab.path);
              return path === tab.path
                ? tab
                : { ...tab, path, name: path.split('/').pop() ?? tab.name };
            }),
            contents: remapRecord(contents),
            fileZooms: remapRecord(fileZooms),
            activePath: activePath ? remap(activePath) : activePath,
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
            sidebarWidth:
              partial.sidebarWidth === undefined
                ? state.settings.sidebarWidth
                : clamp(
                    partial.sidebarWidth,
                    SIDEBAR_WIDTH_MIN,
                    SIDEBAR_WIDTH_MAX,
                  ),
          },
        })),

      setFileZoom: (path, zoom) =>
        set((state) => ({
          fileZooms: {
            ...state.fileZooms,
            [path]: clamp(zoom, FILE_ZOOM_MIN, FILE_ZOOM_MAX),
          },
        })),

      bumpFileZoom: (path, delta) =>
        get().setFileZoom(path, effectiveFileZoom(get(), path) + delta),

      resetFileZoom: (path) =>
        set((state) => {
          const fileZooms = { ...state.fileZooms };
          delete fileZooms[path];
          return { fileZooms };
        }),

      bumpAppZoom: (delta) =>
        get().updateSettings({ appZoom: get().settings.appZoom + delta }),

      resetAppZoom: () => get().updateSettings({ appZoom: 1 }),

      toggleSidebar: () =>
        set((state) => ({ sidebarOpen: !state.sidebarOpen })),

      setError: (error) => set({ error }),
    }),
    {
      name: 'bfv:state',
      version: 2,
      partialize: (state) => ({
        settings: state.settings,
        fileZooms: state.fileZooms,
        sidebarOpen: state.sidebarOpen,
      }),
      migrate: (persisted, version) => {
        const state = persisted as {
          settings?: Partial<Settings>;
          fileZooms?: Record<string, number>;
          fileFontSizes?: Record<string, number>;
        };
        if (version < 2 && state.fileFontSizes) {
          const base = state.settings?.fontSize ?? DEFAULT_SETTINGS.fontSize;
          state.fileZooms = Object.fromEntries(
            Object.entries(state.fileFontSizes).map(([path, size]) => [
              path,
              clamp(size / base, FILE_ZOOM_MIN, FILE_ZOOM_MAX),
            ]),
          );
          delete state.fileFontSizes;
        }
        return state as unknown as ViewerState;
      },
      merge: (persisted, current) => {
        const state = persisted as Partial<ViewerState>;
        return {
          ...current,
          ...state,
          settings: {
            ...current.settings,
            ...state.settings,
            shortcuts: {
              ...current.settings.shortcuts,
              ...state.settings?.shortcuts,
            },
          },
          fileZooms: state.fileZooms ?? current.fileZooms,
        };
      },
    },
  ),
);
