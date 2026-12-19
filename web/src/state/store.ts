// All client state: the lazily loaded tree, open tabs and the active file.

import { createEffect, createRoot, createStore } from 'solid-js'
import { Api, type Entry, type FsEvent, type Match, takeToken } from '../lib/api'
import { APP_ZOOM, DEFAULT_FILE_ZOOM, FILE_ZOOM, FONT_SIZE, SIDEBAR_WIDTH } from '../lib/constants'
import { DEFAULT_SHORTCUTS, type ShortcutAction, type Shortcuts } from '../lib/shortcuts'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const clampFileZoom = (zoom: number) =>
  clamp(Number(zoom.toFixed(2)), FILE_ZOOM.min, FILE_ZOOM.max)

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
  rootPath: string
  lspEnabled: boolean
  settingsOpen: boolean
  settings: Settings
  /** Caret position in the active tab, 1-based. */
  cursor: { line: number; col: number }
  /** Whether the sidebar is shown (Ctrl+B). */
  sidebarOpen: boolean
}

export type Settings = {
  theme: 'dark' | 'light' | 'system'
  /** Editor font size in px. */
  fontSize: number
  /** Whole-app zoom factor. */
  zoom: number
  /** Sidebar width in px. */
  sidebarWidth: number
  /** UI font: Inter Variable (like the old app) or the system stack. */
  fontFamily: 'inter' | 'system'
  /** Reading-pane font for the markdown preview. */
  readingFont: 'system' | 'serif' | 'monospace'
  /** Soft-wraps long lines in the editor. */
  wordWrap: boolean
  sidebarSide: 'left' | 'right'
  /** Rebindable keyboard shortcuts. */
  shortcuts: Shortcuts
}

const SETTINGS_KEY = 'bfv-settings'
/** v1 was the flat Settings object; v2 wraps it with the workspace bits. */
const SETTINGS_VERSION = 2

const defaultSettings: Settings = {
  theme: 'system',
  fontSize: 14,
  zoom: DEFAULT_FILE_ZOOM,
  sidebarWidth: 260,
  fontFamily: 'inter',
  readingFont: 'system',
  wordWrap: true,
  sidebarSide: 'left',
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

/** Fill missing fields from defaults and clamp values an old blob may hold. */
function mergeSettings(raw?: Partial<Settings>): Settings {
  const merged: Settings = {
    ...defaultSettings,
    ...raw,
    shortcuts: { ...DEFAULT_SHORTCUTS, ...raw?.shortcuts },
  }
  const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback)
  merged.fontSize = clamp(finite(merged.fontSize, defaultSettings.fontSize), FONT_SIZE.min, FONT_SIZE.max)
  merged.zoom = clampAppZoom(finite(merged.zoom, defaultSettings.zoom))
  merged.sidebarWidth = clamp(finite(merged.sidebarWidth, defaultSettings.sidebarWidth), SIDEBAR_WIDTH.min, SIDEBAR_WIDTH.max)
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
      return { ...fallback, settings: mergeSettings(parsed as Partial<Settings>) }
    }
    const blob = parsed as unknown as Partial<PersistedSettings>
    return {
      settings: mergeSettings(blob.settings),
      lspEnabled: blob.lspEnabled ?? true,
      sidebarOpen: blob.sidebarOpen ?? true,
      fileZooms: blob.fileZooms ?? {},
    }
  } catch {
    return fallback
  }
}

const restored = readSettings()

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
  rootPath: '',
  lspEnabled: restored.lspEnabled,
  settingsOpen: false,
  settings: restored.settings,
  cursor: { line: 1, col: 1 },
  sidebarOpen: restored.sidebarOpen,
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

export const store = state

const parentOf = (path: string) => path.split('/').slice(0, -1).join('')
const tabOf = (path: string) => state.tabs.find((t) => t.path === path)

const SESSION_KEY = 'bfv-session'

/** What survives a reload: no file contents, only what to reopen. */
type Session = {
  root: string
  tabs: { path: string; mode: Tab['mode'] }[]
  active: string | null
  expanded: string[]
}

function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

// Captured before any effect can persist an empty state over it.
const initialSession = readSession()

/** Markdown files open rendered by default. */
export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path)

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
  })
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

  /** Turns language-server integration on or off for tabs opened from now on. */
  setLspEnabled(enabled: boolean): void {
    update({ lspEnabled: enabled })
  },

  /** Opens or closes the settings panel. */
  toggleSettings(open?: boolean): void {
    update({ settingsOpen: open ?? !state.settingsOpen })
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

  /** Writes the reopenable parts of the state (tabs, modes, active, expanded). */
  persistSession(): void {
    try {
      const session: Session = {
        root: state.rootPath,
        tabs: state.tabs.map((t) => ({ path: t.path, mode: t.mode })),
        active: state.active,
        expanded: Object.keys(state.expanded).filter((p) => state.expanded[p]),
      }
      localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    } catch {
      // storage full or unavailable: losing the session is fine
    }
  },

  /** Reopens the previous session's tabs when it was for the same root. */
  async restoreSession(): Promise<void> {
    const session = initialSession
    if (!session || session.root !== state.rootPath) return
    for (const dir of session.expanded) {
      if (state.expanded[dir]) continue
      setState((s) => {
        s.expanded[dir] = true
      })
      await actions.loadDir(dir)
    }
    // Store updates apply in batches, so don't trust state.tabs right after a
    // push: track what is (or will be) open locally.
    const known = new Set(state.tabs.map((t) => t.path))
    for (const { path, mode } of session.tabs) {
      if (known.has(path)) continue
      try {
        const doc = await api.read(path)
        known.add(path)
        setState((s) => {
          s.tabs.push({ path, doc, saved: doc, mode, changedOnDisk: false, zoom: s.fileZooms[path] ?? DEFAULT_FILE_ZOOM })
        })
      } catch {
        // deleted since the last session
      }
    }
    if (session.active && known.has(session.active)) update({ active: session.active })
  },

  async loadDir(path: string): Promise<void> {
    if (state.entries[path]) return
    try {
      const entries = await api.list(path)
      setState((s) => {
        s.entries[path] = entries
      })
    } catch (err) {
      update({ status: `list ${path || '/'} failed: ${(err as Error).message}` })
    }
  },

  /** Re-lists every directory loaded so far (the sidebar's reload button). */
  async reloadProject(): Promise<void> {
    const dirs = Object.keys(state.entries)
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
    update({ status: dirs.length > 1 ? `reloaded ${dirs.length} folders` : 'reloaded project' })
  },

  async toggleDir(path: string): Promise<void> {
    const open = !state.expanded[path]
    setState((s) => {
      s.expanded[path] = open
    })
    if (open) await actions.loadDir(path)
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
      update({ status: `moved ${from} → ${to}` })
      return true
    } catch (err) {
      update({ status: `move ${from} failed: ${(err as Error).message}` })
      return false
    }
  },

  async openFile(path: string): Promise<void> {
    if (tabOf(path)) {
      update({ active: path })
      return
    }
    try {
      const doc = await api.read(path)
      setState((s) => {
        s.tabs.push({ path, doc, saved: doc, mode: isMarkdown(path) ? 'preview' : 'edit', changedOnDisk: false, zoom: s.fileZooms[path] ?? DEFAULT_FILE_ZOOM })
        s.active = path
      })
    } catch (err) {
      update({ status: `open ${path} failed: ${(err as Error).message}` })
    }
  },

  closeTab(path: string): void {
    setState((s) => {
      const index = s.tabs.findIndex((t) => t.path === path)
      if (index < 0) return
      s.tabs.splice(index, 1)
      if (s.active === path) {
        const next = s.tabs[index] ?? s.tabs[index - 1]
        s.active = next?.path ?? null
      }
    })
  },

  activate(path: string): void {
    update({ active: path })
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
  },

  setDoc(path: string, doc: string): void {
    patchTab(path, { doc })
  },

  setCursor(line: number, col: number): void {
    setState((s) => {
      s.cursor.line = line
      s.cursor.col = col
    })
  },

  toggleSidebar(): void {
    update({ sidebarOpen: !state.sidebarOpen })
  },

  toggleMode(path: string): void {
    const tab = tabOf(path)
    if (tab) patchTab(path, { mode: tab.mode === 'preview' ? 'edit' : 'preview' })
  },

  /** Per-file zoom: Alt+plus, Alt+minus and Alt+0 (reset), clamped to FILE_ZOOM. */
  zoomTab(path: string, delta: number): void {
    const tab = tabOf(path)
    if (!tab) return
    const zoom = clampFileZoom(tab.zoom + delta)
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
  },

  /** Streams search results for query, canceling the previous stream. */
  search(query: string): void {
    searchAbort?.abort()
    searchAbort = undefined
    query = query.trim()
    if (!query) {
      update({ searchResults: [] })
      return
    }
    const ctrl = new AbortController()
    searchAbort = ctrl
    update({ searchResults: [] })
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
  },

  watch(): () => void {
    return api.watch((events) => {
      void actions.handleFsEvents(events)
    })
  },
}

export const isDirty = (tab: Tab) => tab.doc !== tab.saved
