import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { actions, api, hasCodeView, isDirty, isMarkdown, previewKind, store, type Tab } from './store'
import { FILE_ZOOM } from '../lib/constants'
import { DEFAULT_SHORTCUTS } from '../lib/shortcuts'

// Tabs are only created through openFile, so the network client is stubbed.
// The store is a module singleton: every test starts from no tabs.
beforeEach(() => {
  // Session writes are debounced with setTimeout; fake only that so tests can
  // run the queued write deterministically and no timer leaks across tests.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.restoreAllMocks()
  for (const tab of [...store.tabs]) actions.closeTab(tab.path)
  vi.clearAllTimers()
  actions.resetSettings()
  actions.setLspEnabled(true)
  if (!store.sidebarOpen) actions.toggleSidebar()
  for (const path of Object.keys(store.fileZooms)) delete store.fileZooms[path]
  for (const path of Object.keys(store.expanded)) if (path) delete store.expanded[path]
  localStorage.clear()
  sessionStorage.clear()
  vi.spyOn(api, 'read').mockImplementation(async (path: string) => `contents of ${path}`)
  vi.spyOn(api, 'list').mockResolvedValue([])
  vi.spyOn(api, 'info').mockResolvedValue({ root: '/repo', name: 'repo' })
  vi.spyOn(api, 'move').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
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
  cursor: { line: 1, col: 1 },
  scroll: 0,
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
  it('steps by 5% from an on-grid value', async () => {
    await open('a.txt')
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.05) // 100 -> 105
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.1) // 105 -> 110
    actions.zoomTab('a.txt', -FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.05) // 110 -> 105
  })

  it('snaps an off-grid value to the next step, never value + step', async () => {
    await open('a.txt')
    actions.setTabZoom('a.txt', 1.17) // 117, typed by hand
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.2) // 120, not 122
    actions.setTabZoom('a.txt', 1.17)
    actions.zoomTab('a.txt', -FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.15) // 115
  })

  it('treats an on-grid 110 as 115 up and 105 down', async () => {
    await open('a.txt')
    actions.setTabZoom('a.txt', 1.1)
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.15)
    actions.setTabZoom('a.txt', 1.1)
    actions.zoomTab('a.txt', -FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(1.05)
  })

  it('clamps just below max and just above min onto the grid edges', async () => {
    await open('a.txt')
    actions.setTabZoom('a.txt', 2.98)
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(FILE_ZOOM.max)
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(FILE_ZOOM.max)
    actions.setTabZoom('a.txt', 0.52)
    actions.zoomTab('a.txt', -FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(FILE_ZOOM.min)
    actions.zoomTab('a.txt', -FILE_ZOOM.step)
    expect(store.tabs[0].zoom).toBe(FILE_ZOOM.min)
  })

  it('ignores a path that is not open', async () => {
    await open('a.txt')
    actions.zoomTab('missing.txt', 1)
    expect(store.tabs[0].zoom).toBe(1)
  })

  it('remembers a file zoom after the tab closes', async () => {
    await open('a.txt')
    actions.zoomTab('a.txt', FILE_ZOOM.step)
    actions.closeTab('a.txt')
    await open('a.txt')
    expect(store.tabs[0].zoom).toBe(1.05)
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

describe('image tabs', () => {
  it('opens a raster image in preview without reading it as text', async () => {
    await actions.openFile('logo.png')

    expect(store.tabs).toHaveLength(1)
    expect(store.tabs[0]).toMatchObject({ path: 'logo.png', doc: '', saved: '', mode: 'preview' })
    expect(api.read).not.toHaveBeenCalled()
  })

  it('opens an SVG as a text preview that keeps the code view', async () => {
    vi.mocked(api.read).mockResolvedValueOnce('<svg xmlns="http://www.w3.org/2000/svg"/>')
    await actions.openFile('icon.svg')

    expect(store.tabs[0]).toMatchObject({ path: 'icon.svg', mode: 'preview' })
    expect(store.tabs[0].doc).toContain('<svg')
    expect(hasCodeView('icon.svg')).toBe(true)
    expect(hasCodeView('logo.png')).toBe(false)
    expect(previewKind('icon.svg')).toBe('image')
    expect(previewKind('README.md')).toBe('markdown')
    expect(previewKind('main.go')).toBeNull()
  })

  it('still reports a text file that cannot be read', async () => {
    vi.mocked(api.read).mockRejectedValueOnce(new Error('gone'))
    await actions.openFile('missing.md')

    expect(store.tabs).toHaveLength(0)
    expect(store.status).toContain('open missing.md failed')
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
          { path: 'notes.md', mode: 'preview', cursor: { line: 1, col: 1 }, scroll: 0 },
          { path: 'main.go', mode: 'edit', cursor: { line: 1, col: 1 }, scroll: 0 },
        ],
        active: 'main.go',
        expanded: ['', 'src'],
      },
    })
  })
})

describe('session persistence on change', () => {
  const storedSession = () => JSON.parse(localStorage.getItem('bfv-sessions') ?? 'null')

  it('writes the session when a tab opens', async () => {
    await actions.loadInfo()
    await open('a.txt')
    vi.runAllTimers()

    expect(storedSession()).toEqual({
      '/repo': {
        root: '/repo',
        tabs: [{ path: 'a.txt', mode: 'edit', cursor: { line: 1, col: 1 }, scroll: 0 }],
        active: 'a.txt',
        expanded: [''],
      },
    })
  })

  it('writes the session when a tab closes', async () => {
    await actions.loadInfo()
    await open('a.txt', 'b.txt')
    vi.runAllTimers()

    actions.closeTab('a.txt')
    vi.runAllTimers()

    expect(storedSession()['/repo'].tabs).toEqual([{ path: 'b.txt', mode: 'edit', cursor: { line: 1, col: 1 }, scroll: 0 }])
    expect(storedSession()['/repo'].active).toBe('b.txt')
  })

  it('writes the session when a directory expands', async () => {
    await actions.loadInfo()
    await actions.toggleDir('src')
    vi.runAllTimers()

    expect(storedSession()['/repo'].expanded).toEqual(['', 'src'])
  })
})

describe('persistSettings', () => {
  it('writes a versioned blob with lsp, sidebar, file zooms and shortcuts', async () => {
    await open('a.txt')
    actions.zoomTab('a.txt', FILE_ZOOM.step)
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
    expect(blob.fileZooms).toEqual({ 'a.txt': 1.05 })
  })

  it('persists word wrap, reading font, indentation and theme changes through the settings effect', () => {
    actions.setSetting('wordWrap', false)
    actions.setSetting('readingFont', 'serif')
    actions.setSetting('indentStyle', 'tabs')
    actions.setSetting('indentSize', 8)
    actions.setSetting('theme', 'light')
    actions.setSetting('motion', 'reduce')
    actions.persistSettings()

    const blob = JSON.parse(localStorage.getItem('bfv-settings') ?? 'null')
    expect(blob.settings.wordWrap).toBe(false)
    expect(blob.settings.readingFont).toBe('serif')
    expect(blob.settings.indentStyle).toBe('tabs')
    expect(blob.settings.indentSize).toBe(8)
    expect(blob.settings.theme).toBe('light')
    expect(blob.settings.motion).toBe('reduce')
  })

  it('resets shortcuts along with the other settings', () => {
    actions.setShortcut('sidebar', 'Ctrl+Shift+b')
    actions.setSetting('motion', 'full')
    actions.resetSettings()
    expect(store.settings.shortcuts.sidebar).toBe(DEFAULT_SHORTCUTS.sidebar)
    expect(store.settings.wordWrap).toBe(true)
    expect(store.settings.readingFont).toBe('system')
    expect(store.settings.motion).toBe('system')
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
    expect(fresh.store.settings.motion).toBe('system')
    expect(fresh.store.settings.fontFamily).toBe('system')
    expect(fresh.store.settings.indentStyle).toBe('auto')
    expect(fresh.store.settings.indentSize).toBe('auto')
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
        settings: { theme: 'light', motion: 'reduce', shortcuts: { search: 'Ctrl+f' } },
        lspEnabled: false,
        sidebarOpen: false,
        fileZooms: { 'a.txt': 1.5 },
      }),
    )
    vi.resetModules()
    const fresh = await import('./store')

    expect(fresh.store.settings.theme).toBe('light')
    expect(fresh.store.settings.motion).toBe('reduce')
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

  it('falls back to the system motion default for an unknown value', async () => {
    localStorage.setItem('bfv-settings', JSON.stringify({ version: 2, settings: { motion: 'sometimes' } }))
    vi.resetModules()
    const fresh = await import('./store')

    expect(fresh.store.settings.motion).toBe('system')
  })

  it('keeps a known editor font and falls back from an unknown one', async () => {
    localStorage.setItem('bfv-settings', JSON.stringify({ settings: { fontFamily: 'inter' } }))
    vi.resetModules()
    expect((await import('./store')).store.settings.fontFamily).toBe('inter')

    localStorage.setItem('bfv-settings', JSON.stringify({ settings: { fontFamily: 'comic-sans' } }))
    vi.resetModules()
    expect((await import('./store')).store.settings.fontFamily).toBe('system')
  })

  it('normalizes indentation values from an old blob', async () => {
    localStorage.setItem('bfv-settings', JSON.stringify({ settings: { indentStyle: 'tabs', indentSize: 8 } }))
    vi.resetModules()
    let fresh = await import('./store')
    expect(fresh.store.settings.indentStyle).toBe('tabs')
    expect(fresh.store.settings.indentSize).toBe(8)

    localStorage.setItem('bfv-settings', JSON.stringify({ settings: { indentStyle: 'mixed', indentSize: 3 } }))
    vi.resetModules()
    fresh = await import('./store')
    expect(fresh.store.settings.indentStyle).toBe('auto')
    expect(fresh.store.settings.indentSize).toBe('auto')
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
    actions.zoomTab('dir/a.ts', FILE_ZOOM.step)
    await actions.loadDir('dir')

    await actions.renameEntry('dir/a.ts', 'renamed.ts')

    expect(api.move).toHaveBeenCalledWith('dir/a.ts', 'dir/renamed.ts')
    expect(paths()).toEqual(['dir/renamed.ts', 'dir/b.ts'])
    expect(store.active).toBe('dir/renamed.ts')
    expect(store.tabs[0].zoom).toBe(1.05)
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

describe('cursor and scroll in the session', () => {
  it('saves each tab cursor and scroll and restores them on reopen', async () => {
    await actions.loadInfo()
    await open('a.txt', 'b.txt')
    actions.activate('a.txt')
    actions.setCursor(3, 7)
    actions.setScroll('a.txt', 120)
    actions.setScroll('b.txt', 40)
    actions.persistSession()

    const fresh = await freshStore()
    vi.mocked(fresh.api.info).mockResolvedValue({ root: '/repo', name: 'repo' })
    await fresh.actions.boot()

    const restored = fresh.store.tabs.map((t) => ({ path: t.path, cursor: t.cursor, scroll: t.scroll }))
    expect(restored).toEqual([
      { path: 'a.txt', cursor: { line: 3, col: 7 }, scroll: 120 },
      { path: 'b.txt', cursor: { line: 1, col: 1 }, scroll: 40 },
    ])
  })

  it('loads blobs written before cursor and scroll were stored', async () => {
    localStorage.setItem(
      'bfv-sessions',
      JSON.stringify({
        '/repo': { root: '/repo', tabs: [{ path: 'old.ts', mode: 'edit' }], active: 'old.ts', expanded: [''] },
      }),
    )
    const fresh = await freshStore()
    vi.mocked(fresh.api.info).mockResolvedValue({ root: '/repo', name: 'repo' })

    await fresh.actions.boot()

    expect(fresh.store.tabs[0]).toMatchObject({ path: 'old.ts', cursor: { line: 1, col: 1 }, scroll: 0 })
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

describe('moveEntry', () => {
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
