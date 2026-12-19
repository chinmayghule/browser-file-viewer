import { beforeEach, describe, expect, it, vi } from 'vitest'
import { actions, api, isDirty, isMarkdown, store, type Tab } from './store'
import { DEFAULT_SHORTCUTS } from '../lib/shortcuts'

// Tabs are only created through openFile, so the network client is stubbed.
// The store is a module singleton: every test starts from no tabs.
beforeEach(() => {
  vi.restoreAllMocks()
  for (const tab of [...store.tabs]) actions.closeTab(tab.path)
  actions.resetSettings()
  actions.setLspEnabled(true)
  if (!store.sidebarOpen) actions.toggleSidebar()
  for (const path of Object.keys(store.fileZooms)) delete store.fileZooms[path]
  localStorage.clear()
  sessionStorage.clear()
  vi.spyOn(api, 'read').mockImplementation(async (path: string) => `contents of ${path}`)
  vi.spyOn(api, 'list').mockResolvedValue([])
  vi.spyOn(api, 'info').mockResolvedValue({ root: '/repo', name: 'repo' })
  vi.spyOn(api, 'move').mockResolvedValue(undefined)
})

async function open(...paths: string[]): Promise<void> {
  for (const path of paths) await actions.openFile(path)
}

const paths = () => store.tabs.map((tab) => tab.path)

const tab = (doc: string, saved = doc): Tab => ({
  path: 'a.txt',
  doc,
  saved,
  mode: 'edit',
  changedOnDisk: false,
  zoom: 1,
})

describe('helpers', () => {
  it('detects markdown paths', () => {
    expect(isMarkdown('docs/readme.md')).toBe(true)
    expect(isMarkdown('NOTES.MARKDOWN')).toBe(true)
    expect(isMarkdown('main.go')).toBe(false)
    expect(isMarkdown('md')).toBe(false)
  })

  it('is dirty only when the doc differs from the saved copy', () => {
    expect(isDirty(tab('same'))).toBe(false)
    expect(isDirty(tab('edited', 'saved'))).toBe(true)
  })
})

describe('moveTab', () => {
  it('moves a tab before its target', async () => {
    await open('a.txt', 'b.txt', 'c.txt')
    actions.moveTab('c.txt', 'a.txt')
    expect(paths()).toEqual(['c.txt', 'a.txt', 'b.txt'])
  })

  it('ignores an unknown source', async () => {
    await open('a.txt', 'b.txt')
    actions.moveTab('nope.txt', 'a.txt')
    expect(paths()).toEqual(['a.txt', 'b.txt'])
  })

  it('appends when the target is missing', async () => {
    await open('a.txt', 'b.txt', 'c.txt')
    actions.moveTab('a.txt', 'gone.txt')
    expect(paths()).toEqual(['b.txt', 'c.txt', 'a.txt'])
  })
})

describe('selection', () => {
  const listing: Record<string, { name: string; path: string; dir: boolean; mtime: number }[]> = {
    '': [
      { name: 'src', path: 'src', dir: true, mtime: 1 },
      { name: 'b.ts', path: 'b.ts', dir: false, mtime: 1 },
      { name: 'c.ts', path: 'c.ts', dir: false, mtime: 1 },
    ],
    src: [{ name: 'a.ts', path: 'src/a.ts', dir: false, mtime: 1 }],
  }

  /** A fresh store with the root and one expanded folder loaded. */
  async function loadedStore() {
    const mod = await freshStore()
    vi.mocked(mod.api.list).mockImplementation(async (path: string) => listing[path] ?? [])
    await mod.actions.loadDir('')
    await mod.actions.toggleDir('src')
    return mod
  }

  it('replaces on a plain select, toggles with Ctrl and clears', async () => {
    const { actions, store } = await loadedStore()

    actions.selectEntry('b.ts')
    expect(store.selected).toEqual(['b.ts'])

    actions.selectEntry('c.ts', 'toggle')
    expect(store.selected).toEqual(['b.ts', 'c.ts'])
    expect(store.selectionAnchor).toBe('c.ts')

    actions.selectEntry('b.ts', 'toggle')
    expect(store.selected).toEqual(['c.ts'])

    actions.clearSelection()
    expect(store.selected).toEqual([])
    expect(store.selectionAnchor).toBeNull()
  })

  it('ranges over the visible flattened order, forwards and backwards', async () => {
    const { actions, store } = await loadedStore()

    actions.selectEntry('src/a.ts')
    actions.selectEntry('c.ts', 'range')
    expect(store.selected).toEqual(['src/a.ts', 'b.ts', 'c.ts'])

    // The anchor stays put, so a range can extend back past it.
    actions.selectEntry('src', 'range')
    expect(store.selected).toEqual(['src', 'src/a.ts'])
  })

  it('selects all visible rows only', async () => {
    const { actions, store } = await loadedStore()
    await actions.toggleDir('src') // collapsed: its child is not visible

    actions.selectAll()
    expect(store.selected).toEqual(['src', 'b.ts', 'c.ts'])
  })

  it('resets when the project root switches', async () => {
    const { actions, store } = await loadedStore()
    actions.selectEntry('b.ts')

    await actions.switchRoot('/work/other')

    expect(store.selected).toEqual([])
    expect(store.selectionAnchor).toBeNull()
  })
})

describe('closeTab', () => {
  it('activates the neighbor when the active tab closes', async () => {
    await open('a.txt', 'b.txt', 'c.txt')
    actions.activate('b.txt')
    actions.closeTab('b.txt')
    expect(paths()).toEqual(['a.txt', 'c.txt'])
    expect(store.active).toBe('c.txt')
  })

  it('leaves active null after closing the last tab', async () => {
    await open('only.txt')
    actions.closeTab('only.txt')
    expect(store.tabs).toHaveLength(0)
    expect(store.active).toBeNull()
  })

  it('keeps active when another tab closes', async () => {
    await open('a.txt', 'b.txt')
    actions.activate('b.txt')
    actions.closeTab('a.txt')
    expect(store.active).toBe('b.txt')
  })
})

describe('zoomTab', () => {
  it('steps by 0.1 and clamps to 0.5..3', async () => {
    await open('a.txt')
    actions.zoomTab('a.txt', 0.1)
    expect(store.tabs[0].zoom).toBe(1.1)
    actions.zoomTab('a.txt', 100)
    expect(store.tabs[0].zoom).toBe(3)
    actions.zoomTab('a.txt', -100)
    expect(store.tabs[0].zoom).toBe(0.5)
  })

  it('ignores a path that is not open', async () => {
    await open('a.txt')
    actions.zoomTab('missing.txt', 1)
    expect(store.tabs[0].zoom).toBe(1)
  })

  it('remembers a file zoom after the tab closes', async () => {
    await open('a.txt')
    actions.zoomTab('a.txt', 0.2)
    actions.closeTab('a.txt')
    await open('a.txt')
    expect(store.tabs[0].zoom).toBe(1.2)
  })
})

describe('app zoom', () => {
  it('bumps by the step, clamps to APP_ZOOM and resets to 100%', () => {
    actions.bumpAppZoom(0.05)
    expect(store.settings.zoom).toBe(1.05)
    actions.bumpAppZoom(10)
    expect(store.settings.zoom).toBe(2)
    actions.bumpAppZoom(-10)
    expect(store.settings.zoom).toBe(0.5)
    actions.resetAppZoom()
    expect(store.settings.zoom).toBe(1)
  })
})

describe('toggleMode', () => {
  it('flips a tab between edit and preview', async () => {
    await open('notes.md')
    expect(store.tabs[0].mode).toBe('preview')
    actions.toggleMode('notes.md')
    expect(store.tabs[0].mode).toBe('edit')
    actions.toggleMode('notes.md')
    expect(store.tabs[0].mode).toBe('preview')
  })
})

describe('handleFsEvents', () => {
  it('does not flag a dirty tab when the disk still matches its saved copy', async () => {
    vi.mocked(api.read).mockResolvedValue('base')
    await open('echo.txt')
    actions.setDoc('echo.txt', 'edited')

    await actions.handleFsEvents([{ path: 'echo.txt', op: 'write' }])

    expect(store.tabs[0].changedOnDisk).toBe(false)
  })

  it('flags a dirty tab when the disk changed under it', async () => {
    vi.mocked(api.read).mockResolvedValue('base')
    await open('changed.txt')
    actions.setDoc('changed.txt', 'edited')
    vi.mocked(api.read).mockResolvedValue('someone else')

    await actions.handleFsEvents([{ path: 'changed.txt', op: 'write' }])

    expect(store.tabs[0].changedOnDisk).toBe(true)
  })
})

describe('persistSession', () => {
  it('writes root, tabs, active and expanded under the root key', async () => {
    await actions.loadInfo()
    await open('notes.md', 'main.go')
    await actions.toggleDir('src')
    actions.persistSession()

    expect(JSON.parse(localStorage.getItem('bfv-sessions') ?? 'null')).toEqual({
      '/repo': {
        root: '/repo',
        tabs: [
          { path: 'notes.md', mode: 'preview' },
          { path: 'main.go', mode: 'edit' },
        ],
        active: 'main.go',
        expanded: ['', 'src'],
      },
    })
  })
})

describe('persistSettings', () => {
  it('writes a versioned blob with lsp, sidebar, file zooms and shortcuts', async () => {
    await open('a.txt')
    actions.zoomTab('a.txt', 0.1)
    actions.toggleSidebar()
    actions.setLspEnabled(false)
    actions.setShortcut('search', 'Ctrl+f')
    // Node tests load solid's server build, so the persistence effect that
    // runs in the browser does not; snapshot explicitly instead.
    actions.persistSettings()

    const blob = JSON.parse(localStorage.getItem('bfv-settings') ?? 'null')
    expect(blob.version).toBe(2)
    expect(blob.settings.shortcuts.search).toBe('Ctrl+f')
    expect(blob.settings.shortcuts.sidebar).toBe(DEFAULT_SHORTCUTS.sidebar)
    expect(blob.lspEnabled).toBe(false)
    expect(blob.sidebarOpen).toBe(false)
    expect(blob.fileZooms).toEqual({ 'a.txt': 1.1 })
  })

  it('persists word wrap, reading font and theme changes through the settings effect', () => {
    actions.setSetting('wordWrap', false)
    actions.setSetting('readingFont', 'serif')
    actions.setSetting('theme', 'light')
    actions.persistSettings()

    const blob = JSON.parse(localStorage.getItem('bfv-settings') ?? 'null')
    expect(blob.settings.wordWrap).toBe(false)
    expect(blob.settings.readingFont).toBe('serif')
    expect(blob.settings.theme).toBe('light')
  })

  it('resets shortcuts along with the other settings', () => {
    actions.setShortcut('sidebar', 'Ctrl+Shift+b')
    actions.resetSettings()
    expect(store.settings.shortcuts.sidebar).toBe(DEFAULT_SHORTCUTS.sidebar)
    expect(store.settings.wordWrap).toBe(true)
    expect(store.settings.readingFont).toBe('system')
  })
})

describe('settings boot', () => {
  it('migrates the flat v1 blob and fills the new fields with defaults', async () => {
    localStorage.setItem('bfv-settings', JSON.stringify({ theme: 'dark', fontSize: 20, wordWrap: false }))
    vi.resetModules()
    const fresh = await import('./store')

    expect(fresh.store.settings.theme).toBe('dark')
    expect(fresh.store.settings.fontSize).toBe(20)
    expect(fresh.store.settings.wordWrap).toBe(false)
    expect(fresh.store.settings.readingFont).toBe('system')
    expect(fresh.store.settings.shortcuts).toEqual(DEFAULT_SHORTCUTS)
    expect(fresh.store.lspEnabled).toBe(true)
    expect(fresh.store.sidebarOpen).toBe(true)
    expect(fresh.store.fileZooms).toEqual({})
  })

  it('restores the v2 blob, merging partial shortcuts over the defaults', async () => {
    localStorage.setItem(
      'bfv-settings',
      JSON.stringify({
        version: 2,
        settings: { theme: 'light', shortcuts: { search: 'Ctrl+f' } },
        lspEnabled: false,
        sidebarOpen: false,
        fileZooms: { 'a.txt': 1.5 },
      }),
    )
    vi.resetModules()
    const fresh = await import('./store')

    expect(fresh.store.settings.theme).toBe('light')
    expect(fresh.store.settings.shortcuts.search).toBe('Ctrl+f')
    expect(fresh.store.settings.shortcuts.sidebar).toBe(DEFAULT_SHORTCUTS.sidebar)
    expect(fresh.store.settings.fontSize).toBe(14)
    expect(fresh.store.lspEnabled).toBe(false)
    expect(fresh.store.sidebarOpen).toBe(false)
    expect(fresh.store.fileZooms['a.txt']).toBe(1.5)
  })

  it('clamps out-of-range values from an old blob', async () => {
    localStorage.setItem('bfv-settings', JSON.stringify({ fontSize: 99, zoom: 0.1, sidebarWidth: 9999 }))
    vi.resetModules()
    const fresh = await import('./store')

    expect(fresh.store.settings.fontSize).toBe(32)
    expect(fresh.store.settings.zoom).toBe(0.5)
    expect(fresh.store.settings.sidebarWidth).toBe(480)
  })

  it('falls back to defaults on unparseable storage', async () => {
    localStorage.setItem('bfv-settings', '{not json')
    vi.resetModules()
    const fresh = await import('./store')

    expect(fresh.store.settings.wordWrap).toBe(true)
    expect(fresh.store.settings.shortcuts).toEqual(DEFAULT_SHORTCUTS)

  })
})

describe('renameEntry', () => {
  it('moves the entry, its tab, the active path and the zoom', async () => {
    await open('dir/a.ts', 'dir/b.ts')
    actions.activate('dir/a.ts')
    actions.zoomTab('dir/a.ts', 0.5)
    await actions.loadDir('dir')

    await actions.renameEntry('dir/a.ts', 'renamed.ts')

    expect(api.move).toHaveBeenCalledWith('dir/a.ts', 'dir/renamed.ts')
    expect(paths()).toEqual(['dir/renamed.ts', 'dir/b.ts'])
    expect(store.active).toBe('dir/renamed.ts')
    expect(store.tabs[0].zoom).toBe(1.5)
    expect(store.tabs[0].doc).toBe('contents of dir/a.ts')
  })

  it('is a no-op for an unchanged name', async () => {
    await open('same.ts')
    await actions.renameEntry('same.ts', 'same.ts')
    expect(api.move).not.toHaveBeenCalled()
  })

  it('keeps the state and reports when the server refuses', async () => {
    await open('busy.ts')
    vi.mocked(api.move).mockRejectedValueOnce(new Error('target already exists'))

    await actions.renameEntry('busy.ts', 'taken.ts')

    expect(paths()).toEqual(['busy.ts'])
    expect(store.status).toContain('failed')
  })
})

/** Imports a fresh store instance with the network stubbed, isolated from other tests. */
async function freshStore() {
  vi.resetModules()
  const mod = await import('./store')
  vi.spyOn(mod.api, 'read').mockImplementation(async (path: string) => `contents of ${path}`)
  vi.spyOn(mod.api, 'list').mockResolvedValue([])
  vi.spyOn(mod.api, 'info').mockImplementation(async () => {
    const root = mod.store.rootPath
    return { root, name: root.split('/').filter(Boolean).pop() ?? '' }
  })
  vi.spyOn(mod.api, 'switchRoot').mockImplementation(async (path: string) => ({ root: path }))
  return mod
}

describe('per-root sessions', () => {
  it('keeps one session per root and restores it when switching back', async () => {
    const { actions, store } = await freshStore()

    await actions.switchRoot('/work/alpha')
    expect(store.rootPath).toBe('/work/alpha')
    await actions.openFile('a.ts')
    actions.persistSession()

    await actions.switchRoot('/work/beta')
    expect(store.tabs).toHaveLength(0)
    await actions.openFile('b.ts')
    actions.persistSession()

    await actions.switchRoot('/work/alpha')
    expect(store.tabs.map((t) => t.path)).toEqual(['a.ts'])
    expect(store.active).toBe('a.ts')

    await actions.switchRoot('/work/beta')
    expect(store.tabs.map((t) => t.path)).toEqual(['b.ts'])
  })

  it('folds the legacy single session blob into the per-root map', async () => {
    localStorage.setItem(
      'bfv-session',
      JSON.stringify({ root: '/old/root', tabs: [{ path: 'x.ts', mode: 'edit' }], active: 'x.ts', expanded: [''] }),
    )
    const mod = await freshStore()
    vi.mocked(mod.api.info).mockResolvedValue({ root: '/old/root', name: 'root' })

    await mod.actions.boot()

    expect(mod.store.rootPath).toBe('/old/root')
    expect(mod.store.tabs.map((t) => t.path)).toEqual(['x.ts'])
  })

  it('caps stored sessions at ten roots, dropping the oldest', async () => {
    const { actions } = await freshStore()
    for (let i = 1; i <= 12; i++) await actions.switchRoot(`/work/s${i}`)

    const keys = Object.keys(JSON.parse(localStorage.getItem('bfv-sessions') ?? '{}'))
    expect(keys).toHaveLength(10)
    expect(keys).toContain('/work/s12')
    expect(keys).not.toContain('/work/s1')
    expect(keys).not.toContain('/work/s2')
  })
})

describe('closeProject', () => {
  it('saves the session and clears every per-root piece', async () => {
    const { actions, api, store } = await freshStore()
    vi.spyOn(api, 'closeRoot').mockResolvedValue(undefined)
    await actions.switchRoot('/work/alpha')
    await actions.loadDir('')
    await actions.openFile('a.ts')
    actions.selectEntry('a.ts')
    await actions.toggleDir('src')

    await actions.closeProject()

    expect(api.closeRoot).toHaveBeenCalled()
    expect(store.rootPath).toBe('')
    expect(store.entries).toEqual({})
    expect(Object.keys(store.expanded)).toEqual([''])
    expect(store.tabs).toEqual([])
    expect(store.active).toBeNull()
    expect(store.selected).toEqual([])
    expect(store.searchResults).toEqual([])
    // The closed project's tabs are remembered for the next open.
    const sessions = JSON.parse(localStorage.getItem('bfv-sessions') ?? '{}')
    expect(sessions['/work/alpha'].tabs).toEqual([{ path: 'a.ts', mode: 'edit' }])
    expect(sessions['/work/alpha'].expanded).toEqual(['', 'src'])
  })

  it('stays put when the server refuses to close', async () => {
    const { actions, api, store } = await freshStore()
    vi.spyOn(api, 'closeRoot').mockRejectedValue(new Error('boom'))
    await actions.switchRoot('/work/alpha')

    await actions.closeProject()

    expect(store.rootPath).toBe('/work/alpha')
    expect(store.status).toContain('boom')
  })

  it('resets when the server reports the root closed over the socket', async () => {
    const { actions, store } = await freshStore()
    await actions.switchRoot('/work/alpha')
    await actions.openFile('a.ts')

    actions.handleRootEvent('')

    expect(store.rootPath).toBe('')
    expect(store.tabs).toEqual([])
    expect(store.active).toBeNull()
  })
})

describe('recents', () => {
  it('records opened folders most-recent-first, deduped and capped', async () => {
    const { actions, store } = await freshStore()
    for (let i = 1; i <= 12; i++) await actions.switchRoot(`/work/r${i}`)

    expect(store.recents).toHaveLength(10)
    expect(store.recents[0].path).toBe('/work/r12')
    expect(store.recents.some((r) => r.path === '/work/r1')).toBe(false)

    await actions.switchRoot('/work/r5')

    expect(store.recents[0]).toMatchObject({ path: '/work/r5', name: 'r5' })
    expect(store.recents.filter((r) => r.path === '/work/r5')).toHaveLength(1)
    expect(store.recents).toHaveLength(10)
    expect(JSON.parse(localStorage.getItem('bfv-recents') ?? '[]')[0].path).toBe('/work/r5')
  })

  it('forgets one folder and persists the rest', async () => {
    const { actions, store } = await freshStore()
    await actions.switchRoot('/work/keep')
    await actions.switchRoot('/work/drop')

    actions.forgetRecent('/work/drop')

    expect(store.recents.map((r) => r.path)).toEqual(['/work/keep'])
    expect(JSON.parse(localStorage.getItem('bfv-recents') ?? '[]')).toEqual([
      { path: '/work/keep', name: 'keep', at: expect.any(Number) },
    ])
  })
})

describe('delete and undo', () => {
  const listing: Record<string, { name: string; path: string; dir: boolean; mtime: number }[]> = {
    '': [
      { name: 'src', path: 'src', dir: true, mtime: 1 },
      { name: 'b.ts', path: 'b.ts', dir: false, mtime: 1 },
    ],
    src: [{ name: 'a.ts', path: 'src/a.ts', dir: false, mtime: 1 }],
  }

  /** A fresh store with the root and src loaded and two files open. */
  async function loaded() {
    const mod = await freshStore()
    vi.mocked(mod.api.list).mockImplementation(async (path: string) => listing[path] ?? [])
    await mod.actions.loadDir('')
    await mod.actions.loadDir('src')
    await mod.actions.openFile('src/a.ts')
    await mod.actions.openFile('b.ts')
    return mod
  }

  it('collapses nested paths, closes what was deleted and keeps an undo batch', async () => {
    const { actions, api, store } = await loaded()
    vi.spyOn(api, 'delete').mockResolvedValue({
      deleted: [
        { path: 'b.ts', trash: 'batch/b.ts' },
        { path: 'src', trash: 'batch/src' },
      ],
      failed: [],
    })
    actions.selectEntry('src')
    actions.selectEntry('b.ts', 'toggle')

    const ok = await actions.deleteEntries(['src', 'src/a.ts', 'b.ts'])

    expect(ok).toBe(true)
    // src/a.ts is inside src: only the top-level paths are sent.
    expect(api.delete).toHaveBeenCalledWith(['b.ts', 'src'], false)
    expect(store.entries['src']).toBeUndefined()
    expect(store.entries['']).toEqual([])
    expect(store.tabs).toHaveLength(0)
    expect(store.active).toBeNull()
    expect(store.selected).toEqual([])
    expect(store.lastDelete?.items.map((i) => i.trash)).toEqual(['batch/b.ts', 'batch/src'])
  })

  it('undo restores from the trash and reloads the folder', async () => {
    const { actions, api, store } = await loaded()
    vi.spyOn(api, 'delete').mockResolvedValue({ deleted: [{ path: 'b.ts', trash: 'batch/b.ts' }], failed: [] })
    await actions.deleteEntries(['b.ts'])
    vi.mocked(api.list).mockClear()
    vi.spyOn(api, 'restore').mockResolvedValue({ restored: [{ path: 'b.ts', trash: 'batch/b.ts' }], failed: [] })

    await actions.undoDelete()

    expect(api.restore).toHaveBeenCalledWith(['batch/b.ts'])
    expect(api.list).toHaveBeenCalledWith('')
    expect(store.lastDelete).toBeNull()
    expect(store.status).toContain('restored 1')
  })

  it('permanent delete leaves nothing to undo', async () => {
    const { actions, api, store } = await loaded()
    vi.spyOn(api, 'delete').mockResolvedValue({ deleted: [{ path: 'b.ts' }], failed: [] })

    await actions.deleteEntries(['b.ts'], true)

    expect(api.delete).toHaveBeenCalledWith(['b.ts'], true)
    expect(store.lastDelete).toBeNull()
    expect(store.tabs.map((t) => t.path)).toEqual(['src/a.ts'])
  })

  it('reports partial failures and still applies what was deleted', async () => {
    const { actions, api, store } = await loaded()
    vi.spyOn(api, 'delete').mockResolvedValue({
      deleted: [{ path: 'b.ts', trash: 'batch/b.ts' }],
      failed: [{ path: 'src', error: 'permission denied' }],
    })

    const ok = await actions.deleteEntries(['b.ts', 'src'])

    expect(ok).toBe(false)
    expect(store.status).toContain('permission denied')
    expect(store.lastDelete?.items).toHaveLength(1)
    expect(store.tabs.map((t) => t.path)).toEqual(['src/a.ts'])
  })
})

describe('moveEntry', () => {
  it('moves an entry from a folder back to the root', async () => {
    vi.mocked(api.list).mockImplementation(async (path: string) =>
      path === ''
        ? [{ name: 'shared', path: 'shared', dir: true, mtime: 1 }]
        : path === 'shared'
          ? [{ name: '.dockerignore', path: 'shared/.dockerignore', dir: false, mtime: 1 }]
          : [],
    )
    await actions.loadDir('')
    await actions.loadDir('shared')
    await open('shared/.dockerignore')

    await actions.moveEntry('shared/.dockerignore', '.dockerignore')

    expect(api.move).toHaveBeenCalledWith('shared/.dockerignore', '.dockerignore')
    expect(store.entries['shared']).toEqual([])
    expect(store.entries[''].map((e) => e.path)).toEqual(['shared', '.dockerignore'])
    expect(paths()).toEqual(['.dockerignore'])
    expect(store.active).toBe('.dockerignore')
  })

  it('moves a directory with its listing, expanded state and tabs', async () => {
    vi.mocked(api.list).mockImplementation(async (path: string) =>
      path === 'proj'
        ? [{ name: 'src', path: 'proj/src', dir: true, mtime: 1 }]
        : path === 'proj/src'
          ? [{ name: 'x.ts', path: 'proj/src/x.ts', dir: false, mtime: 1 }]
          : [],
    )
    await actions.loadDir('proj')
    await actions.toggleDir('proj/src')
    await open('proj/src/x.ts')

    await actions.moveEntry('proj/src', 'proj/lib')

    expect(api.move).toHaveBeenCalledWith('proj/src', 'proj/lib')
    expect(store.entries['proj'].map((e) => e.path)).toEqual(['proj/lib'])
    expect(store.entries['proj/lib'].map((e) => e.path)).toEqual(['proj/lib/x.ts'])
    expect(store.expanded['proj/lib']).toBe(true)
    expect(store.expanded['proj/src']).toBeUndefined()
    expect(paths()).toEqual(['proj/lib/x.ts'])
  })
})
