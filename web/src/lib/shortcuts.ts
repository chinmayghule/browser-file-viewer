/** Keyboard shortcut capture, matching and display. Pure logic. */

export type ShortcutAction =
  | 'fileZoomIn'
  | 'fileZoomOut'
  | 'fileZoomReset'
  | 'appZoomIn'
  | 'appZoomOut'
  | 'appZoomReset'
  | 'settings'
  | 'search'
  | 'sidebar'
  | 'closeTab'

export type Shortcuts = Record<ShortcutAction, string>

/** Defaults match the keys the app handled before shortcuts were rebindable. */
export const DEFAULT_SHORTCUTS: Shortcuts = {
  fileZoomIn: 'Alt+=',
  fileZoomOut: 'Alt+-',
  fileZoomReset: 'Alt+0',
  appZoomIn: 'Ctrl+=',
  appZoomOut: 'Ctrl+-',
  appZoomReset: 'Ctrl+0',
  settings: 'Ctrl+,',
  search: 'Ctrl+p',
  sidebar: 'Ctrl+b',
  closeTab: 'Alt+w',
}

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

/** Human-readable form: "Alt+=" -> "Alt + +". */
export function formatShortcut(shortcut: string): string {
  const parts = shortcut.split('+')
  const key = parts.pop() ?? ''
  const label = key === '=' ? '+' : key === '-' ? '\u2212' : key
  return [...parts, label].join(' + ')
}
