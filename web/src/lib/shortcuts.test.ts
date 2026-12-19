import { describe, expect, it } from 'vitest'
import { DEFAULT_SHORTCUTS, formatShortcut, matchesShortcut, shortcutFromEvent } from './shortcuts'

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
  it('matches the defaults', () => {
    expect(matchesShortcut(key({ key: 'p', ctrlKey: true }), DEFAULT_SHORTCUTS.search)).toBe(true)
    expect(matchesShortcut(key({ key: '=', altKey: true }), DEFAULT_SHORTCUTS.fileZoomIn)).toBe(true)
    expect(matchesShortcut(key({ key: '0', ctrlKey: true }), DEFAULT_SHORTCUTS.appZoomReset)).toBe(true)
  })

  it('does not match a different key or modifier', () => {
    expect(matchesShortcut(key({ key: 'p' }), DEFAULT_SHORTCUTS.search)).toBe(false)
    expect(matchesShortcut(key({ key: 'b', altKey: true }), DEFAULT_SHORTCUTS.sidebar)).toBe(false)
  })

  it('treats Meta as Ctrl so a binding works on every OS', () => {
    expect(matchesShortcut(key({ key: 'b', metaKey: true }), DEFAULT_SHORTCUTS.sidebar)).toBe(true)
  })
})

describe('formatShortcut', () => {
  it('prints readable key names', () => {
    expect(formatShortcut('Alt+=')).toBe('Alt + +')
    expect(formatShortcut('Ctrl+-')).toBe('Ctrl + \u2212')
    expect(formatShortcut('Ctrl+p')).toBe('Ctrl + p')
  })
})
