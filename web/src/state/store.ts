// All client state: the lazily loaded tree, open tabs and the active file.

import { createEffect, createRoot, createStore } from 'solid-js'
import { Api, type Entry, type FsEvent, type IndexEntry, type Match, takeToken } from '../lib/api'
import { flattenTree, topLevelPaths } from '../lib/tree'
import { isImagePath, isRasterImagePath, isSvgPath } from '../lib/fileKinds'
import { APP_ZOOM, DEFAULT_FILE_ZOOM, FILE_ZOOM, FONT_SIZE, FONT_STACKS, INDENT_SIZES, SIDEBAR_WIDTH } from '../lib/constants'
import { narrow } from '../lib/media'
import { DEFAULT_SHORTCUTS, mergeShortcuts, type ShortcutAction, type Shortcuts } from '../lib/shortcuts'
import { readJSON, writeJSON } from '../lib/storage'
import { readCursor, readScroll, saveSession, sessions } from './session'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Zoom factors are stored as fractions; the grid is reasoned in whole percent. */
const ZOOM_PERCENT = 100
const zoomPercent = (zoom: number) => Math.round(zoom * ZOOM_PERCENT)

const clampFileZoom = (zoom: number) =>
  clamp(zoomPercent(zoom) / ZOOM_PERCENT, FILE_ZOOM.min, FILE_ZOOM.max)

/** File zoom step in whole percent, derived from FILE_ZOOM so the grid has one source. */
const FILE_ZOOM_STEP = Math.round(FILE_ZOOM.step * ZOOM_PERCENT)

/**
 * Snaps a file zoom to the step grid in one direction: the next step above (or
 * below) the current value, so an off-grid 117% goes to 120%, never 122%.
 */
const stepFileZoom = (zoom: number, direction: 1 | -1): number => {
  const percent = zoomPercent(zoom)
  const snapped =
    direction > 0
      ? Math.floor(percent / FILE_ZOOM_STEP) * FILE_ZOOM_STEP + FILE_ZOOM_STEP
      : Math.ceil(percent / FILE_ZOOM_STEP) * FILE_ZOOM_STEP - FILE_ZOOM_STEP
  return clamp(snapped / ZOOM_PERCENT, FILE_ZOOM.min, FILE_ZOOM.max)
}

const clampAppZoom = (zoom: number) => clamp(Number(zoom.toFixed(2)), APP_ZOOM.min / 100, APP_ZOOM.max / 100)

export type Tab = {
  path: string
  doc: string
  saved: string
  mode: 'edit' | 'preview'
  /** Set when the file changed on disk while the tab is dirty. */
  changedOnDisk: boolean
  /** Per-file zoom factor applied to the editor font. */
  zoom: number
  /** Caret position in this tab, 1-based; restored when the tab reopens. */
  cursor: { line: number; col: number }
  /** Editor scroll offset in px; restored when the tab reopens. */
  scroll: number
}

type State = {
  entries: Record<string, Entry[]>
  expanded: Record<string, boolean>
  tabs: Tab[]
  /** Per-file editor zoom by path, so it survives closing a tab. */
  fileZooms: Record<string, number>
  active: string | null
  status: string
  searchResults: Match[]
  /** The content-search query; non-empty means the sidebar shows results, not the tree. */
  searchQuery: string
  /** A content search is streaming results right now. */
  searching: boolean
  rootPath: string
  /** Home screen shown over an open project (the sidebar header's home button). */
  homeOpen: boolean
  /** Folders opened before, most recent first. */
  recents: Recent[]
  /** False until the first /api/info answers: avoids a home-screen flash. */
  booted: boolean
  lspEnabled: boolean
  settingsOpen: boolean
  settings: Settings
  /** Caret position in the active tab, 1-based. */
  cursor: { line: number; col: number }
  /** Whether the sidebar is shown (Ctrl+B). */
  sidebarOpen: boolean
  /** Multi-selected tree paths (Ctrl/Shift click). */
  selected: string[]
  /** Where a Shift range starts: the last row selected without Shift. */
  selectionAnchor: string | null
  /** The last trashable delete: what an Undo would restore. */
  lastDelete: DeletedBatch | null
  /** Whether the sidebar drawer is shown over the editor under the md breakpoint. */
  drawerOpen: boolean
  /** The quick-open palette overlay is shown. */
  quickOpen: boolean
  /** The Spotlight command palette is shown. */
  spotlightOpen: boolean
  /** The "new file" path prompt is shown. */
  newFileOpen: boolean
  /** Recently closed tabs, newest last, for reopen (Alt+Shift+T). */
  closedTabs: { path: string; mode: Tab['mode'] }[]
  /** Bumped to ask the search input to take focus. */
  searchFocusRequest: number
  /** Every file and folder of the current root, streamed from /api/files. */
  quickIndex: IndexEntry[]
  /** Root the index belongs to; entries from another root are never ranked. */
  quickIndexRoot: string
  /** The index may be missing entries after creates/renames; refresh on next open. */
  quickIndexStale: boolean
  /** The index stream is still arriving. */
  quickIndexing: boolean
  /** A search hit asked the editor to reveal this line once its tab shows. */
  pendingReveal: { path: string; line: number } | null
}

/** Entries moved to the trash by the last delete, with their restore tokens. */
export type DeletedBatch = { items: { path: string; trash: string }[] }

export type Settings = {
  theme: 'dark' | 'light' | 'system'
  /** Editor font size in px. */
  fontSize: number
  /** Whole-app zoom factor. */
  zoom: number
  /** Sidebar width in px. */
  sidebarWidth: number
  /** Editor (file) font: Cascadia Code, Inter or the system stack. */
  fontFamily: keyof typeof FONT_STACKS
  /** Indent with tab characters or spaces; auto follows the file content. */
  indentStyle: 'auto' | 'tabs' | 'spaces'
  /** Columns per indent level (also the tab width); auto follows the file. */
  indentSize: 'auto' | (typeof INDENT_SIZES)[number]
  /** Reading-pane font for the markdown preview. */
  readingFont: 'system' | 'serif' | 'monospace'
  /** Soft-wraps long lines in the editor. */
  wordWrap: boolean
  sidebarSide: 'left' | 'right'
  /** Reduce-motion preference: follow the OS, force it on or off. */
  motion: 'system' | 'reduce' | 'full'
  /** Rebindable keyboard shortcuts. */
  shortcuts: Shortcuts
}

const SETTINGS_KEY = 'bfv-settings'
/** v1 was the flat Settings object; v2 wrapped it; v3 moved shortcuts to Alt. */
const SETTINGS_VERSION = 3

const defaultSettings: Settings = {
  theme: 'system',
  fontSize: 14,
  zoom: DEFAULT_FILE_ZOOM,
  sidebarWidth: 260,
  fontFamily: 'system',
  indentStyle: 'auto',
  indentSize: 'auto',
  readingFont: 'system',
  wordWrap: true,
  sidebarSide: 'left',
  motion: 'system',
  shortcuts: { ...DEFAULT_SHORTCUTS },
}

/** What bfv-settings holds: settings plus the small persisted workspace bits. */
type PersistedSettings = {
  version: number
  settings: Settings
  lspEnabled: boolean
  sidebarOpen: boolean
  fileZooms: Record<string, number>
}

type RestoredSettings = Omit<PersistedSettings, 'version'>

const MOTION_VALUES: readonly Settings['motion'][] = ['system', 'reduce', 'full']

/** Fill missing fields from defaults and clamp values an old blob may hold. */
function mergeSettings(raw?: Partial<Settings>, legacyShortcuts = false): Settings {
  const merged: Settings = {
    ...defaultSettings,
    ...raw,
    shortcuts: mergeShortcuts(raw?.shortcuts, legacyShortcuts),
  }
  const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback)
  if (!(merged.fontFamily in FONT_STACKS)) merged.fontFamily = defaultSettings.fontFamily
  if (!['auto', 'tabs', 'spaces'].includes(merged.indentStyle)) merged.indentStyle = defaultSettings.indentStyle
  if (merged.indentSize !== 'auto' && !(INDENT_SIZES as readonly number[]).includes(merged.indentSize)) {
    merged.indentSize = defaultSettings.indentSize
  }
  merged.fontSize = clamp(finite(merged.fontSize, defaultSettings.fontSize), FONT_SIZE.min, FONT_SIZE.max)
  merged.zoom = clampAppZoom(finite(merged.zoom, defaultSettings.zoom))
  merged.sidebarWidth = clamp(finite(merged.sidebarWidth, defaultSettings.sidebarWidth), SIDEBAR_WIDTH.min, SIDEBAR_WIDTH.max)
  if (!MOTION_VALUES.includes(merged.motion)) merged.motion = defaultSettings.motion
  return merged
}

function readSettings(): RestoredSettings {
  const fallback: RestoredSettings = { settings: mergeSettings(), lspEnabled: true, sidebarOpen: true, fileZooms: {} }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (typeof parsed.settings !== 'object' || parsed.settings === null) {
      // v1 stored the flat Settings object; the new fields take their defaults.
      return { ...fallback, settings: mergeSettings(parsed as Partial<Settings>, true) }
    }
    const blob = parsed as unknown as Partial<PersistedSettings>
    return {
      settings: mergeSettings(blob.settings, (blob.version ?? 1) < SETTINGS_VERSION),
      lspEnabled: blob.lspEnabled ?? true,
      sidebarOpen: blob.sidebarOpen ?? true,
      fileZooms: blob.fileZooms ?? {},
    }
  } catch {
    return fallback
  }
}

const restored = readSettings()

/** A folder in the home screen's recents list. */
export type Recent = { path: string; name: string; at: number }

const RECENTS_KEY = 'bfv-recents'
const MAX_RECENTS = 10

/** Recents from storage, most recent first, malformed entries dropped. */
function readRecents(): Recent[] {
  const raw = readJSON<Recent[]>(RECENTS_KEY)
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (r): r is Recent =>
        !!r && typeof r.path === 'string' && r.path !== '' && typeof r.name === 'string' && Number.isFinite(r.at),
    )
    .slice(0, MAX_RECENTS)
}

const api = new Api(takeToken())

export { api }

const [state, setState] = createStore<State>({
  entries: {},
  expanded: { '': true },
  tabs: [],
  fileZooms: restored.fileZooms,
  active: null,
  status: '',
  searchResults: [],
  searchQuery: '',
  searching: false,
  rootPath: '',
  homeOpen: false,
  recents: readRecents(),
  booted: false,
  lspEnabled: restored.lspEnabled,
  settingsOpen: false,
  settings: restored.settings,
  cursor: { line: 1, col: 1 },
  sidebarOpen: restored.sidebarOpen,
  selected: [],
  selectionAnchor: null,
  lastDelete: null,
  drawerOpen: false,
  quickOpen: false,
  spotlightOpen: false,
  newFileOpen: false,
  closedTabs: [],
  searchFocusRequest: 0,
  quickIndex: [],
  quickIndexRoot: '',
  quickIndexStale: false,
  quickIndexing: false,
  pendingReveal: null,
})

/** Snapshots the settings region: settings, LSP, sidebar and per-file zooms. */
function writeSettings(): void {
  try {
    const blob: PersistedSettings = {
      version: SETTINGS_VERSION,
      settings: state.settings,
      lspEnabled: state.lspEnabled,
      sidebarOpen: state.sidebarOpen,
      fileZooms: state.fileZooms,
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(blob))
  } catch {
    // storage unavailable: settings just won't persist
  }
}

// The settings region persists itself. Event handlers are batched, so an
// effect (which runs after the batch applies) is the only place that always
// sees the final values.
createRoot(() => {
  createEffect(
    () => JSON.stringify([state.settings, state.lspEnabled, state.sidebarOpen, state.fileZooms]),
    () => writeSettings(),
  )
})

let searchAbort: AbortController | undefined
let quickAbort: AbortController | undefined

/** Entries buffered before a quick-index stream flush reaches the store. */
const INDEX_FLUSH = 500

/** Closed tabs remembered for reopen (Alt+Shift+T). */
const MAX_CLOSED_TABS = 20

export const store = state

const parentOf = (path: string) => path.split('/').slice(0, -1).join('')
const tabOf = (path: string) => state.tabs.find((t) => t.path === path)

/** Markdown files open rendered by default. */
export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path)

/** Raster images have no text view, so they never leave the preview. */
export const isRasterImage = (path: string) => isRasterImagePath(path)

/** Files with a preview and a meaningful code view (the raw toggle). */
export const hasCodeView = (path: string) => isMarkdown(path) || isSvgPath(path)

export type PreviewKind = 'markdown' | 'image'

/** Which preview a path renders, or null when it opens in the editor. */
export function previewKind(path: string): PreviewKind | null {
  if (isMarkdown(path)) return 'markdown'
  if (isImagePath(path)) return 'image'
  return null
}

const defaultMode = (path: string): Tab['mode'] => (previewKind(path) ? 'preview' : 'edit')

// Solid 2 stores update as drafts: mutate inside the callback, return nothing.
const update = (patch: Partial<State>) =>
  setState((s) => {
    Object.assign(s, patch)
  })

const patchTab = (path: string, patch: Partial<Tab>) =>
  setState((s) => {
    const tab = s.tabs.find((t) => t.path === path)
    if (tab) Object.assign(tab, patch)
  })

/** Maps a path and everything under it through one move: `a` → `b` maps `a/x` → `b/x`. */
const remapPath = (path: string, from: string, to: string) =>
  path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path

/** Same order as the server's listings: directories first, then by lowercased name. */
const byName = (a: Entry, b: Entry) => {
  if (a.dir !== b.dir) return a.dir ? -1 : 1
  const an = a.name.toLowerCase()
  const bn = b.name.toLowerCase()
  return an < bn ? -1 : an > bn ? 1 : 0
}

/**
 * Applies a completed move: loaded listings of a moved directory follow it,
 * the entry changes parent, expanded dirs follow, and every open tab keeps its
 * document, mode and zoom under the new path.
 */
function applyMove(from: string, to: string): void {
  setState((s) => {
    const oldParent = parentOf(from)
    const newParent = parentOf(to)
    const moved = s.entries[oldParent]?.find((e) => e.path === from)

    for (const dir of Object.keys(s.entries)) {
      if (dir === from || dir.startsWith(`${from}/`)) {
        s.entries[remapPath(dir, from, to)] = s.entries[dir].map((e) => ({ ...e, path: remapPath(e.path, from, to) }))
        delete s.entries[dir]
      }
    }
    if (s.entries[oldParent]) s.entries[oldParent] = s.entries[oldParent].filter((e) => e.path !== from)
    if (moved && s.entries[newParent]) {
      const name = to.split('/').pop() ?? to
      s.entries[newParent] = [...s.entries[newParent].filter((e) => e.path !== to), { ...moved, name, path: to }].sort(byName)
    }

    for (const dir of Object.keys(s.expanded)) {
      const mapped = remapPath(dir, from, to)
      if (mapped === dir) continue
      s.expanded[mapped] = s.expanded[dir]
      delete s.expanded[dir]
    }

    for (const tab of s.tabs) tab.path = remapPath(tab.path, from, to)
    if (s.active) s.active = remapPath(s.active, from, to)
    s.selected = s.selected.map((p) => remapPath(p, from, to))
    if (s.selectionAnchor) s.selectionAnchor = remapPath(s.selectionAnchor, from, to)
  })
}

/**
 * Applies entries removed from disk: listings, expanded dirs, tabs (the active
 * one falls to a neighbor) and the selection go with them.
 */
function applyDelete(paths: string[]): void {
  if (!paths.length) return
  const gone = (p: string) => paths.some((d) => p === d || p.startsWith(`${d}/`))
  setState((s) => {
    for (const dir of Object.keys(s.entries)) {
      if (dir && gone(dir)) {
        delete s.entries[dir]
        continue
      }
      s.entries[dir] = s.entries[dir].filter((e) => !gone(e.path))
    }
    for (const dir of Object.keys(s.expanded)) {
      if (dir && gone(dir)) delete s.expanded[dir]
    }
    const activeIndex = s.tabs.findIndex((t) => t.path === s.active)
    s.tabs = s.tabs.filter((t) => !gone(t.path))
    if (s.active && gone(s.active)) {
      s.active = (s.tabs[activeIndex] ?? s.tabs[activeIndex - 1])?.path ?? null
    }
    s.selected = s.selected.filter((p) => !gone(p))
    if (s.selectionAnchor && gone(s.selectionAnchor)) s.selectionAnchor = null
  })
}

/** Debounce for session writes: a burst of tab or tree changes becomes one write. */
const SESSION_PERSIST_DELAY_MS = 150

let sessionPersistTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Queues a session snapshot after the current burst of changes. The timer
 * callback runs after Solid applies the batch, so it sees the final state;
 * `persistSession` itself skips while a root switch is applying.
 */
function scheduleSessionPersist(): void {
  if (sessionPersistTimer !== undefined) clearTimeout(sessionPersistTimer)
  sessionPersistTimer = setTimeout(() => {
    sessionPersistTimer = undefined
    actions.persistSession()
  }, SESSION_PERSIST_DELAY_MS)
}

export const actions = {
  async loadInfo(): Promise<void> {
    try {
      const info = await api.info()
      update({ rootPath: info.root })
    } catch (err) {
      update({ status: `info failed: ${(err as Error).message}` })
    }
  },

  /** Boot: learns the root (there may be none) and restores its tree/session. */
  async boot(): Promise<void> {
    await actions.loadInfo()
    update({ booted: true })
    if (!state.rootPath) return
    recordRecent(state.rootPath)
    await actions.loadDir('')
    await actions.restoreSession()
  },

  /** Shows or hides the home screen over an open project. */
  toggleHome(open?: boolean): void {
    const next = open ?? !state.homeOpen
    update({ homeOpen: next })
    if (next) actions.closeDrawer()
  },

  /** Opens a folder as the project root, then restores that root's session. */
  async switchRoot(path: string): Promise<boolean> {
    try {
      const { root } = await api.switchRoot(path)
      await applyRoot(root)
      return true
    } catch (err) {
      update({ status: `open ${path} failed: ${(err as Error).message}` })
      return false
    }
  },

  /** Closes the project: saves its session, then drops every per-root piece. */
  async closeProject(): Promise<void> {
    if (!state.rootPath) return
    actions.persistSession()
    try {
      await api.closeRoot()
    } catch (err) {
      update({ status: `close failed: ${(err as Error).message}` })
      return
    }
    resetRoot()
  },

  /** A root event from the server: it is authoritative over local state. */
  handleRootEvent(root: string): void {
    if (root === state.rootPath) return
    if (!root) {
      resetRoot()
      return
    }
    void applyRoot(root)
  },

  /** Drops one folder from the recents list. */
  forgetRecent(path: string): void {
    const recents = state.recents.filter((r) => r.path !== path)
    update({ recents })
    writeJSON(RECENTS_KEY, recents)
  },

  /** Turns language-server integration on or off for tabs opened from now on. */
  setLspEnabled(enabled: boolean): void {
    update({ lspEnabled: enabled })
  },

  /** Opens or closes the settings panel; palettes close behind it. */
  toggleSettings(open?: boolean): void {
    const shown = open ?? !state.settingsOpen
    update({ settingsOpen: shown, ...(shown ? { quickOpen: false, spotlightOpen: false } : {}) })
  },

  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    setState((s) => {
      s.settings[key] = value
    })
  },

  /** Rebinds one shortcut. The persistence effect writes it after the batch. */
  setShortcut(action: ShortcutAction, keys: string): void {
    setState((s) => {
      s.settings.shortcuts[action] = keys
    })
  },

  resetShortcut(action: ShortcutAction): void {
    actions.setShortcut(action, DEFAULT_SHORTCUTS[action])
  },

  /** Snapshots the settings region to localStorage. */
  persistSettings(): void {
    writeSettings()
  },

  resetSettings(): void {
    setState((s) => {
      Object.assign(s.settings, defaultSettings)
      s.settings.shortcuts = { ...DEFAULT_SHORTCUTS }
    })
  },

  /** Writes the reopenable parts of the current root's state. */
  persistSession(): void {
    if (!state.rootPath || applyingRoot) return
    saveSession({
      root: state.rootPath,
      tabs: state.tabs.map((t) => ({ path: t.path, mode: t.mode, cursor: t.cursor, scroll: t.scroll })),
      active: state.active,
      expanded: Object.keys(state.expanded).filter((p) => state.expanded[p]),
    })
  },

  /** Reopens the stored session of the current root: expanded dirs and tabs. */
  async restoreSession(): Promise<void> {
    const session = sessions[state.rootPath]
    if (!session) return
    const generation = rootGeneration
    const current = () => generation === rootGeneration && session.root === state.rootPath
    for (const dir of session.expanded) {
      if (!current()) return
      if (state.expanded[dir]) continue
      setState((s) => {
        s.expanded[dir] = true
      })
      await actions.loadDir(dir)
    }
    // Store updates apply in batches, so don't trust state.tabs right after a
    // push: track what is (or will be) open locally.
    const known = new Set(state.tabs.map((t) => t.path))
    for (const { path, mode, cursor, scroll } of session.tabs) {
      if (!current()) return
      if (known.has(path)) continue
      try {
        const raster = isRasterImagePath(path)
        const doc = raster ? '' : await api.read(path)
        if (!current()) return
        known.add(path)
        setState((s) => {
          s.tabs.push({
            path,
            doc,
            saved: doc,
            mode: raster ? 'preview' : mode,
            changedOnDisk: false,
            zoom: s.fileZooms[path] ?? DEFAULT_FILE_ZOOM,
            cursor: readCursor(cursor),
            scroll: readScroll(scroll),
          })
        })
      } catch {
        // deleted since the last session
      }
    }
    if (session.active && known.has(session.active)) update({ active: session.active })
  },

  async loadDir(path: string): Promise<void> {
    if (state.entries[path]) return
    // Entries are relative to the root: drop a listing that arrives after a switch.
    const root = state.rootPath
    try {
      const entries = await api.list(path)
      if (root !== state.rootPath) return
      setState((s) => {
        s.entries[path] = entries
      })
    } catch (err) {
      if (root !== state.rootPath) return
      update({ status: `list ${path || '/'} failed: ${(err as Error).message}` })
    }
  },

  /** Re-lists one loaded directory, dropping it when it is gone. */
  async reloadDir(dir: string): Promise<void> {
    try {
      const entries = await api.list(dir)
      setState((s) => {
        s.entries[dir] = entries
      })
    } catch {
      setState((s) => {
        delete s.entries[dir]
      })
    }
  },

  /** Re-lists every directory loaded so far (the sidebar's reload button). */
  async reloadProject(): Promise<void> {
    const dirs = Object.keys(state.entries)
    for (const dir of dirs) await actions.reloadDir(dir)
    update({ status: dirs.length > 1 ? `reloaded ${dirs.length} folders` : 'reloaded project' })
  },

  async toggleDir(path: string): Promise<void> {
    const open = !state.expanded[path]
    setState((s) => {
      s.expanded[path] = open
    })
    scheduleSessionPersist()
    if (open) await actions.loadDir(path)
  },

  /**
   * Selects a tree row: a plain click replaces the selection, Ctrl/Cmd toggles
   * one row, Shift selects the range between the anchor and this row.
   */
  selectEntry(path: string, mode: 'replace' | 'toggle' | 'range' = 'replace'): void {
    setState((s) => {
      if (mode === 'range') {
        const order = flattenTree(s.entries, s.expanded).map((r) => r.entry.path)
        const anchor = s.selectionAnchor && order.includes(s.selectionAnchor) ? s.selectionAnchor : path
        const from = order.indexOf(anchor)
        const to = order.indexOf(path)
        if (from >= 0 && to >= 0) {
          s.selected = order.slice(Math.min(from, to), Math.max(from, to) + 1)
        } else {
          s.selected = [path]
          s.selectionAnchor = path
        }
        return
      }
      if (mode === 'toggle') {
        const index = s.selected.indexOf(path)
        if (index >= 0) s.selected.splice(index, 1)
        else s.selected.push(path)
        s.selectionAnchor = path
        return
      }
      s.selected = [path]
      s.selectionAnchor = path
    })
  },

  /** Selects every visible row (Ctrl+A in the tree). */
  selectAll(): void {
    setState((s) => {
      s.selected = flattenTree(s.entries, s.expanded).map((r) => r.entry.path)
      s.selectionAnchor = s.selected[0] ?? null
    })
  },

  clearSelection(): void {
    update({ selected: [], selectionAnchor: null })
  },

  /** Renames one entry in place; `name` is the new base name. Resolves true on success. */
  renameEntry(path: string, name: string): Promise<boolean> {
    const parent = parentOf(path)
    return actions.moveEntry(path, parent ? `${parent}/${name}` : name)
  },

  /** Moves or renames one entry to the full destination path. Resolves true on success. */
  async moveEntry(from: string, to: string): Promise<boolean> {
    if (!from || !to || from === to) return false
    try {
      await api.move(from, to)
      applyMove(from, to)
      scheduleSessionPersist()
      update({ status: `moved ${from} → ${to}` })
      return true
    } catch (err) {
      update({ status: `move ${from} failed: ${(err as Error).message}` })
      return false
    }
  },

  /**
   * Deletes entries - into the trash by default, so Undo can bring them back,
   * or from disk when permanent - and closes everything they held.
   */
  async deleteEntries(paths: string[], permanent = false): Promise<boolean> {
    const targets = topLevelPaths(paths)
    if (!targets.length) return false
    try {
      const report = await api.delete(targets, permanent)
      applyDelete(report.deleted.map((d) => d.path))
      const trashed = report.deleted.filter((d): d is { path: string; trash: string } => !!d.trash)
      const n = report.deleted.length
      update({
        lastDelete: !permanent && trashed.length ? { items: trashed } : null,
        status: report.failed.length
          ? `${permanent ? 'delete' : 'trash'} failed for ${report.failed.length} of ${targets.length}: ${report.failed[0].error}`
          : `${permanent ? 'deleted' : 'moved to trash'}: ${n} item${n === 1 ? '' : 's'}`,
      })
      return report.failed.length === 0
    } catch (err) {
      update({ status: `delete failed: ${(err as Error).message}` })
      return false
    }
  },

  /** Restores the last delete from the trash and reloads its folders. */
  async undoDelete(): Promise<void> {
    const batch = state.lastDelete
    if (!batch?.items.length) return
    try {
      const report = await api.restore(batch.items.map((i) => i.trash))
      update({
        lastDelete: null,
        status: report.failed.length
          ? `undo failed for ${report.failed.length}: ${report.failed[0].error}`
          : `restored ${report.restored.length} item${report.restored.length === 1 ? '' : 's'}`,
      })
      for (const dir of new Set(report.restored.map((r) => parentOf(r.path)))) {
        if (state.entries[dir]) await actions.reloadDir(dir)
      }
    } catch (err) {
      update({ status: `undo failed: ${(err as Error).message}` })
    }
  },

  dismissUndo(): void {
    update({ lastDelete: null })
  },

  async openFile(path: string): Promise<void> {
    actions.closeDrawer()
    if (tabOf(path)) {
      update({ active: path })
      scheduleSessionPersist()
      return
    }
    // Raster images are not text: the preview streams them from /api/raw.
    let doc = ''
    if (!isRasterImagePath(path)) {
      try {
        doc = await api.read(path)
      } catch (err) {
        update({ status: `open ${path} failed: ${(err as Error).message}` })
        return
      }
    }
    setState((s) => {
      s.tabs.push({
        path,
        doc,
        saved: doc,
        mode: defaultMode(path),
        changedOnDisk: false,
        zoom: s.fileZooms[path] ?? DEFAULT_FILE_ZOOM,
        cursor: { line: 1, col: 1 },
        scroll: 0,
      })
      s.active = path
    })
    scheduleSessionPersist()
  },

  closeTab(path: string): void {
    if (!tabOf(path)) return
    setState((s) => {
      const index = s.tabs.findIndex((t) => t.path === path)
      if (index < 0) return
      const [closed] = s.tabs.splice(index, 1)
      s.closedTabs = [...s.closedTabs, { path: closed.path, mode: closed.mode }].slice(-MAX_CLOSED_TABS)
      if (s.active === path) {
        const next = s.tabs[index] ?? s.tabs[index - 1]
        s.active = next?.path ?? null
      }
    })
    scheduleSessionPersist()
  },

  /** Reopens the most recently closed tab (Alt+Shift+T), newest first. */
  async reopenClosedTab(): Promise<void> {
    while (state.closedTabs.length > 0) {
      const last = state.closedTabs[state.closedTabs.length - 1]
      update({ closedTabs: state.closedTabs.slice(0, -1) })
      if (state.tabs.some((t) => t.path === last.path)) {
        update({ active: last.path })
        return
      }
      try {
        const doc = await api.read(last.path)
        setState((s) => {
          s.tabs.push({
            path: last.path,
            doc,
            saved: doc,
            mode: last.mode,
            changedOnDisk: false,
            zoom: s.fileZooms[last.path] ?? DEFAULT_FILE_ZOOM,
            cursor: { line: 1, col: 1 },
            scroll: 0,
          })
          s.active = last.path
        })
        return
      } catch {
        // deleted since it closed: try the one before
      }
    }
  },

  activate(path: string): void {
    update({ active: path })
    scheduleSessionPersist()
  },

  /** Moves tab `from` before tab `to` (drag and drop on the tab strip). */
  moveTab(from: string, to: string): void {
    if (from === to) return
    setState((s) => {
      const index = s.tabs.findIndex((t) => t.path === from)
      if (index < 0) return
      const [tab] = s.tabs.splice(index, 1)
      const target = s.tabs.findIndex((t) => t.path === to)
      s.tabs.splice(target < 0 ? s.tabs.length : target, 0, tab)
    })
    scheduleSessionPersist()
  },

  setDoc(path: string, doc: string): void {
    patchTab(path, { doc })
  },

  setCursor(line: number, col: number): void {
    setState((s) => {
      s.cursor.line = line
      s.cursor.col = col
      const tab = s.tabs.find((t) => t.path === s.active)
      if (tab) tab.cursor = { line, col }
    })
  },

  /** Remembers the editor scroll offset of one tab for the session. */
  setScroll(path: string, scroll: number): void {
    setState((s) => {
      const tab = s.tabs.find((t) => t.path === path)
      if (tab) tab.scroll = Math.max(0, Math.round(scroll))
    })
  },

  /** Ctrl+B and the strip button: a drawer under md, the docked sidebar above it. */

  /** Ctrl+B and the strip button: a drawer under md, the docked sidebar above it. */
  toggleSidebar(): void {
    if (narrow()) {
      update({ drawerOpen: !state.drawerOpen })
      return
    }
    update({ sidebarOpen: !state.sidebarOpen })
  },

  /** Opens or closes the quick-open palette (Alt+P). Spotlight yields to it. */
  toggleQuickOpen(open?: boolean): void {
    const shown = open ?? !state.quickOpen
    update({ quickOpen: shown, ...(shown ? { spotlightOpen: false } : {}) })
  },

  /** Opens or closes the Spotlight command palette (Alt+Shift+P). */
  toggleSpotlight(open?: boolean): void {
    const shown = open ?? !state.spotlightOpen
    update({ spotlightOpen: shown, ...(shown ? { quickOpen: false } : {}) })
  },

  /** Opens or closes the new-file path prompt (Alt+T). */
  toggleNewFile(open?: boolean): void {
    update({ newFileOpen: open ?? !state.newFileOpen })
  },

  /** Shows the sidebar and asks the search input to take focus (Alt+Shift+F). */
  focusSearch(): void {
    if (narrow()) {
      update({ drawerOpen: true, searchFocusRequest: state.searchFocusRequest + 1 })
      return
    }
    update({ sidebarOpen: true, searchFocusRequest: state.searchFocusRequest + 1 })
  },

  /**
   * Creates an empty file through the save endpoint and opens it (Alt+T).
   * An existing path is opened, never overwritten; missing parents are an
   * error the status bar reports.
   */
  async createFile(path: string): Promise<boolean> {
    path = path.trim().replace(/^\/+/, '')
    if (!path) return false
    const parent = parentOf(path)
    const name = path.split('/').pop() ?? path
    try {
      const entries = await api.list(parent)
      const existing = entries.find((e) => e.name === name)
      if (existing) {
        if (existing.dir) {
          update({ status: `${path} is a folder` })
          return false
        }
        await actions.openFile(path)
        return true
      }
      await api.save(path, '')
      await actions.openFile(path)
      if (parent) await actions.expandFolder(parent)
      update({ status: `created ${path}` })
      return true
    } catch (err) {
      update({ status: `create ${path} failed: ${(err as Error).message}` })
      return false
    }
  },

  /**
   * Streams the project index into the store for quick open. Cached per root
   * until a create/rename makes it stale; force re-walks.
   */
  async ensureQuickIndex(force = false): Promise<void> {
    const root = state.rootPath
    if (!root) return
    if (!force && state.quickIndexRoot === root && !state.quickIndexStale && state.quickIndex.length > 0) return
    quickAbort?.abort()
    const ctrl = new AbortController()
    quickAbort = ctrl
    // A newer fetch, a root switch or an abort makes this one irrelevant.
    const current = () => quickAbort === ctrl && !ctrl.signal.aborted && root === state.rootPath
    const collected: IndexEntry[] = []
    let flushed = 0
    const flush = () => {
      if (flushed === collected.length || !current()) return
      const batch = collected.slice(flushed)
      flushed = collected.length
      setState((s) => {
        s.quickIndex.push(...batch)
      })
    }
    setState((s) => {
      s.quickIndex = []
      s.quickIndexRoot = root
      s.quickIndexStale = false
      s.quickIndexing = true
    })
    try {
      await api.files((entry) => {
        collected.push(entry)
        if (collected.length % INDEX_FLUSH === 0) flush()
      }, ctrl.signal)
      if (current()) {
        flush()
        update({ quickIndexStale: false, quickIndexing: false })
      }
    } catch {
      // aborted or disconnected: the next open retries
      if (current()) update({ quickIndexStale: true, quickIndexing: false })
    }
  },

  /** Expands a folder and every ancestor so the tree shows it (quick open Enter). */
  async expandFolder(path: string): Promise<void> {
    const parts = path.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/')
      if (!state.expanded[dir]) {
        setState((s) => {
          s.expanded[dir] = true
        })
      }
      await actions.loadDir(dir)
    }
  },

  /** Opens a search hit and asks the editor to reveal its line. */
  async openMatch(path: string, line: number): Promise<void> {
    await actions.openFile(path)
    // A rendered markdown preview cannot reveal a source line: show the editor.
    const tab = state.tabs.find((t) => t.path === path)
    if (tab?.mode === 'preview') actions.toggleMode(path)
    update({ pendingReveal: { path, line } })
  },

  /** The editor consumed a reveal request. */
  consumeReveal(): void {
    update({ pendingReveal: null })
  },

  closeDrawer(): void {
    if (state.drawerOpen) update({ drawerOpen: false })
  },

  toggleMode(path: string): void {
    const tab = tabOf(path)
    if (!tab) return
    patchTab(path, { mode: tab.mode === 'preview' ? 'edit' : 'preview' })
    scheduleSessionPersist()
  },

  /** Per-file zoom: Alt+plus, Alt+minus and Alt+0 (reset), snapped to the FILE_ZOOM grid. */
  zoomTab(path: string, delta: number): void {
    const tab = tabOf(path)
    if (!tab || delta === 0) return
    const zoom = stepFileZoom(tab.zoom, delta > 0 ? 1 : -1)
    patchTab(path, { zoom })
    setState((s) => {
      s.fileZooms[path] = zoom
    })
  },

  setTabZoom(path: string, zoom: number): void {
    if (!tabOf(path)) return
    const clamped = clampFileZoom(zoom)
    patchTab(path, { zoom: clamped })
    setState((s) => {
      s.fileZooms[path] = clamped
    })
  },

  /** App zoom: Ctrl+plus, Ctrl+minus and Ctrl+0, clamped to APP_ZOOM. */
  bumpAppZoom(delta: number): void {
    setState((s) => {
      s.settings.zoom = clampAppZoom(s.settings.zoom + delta)
    })
  },

  resetAppZoom(): void {
    setState((s) => {
      s.settings.zoom = 1
    })
  },

  /** Discards local edits and takes the on-disk version. */
  async reloadTab(path: string): Promise<void> {
    try {
      const doc = await api.read(path)
      patchTab(path, { doc, saved: doc, changedOnDisk: false })
      update({ status: `reloaded ${path} from disk` })
    } catch (err) {
      update({ status: `reload ${path} failed: ${(err as Error).message}` })
    }
  },

  /** Keeps local edits; the next save overwrites the disk version. */
  dismissChangedOnDisk(path: string): void {
    patchTab(path, { changedOnDisk: false })
  },

  async save(path: string): Promise<void> {
    const tab = tabOf(path)
    if (!tab) return
    try {
      await api.save(path, tab.doc)
      patchTab(path, { saved: tab.doc, changedOnDisk: false })
      update({ status: `saved ${path}` })
    } catch (err) {
      update({ status: `save ${path} failed: ${(err as Error).message}` })
    }
  },

  /** Reacts to server watch events: refresh listings, reload clean tabs. */
  async handleFsEvents(events: FsEvent[]): Promise<void> {
    const dirs = new Set<string>()
    for (const ev of events) {
      const dir = parentOf(ev.path)
      if (state.entries[dir]) dirs.add(dir)
      const tab = tabOf(ev.path)
      if (!tab) continue
      if (tab.doc !== tab.saved) {
        // Our own save or move echoes back as a watcher event: only warn
        // when the disk really differs from what the tab last saved.
        try {
          if ((await api.read(ev.path)) === tab.saved) continue
        } catch {
          // unreadable or gone: keep the warning
        }
        patchTab(ev.path, { changedOnDisk: true })
        continue
      }
      try {
        const doc = await api.read(ev.path)
        patchTab(ev.path, { doc, saved: doc })
      } catch {
        // deleted or unreadable: keep the tab as is
      }
    }
    for (const dir of dirs) await actions.reloadDir(dir)
    for (const dir of dirs) {
      try {
        const entries = await api.list(dir)
        setState((s) => {
          s.entries[dir] = entries
        })
      } catch {
        setState((s) => {
          delete s.entries[dir]
        })
      }
    }
    // Keep the quick-open index honest: removals drop out, creates and
    // renames (the new name is unknown here) re-walk on next open.
    if (state.quickIndexRoot === state.rootPath && state.quickIndex.length > 0) {
      const gone = events.filter((ev) => ev.op === 'remove' || ev.op === 'rename').map((ev) => ev.path)
      if (gone.length) {
        setState((s) => {
          s.quickIndex = s.quickIndex.filter((e) => !gone.some((p) => e.path === p || e.path.startsWith(`${p}/`)))
        })
      }
      if (events.some((ev) => ev.op === 'create' || ev.op === 'rename')) update({ quickIndexStale: true })
    }
  },

  /** Streams search results for query, canceling the previous stream. */
  search(query: string): void {
    searchAbort?.abort()
    searchAbort = undefined
    query = query.trim()
    update({ searchQuery: query, searchResults: [], searching: query !== '' })
    if (!query) return
    const ctrl = new AbortController()
    searchAbort = ctrl
    void api
      .search(
        query,
        (m) => {
          if (ctrl.signal.aborted) return
          setState((s) => {
            s.searchResults.push(m)
          })
        },
        ctrl.signal,
      )
      .catch(() => {
        // aborted or connection closed
      })
      .finally(() => {
        if (!ctrl.signal.aborted) update({ searching: false })
      })
  },

  watch(): () => void {
    return api.watch(
      (events) => {
        void actions.handleFsEvents(events)
      },
      (root) => actions.handleRootEvent(root),
    )
  },
}

export const isDirty = (tab: Tab) => tab.doc !== tab.saved

/** Bumped on every root switch so late async work from the old root stops. */
let rootGeneration = 0

/** True while a switch resets state: the persistence effect must not write. */
let applyingRoot = false

/** Moves root to the front of the recents list (deduped, capped). */
function recordRecent(root: string): void {
  if (!root) return
  const name = root.split('/').filter(Boolean).pop() ?? '/'
  const recents = [{ path: root, name, at: Date.now() }, ...state.recents.filter((r) => r.path !== root)].slice(
    0,
    MAX_RECENTS,
  )
  update({ recents })
  writeJSON(RECENTS_KEY, recents)
}

/**
 * Clears every per-root piece of state inside a store draft. Settings, recents
 * and per-file zooms are not per-root and stay.
 */
function clearRootState(s: State): void {
  s.entries = {}
  s.expanded = { '': true }
  s.tabs = []
  s.active = null
  s.searchResults = []
  s.status = ''
  s.selected = []
  s.selectionAnchor = null
  s.lastDelete = null
  s.cursor.line = 1
  s.cursor.col = 1
}

/** Drops the root itself: the home screen shows until a folder is opened. */
function resetRoot(): void {
  rootGeneration++
  setState((s) => {
    clearRootState(s)
    s.rootPath = ''
    s.homeOpen = false
  })
}

/**
 * Applies a root the server reported: saves the old session, resets every
 * per-root piece of state, then loads the new root's tree and session.
 */
async function applyRoot(root: string): Promise<void> {
  if (!root) return
  if (root === state.rootPath) {
    update({ homeOpen: false })
    return
  }
  const generation = ++rootGeneration
  actions.persistSession()
  quickAbort?.abort()
  searchAbort?.abort()
  searchAbort = undefined
  applyingRoot = true
  setState((s) => {
    clearRootState(s)
    s.rootPath = root
    s.homeOpen = false
    s.drawerOpen = false
    s.searchQuery = ''
    s.searching = false
    s.quickOpen = false
    s.spotlightOpen = false
    s.newFileOpen = false
    s.closedTabs = []
    s.quickIndex = []
    s.quickIndexRoot = ''
    s.quickIndexStale = false
    s.quickIndexing = false
    s.pendingReveal = null
  })
  recordRecent(root)
  try {
    await actions.loadInfo()
    if (generation !== rootGeneration || !state.rootPath) return
    await actions.loadDir('')
    if (generation !== rootGeneration) return
    await actions.restoreSession()
  } finally {
    if (generation === rootGeneration) {
      applyingRoot = false
      actions.persistSession()
    }
  }
}
