// All client state: the lazily loaded tree, open tabs and the active file.

import { createStore } from 'solid-js'
import { Api, type Entry, type FsEvent, type Match, takeToken } from '../lib/api'
import { DEFAULT_FILE_ZOOM, FILE_ZOOM } from '../lib/constants'

const clampFileZoom = (zoom: number) =>
  Math.min(FILE_ZOOM.max, Math.max(FILE_ZOOM.min, Number(zoom.toFixed(2))))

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
  /** Soft-wraps long lines in the editor. */
  wordWrap: boolean
  sidebarSide: 'left' | 'right'
}

const SETTINGS_KEY = 'bfv-settings'
const defaultSettings: Settings = {
  theme: 'system',
  fontSize: 14,
  zoom: DEFAULT_FILE_ZOOM,
  sidebarWidth: 260,
  fontFamily: 'inter',
  wordWrap: false,
  sidebarSide: 'left',
}

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    return raw ? { ...defaultSettings, ...(JSON.parse(raw) as Partial<Settings>) } : defaultSettings
  } catch {
    return defaultSettings
  }
}

const api = new Api(takeToken())

export { api }

const [state, setState] = createStore<State>({
  entries: {},
  expanded: { '': true },
  tabs: [],
  active: null,
  status: '',
  searchResults: [],
  rootPath: '',
  lspEnabled: true,
  settingsOpen: false,
  settings: readSettings(),
  cursor: { line: 1, col: 1 },
  sidebarOpen: true,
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

  persistSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings))
    } catch {
      // storage unavailable: settings just won't persist
    }
  },

  resetSettings(): void {
    setState((s) => {
      Object.assign(s.settings, defaultSettings)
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
          s.tabs.push({ path, doc, saved: doc, mode, changedOnDisk: false, zoom: DEFAULT_FILE_ZOOM })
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
        s.tabs.push({ path, doc, saved: doc, mode: isMarkdown(path) ? 'preview' : 'edit', changedOnDisk: false, zoom: DEFAULT_FILE_ZOOM })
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

  /** Per-file zoom: Alt+plus, Alt+minus and Alt+0 (reset). */
  zoomTab(path: string, delta: number): void {
    const tab = tabOf(path)
    if (!tab) return
    const zoom = clampFileZoom(tab.zoom + delta)
    patchTab(path, { zoom })
  },

  setTabZoom(path: string, zoom: number): void {
    if (tabOf(path)) patchTab(path, { zoom: clampFileZoom(zoom) })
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
