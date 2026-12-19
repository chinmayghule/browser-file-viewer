import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SHORTCUTS,
  formatShortcut,
  matchesShortcut,
  mergeShortcuts,
  shortcutFromEvent,
} from './shortcuts'

const key = (init: { key: string } & Partial<KeyboardEvent>) =>
  ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init }) as KeyboardEvent

describe('shortcutFromEvent', () => {
  it('normalizes modifiers in a stable order', () => {
    expect(shortcutFromEvent(key({ key: 'p', ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+p')
    expect(shortcutFromEvent(key({ key: '=', altKey: true }))).toBe('Alt+=')
  })

  it('maps shifted keys onto their base name', () => {
    expect(shortcutFromEvent(key({ key: '+', ctrlKey: true }))).toBe('Ctrl+=')
    expect(shortcutFromEvent(key({ key: '_', altKey: true }))).toBe('Alt+-')
    expect(shortcutFromEvent(key({ key: ' ', altKey: true }))).toBe('Alt+Space')
  })

  it('returns null while only modifiers are held', () => {
    expect(shortcutFromEvent(key({ key: 'Control', ctrlKey: true }))).toBeNull()
    expect(shortcutFromEvent(key({ key: 'Shift', shiftKey: true }))).toBeNull()
  })
})

describe('matchesShortcut', () => {
  it('matches the Alt-rooted defaults', () => {
    expect(matchesShortcut(key({ key: 'p', altKey: true }), DEFAULT_SHORTCUTS.quickOpen)).toBe(true)
    expect(matchesShortcut(key({ key: 'f', altKey: true, shiftKey: true }), DEFAULT_SHORTCUTS.search)).toBe(true)
    expect(matchesShortcut(key({ key: 'p', altKey: true, shiftKey: true }), DEFAULT_SHORTCUTS.spotlight)).toBe(true)
    expect(matchesShortcut(key({ key: 's', altKey: true }), DEFAULT_SHORTCUTS.save)).toBe(true)
    expect(matchesShortcut(key({ key: '=', altKey: true }), DEFAULT_SHORTCUTS.appZoomIn)).toBe(true)
    expect(matchesShortcut(key({ key: '0', altKey: true }), DEFAULT_SHORTCUTS.appZoomReset)).toBe(true)
  })

  it('does not match a different key or modifier', () => {
    expect(matchesShortcut(key({ key: 'p' }), DEFAULT_SHORTCUTS.quickOpen)).toBe(false)
    expect(matchesShortcut(key({ key: 'p', ctrlKey: true }), DEFAULT_SHORTCUTS.quickOpen)).toBe(false)
    expect(matchesShortcut(key({ key: 'p', altKey: true }), DEFAULT_SHORTCUTS.search)).toBe(false)
    expect(matchesShortcut(key({ key: 'b', altKey: true, shiftKey: true }), DEFAULT_SHORTCUTS.sidebar)).toBe(false)
  })

  it('treats Meta as Ctrl so a Ctrl binding works on every OS', () => {
    expect(matchesShortcut(key({ key: 's', metaKey: true }), 'Ctrl+s')).toBe(true)
  })
})

describe('mergeShortcuts', () => {
  it('fills missing actions with defaults', () => {
    expect(mergeShortcuts({ search: 'Ctrl+f' })).toEqual({ ...DEFAULT_SHORTCUTS, search: 'Ctrl+f' })
    expect(mergeShortcuts(undefined)).toEqual(DEFAULT_SHORTCUTS)
  })

  it('drops untouched legacy defaults so the new scheme applies', () => {
    const merged = mergeShortcuts(
      {
        search: 'Ctrl+p',
        sidebar: 'Ctrl+b',
        appZoomIn: 'Ctrl+=',
        settings: 'Ctrl+,',
        closeTab: 'Alt+w',
      },
      true,
    )
    expect(merged.search).toBe('Alt+Shift+f')
    expect(merged.sidebar).toBe('Alt+b')
    expect(merged.appZoomIn).toBe('Alt+=')
    expect(merged.settings).toBe('Alt+,')
    expect(merged.closeTab).toBe('Alt+w')
    expect(merged.quickOpen).toBe('Alt+p')
  })

  it('keeps bindings the user chose themselves', () => {
    const merged = mergeShortcuts({ search: 'Ctrl+f', sidebar: 'Ctrl+Shift+b' }, true)
    expect(merged.search).toBe('Ctrl+f')
    expect(merged.sidebar).toBe('Ctrl+Shift+b')
  })

  it('leaves a current-scheme map alone, even if it repeats an old default', () => {
    const merged = mergeShortcuts({ sidebar: 'Ctrl+b' }, false)
    expect(merged.sidebar).toBe('Ctrl+b')
  })

  it('resets an interim Ctrl+P quick open from before the Alt scheme', () => {
    expect(mergeShortcuts({ quickOpen: 'Ctrl+p', search: 'Ctrl+Shift+f' }, true)).toEqual(DEFAULT_SHORTCUTS)
  })
})

describe('formatShortcut', () => {
  it('prints readable key names', () => {
    expect(formatShortcut('Alt+=')).toBe('Alt + +')
    expect(formatShortcut('Ctrl+-')).toBe('Ctrl + \u2212')
    expect(formatShortcut('Alt+p')).toBe('Alt + p')
    expect(formatShortcut('Alt+Shift+f')).toBe('Alt + Shift + f')
  })
})
