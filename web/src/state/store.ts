// All client state: the lazily loaded tree, open tabs and the active file.

import { createStore } from 'solid-js'
import { Api, type Entry, type FsEvent, takeToken } from '../lib/api'

export type Tab = {
  path: string
  doc: string
  saved: string
  /** Set when the file changed on disk while the tab is dirty. */
  changedOnDisk: boolean
}

type State = {
  entries: Record<string, Entry[]>
  expanded: Record<string, boolean>
  tabs: Tab[]
  active: string | null
  status: string
}

const api = new Api(takeToken())

const [state, setState] = createStore<State>({
  entries: {},
  expanded: { '': true },
  tabs: [],
  active: null,
  status: '',
})

export const store = state

const update = (patch: Partial<State>) => setState((s) => ({ ...s, ...patch }))
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
const tabOf = (path: string) => state.tabs.find((t) => t.path === path)
const patchTab = (path: string, patch: Partial<Tab>) =>
  setState((s) => ({ ...s, tabs: s.tabs.map((t) => (t.path === path ? { ...t, ...patch } : t)) }))

export const actions = {
  async loadDir(path: string): Promise<void> {
    if (state.entries[path]) return
    try {
      const entries = await api.list(path)
      setState((s) => ({ ...s, entries: { ...s.entries, [path]: entries } }))
    } catch (err) {
      update({ status: `list ${path || '/'} failed: ${(err as Error).message}` })
    }
  },

  async toggleDir(path: string): Promise<void> {
    const open = !state.expanded[path]
    setState((s) => ({ ...s, expanded: { ...s.expanded, [path]: open } }))
    if (open) await actions.loadDir(path)
  },

  async openFile(path: string): Promise<void> {
    if (tabOf(path)) {
      update({ active: path })
      return
    }
    try {
      const doc = await api.read(path)
      setState((s) => ({
        ...s,
        tabs: [...s.tabs, { path, doc, saved: doc, changedOnDisk: false }],
        active: path,
      }))
    } catch (err) {
      update({ status: `open ${path} failed: ${(err as Error).message}` })
    }
  },

  closeTab(path: string): void {
    const index = state.tabs.findIndex((t) => t.path === path)
    if (index < 0) return
    setState((s) => {
      const tabs = s.tabs.filter((t) => t.path !== path)
      if (s.active !== path) return { ...s, tabs }
      const next = tabs[index] ?? tabs[index - 1]
      return { ...s, tabs, active: next?.path ?? null }
    })
  },

  activate(path: string): void {
    update({ active: path })
  },

  setDoc(path: string, doc: string): void {
    patchTab(path, { doc })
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
        setState((s) => ({ ...s, entries: { ...s.entries, [dir]: entries } }))
      } catch {
        setState((s) => {
          const entries = { ...s.entries }
          delete entries[dir]
          return { ...s, entries }
        })
      }
    }
  },

  watch(): () => void {
    return api.watch((events) => {
      void actions.handleFsEvents(events)
    })
  },
}

export const isDirty = (tab: Tab) => tab.doc !== tab.saved
