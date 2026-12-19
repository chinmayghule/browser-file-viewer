import { beforeEach, describe, expect, it, vi } from 'vitest'
import { actions, api, isDirty, isMarkdown, store, type Tab } from './store'

// Tabs are only created through openFile, so the network client is stubbed.
// The store is a module singleton: every test starts from no tabs.
beforeEach(() => {
  vi.restoreAllMocks()
  for (const tab of [...store.tabs]) actions.closeTab(tab.path)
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
  it('writes root, tabs, active and expanded as JSON', async () => {
    await actions.loadInfo()
    await open('notes.md', 'main.go')
    await actions.toggleDir('src')
    actions.persistSession()

    expect(JSON.parse(localStorage.getItem('bfv-session') ?? 'null')).toEqual({
      root: '/repo',
      tabs: [
        { path: 'notes.md', mode: 'preview' },
        { path: 'main.go', mode: 'edit' },
      ],
      active: 'main.go',
      expanded: ['', 'src'],
    })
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
