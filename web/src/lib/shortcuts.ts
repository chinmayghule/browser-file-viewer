/** Keyboard shortcut capture, matching and display. Pure logic. */

export type ShortcutAction =
  | 'fileZoomIn'
  | 'fileZoomOut'
  | 'fileZoomReset'
  | 'appZoomIn'
  | 'appZoomOut'
  | 'appZoomReset'
  | 'settings'
  | 'quickOpen'
  | 'spotlight'
  | 'search'
  | 'sidebar'
  | 'closeTab'
  | 'save'
  | 'newFile'
  | 'reopenTab'

export type Shortcuts = Record<ShortcutAction, string>

/**
 * Alt-rooted mnemonics: browsers claim most Ctrl combinations (Ctrl+P print,
 * Ctrl+F find, ...), Alt ones reach the page. App-wide actions use Alt, the
 * per-file zoom variants add Shift.
 */
export const DEFAULT_SHORTCUTS: Shortcuts = {
  fileZoomIn: 'Alt+Shift+=',
  fileZoomOut: 'Alt+Shift+-',
  fileZoomReset: 'Alt+Shift+0',
  appZoomIn: 'Alt+=',
  appZoomOut: 'Alt+-',
  appZoomReset: 'Alt+0',
  settings: 'Alt+,',
  quickOpen: 'Alt+p',
  spotlight: 'Alt+Shift+p',
  search: 'Alt+Shift+f',
  sidebar: 'Alt+b',
  closeTab: 'Alt+w',
  save: 'Alt+s',
  newFile: 'Alt+t',
  reopenTab: 'Alt+Shift+t',
}

/** Ctrl+S stays a save alias whatever the rebindable map says. */
export const SAVE_ALIAS = 'Ctrl+s'

/**
 * Defaults of earlier shortcut schemes, per action. A stored map whose value
 * still equals one of these was never customized, so a migration lets the new
 * default win; anything else is the user's own binding and is kept.
 */
const LEGACY_SHORTCUTS: Partial<Record<ShortcutAction, readonly string[]>> = {
  fileZoomIn: ['Alt+='],
  fileZoomOut: ['Alt+-'],
  fileZoomReset: ['Alt+0'],
  appZoomIn: ['Ctrl+='],
  appZoomOut: ['Ctrl+-'],
  appZoomReset: ['Ctrl+0'],
  settings: ['Ctrl+,'],
  // Before quick open existed, Ctrl+P focused the content search.
  quickOpen: ['Ctrl+p'],
  search: ['Ctrl+p', 'Ctrl+Shift+f'],
  sidebar: ['Ctrl+b'],
  closeTab: ['Alt+w'],
}

const sameBinding = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta'])

/** Keys whose shifted form gets its own `event.key`, mapped back to one name. */
const KEY_ALIASES: Record<string, string> = {
  '+': '=',
  _: '-',
  ' ': 'Space',
}

function keyName(key: string): string {
  return KEY_ALIASES[key] ?? (key.length === 1 ? key.toLowerCase() : key)
}

/**
 * Normalized shortcut for a keydown event ("Ctrl+Shift+p", "Alt+="), or null
 * while only modifiers are held.
 */
export function shortcutFromEvent(event: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null
  const parts: string[] = []
  if (event.ctrlKey) parts.push('Ctrl')
  if (event.metaKey) parts.push('Meta')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  parts.push(keyName(event.key))
  return parts.join('+')
}

/** Ctrl and Meta are interchangeable, so one binding works on every OS. */
const asCtrl = (shortcut: string) =>
  shortcut
    .split('+')
    .map((part) => (part === 'Meta' ? 'Ctrl' : part))
    .join('+')

export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const pressed = shortcutFromEvent(event)
  return pressed !== null && asCtrl(pressed) === asCtrl(shortcut)
}

/**
 * Merges a stored shortcut map over the defaults.
 *
 * With `legacy` (a blob from before the current scheme) values that still
 * equal an old default are dropped so the new default applies, while bindings
 * the user changed survive. Missing actions always fall back to the default.
 */
export function mergeShortcuts(stored?: Partial<Record<ShortcutAction, string>> | null, legacy = false): Shortcuts {
  const kept: Partial<Record<ShortcutAction, string>> = {}
  if (stored) {
    for (const [action, keys] of Object.entries(stored) as [ShortcutAction, string][]) {
      if (typeof keys !== 'string' || !keys) continue
      if (legacy && LEGACY_SHORTCUTS[action]?.some((old) => sameBinding(old, keys))) continue
      kept[action] = keys
    }
  }
  return { ...DEFAULT_SHORTCUTS, ...kept }
}

/** Human-readable form: "Alt+=" -> "Alt + +". */
export function formatShortcut(shortcut: string): string {
  const parts = shortcut.split('+')
  const key = parts.pop() ?? ''
  const label = key === '=' ? '+' : key === '-' ? '\u2212' : key
  return [...parts, label].join(' + ')
}
