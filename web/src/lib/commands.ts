import { actions, store } from '../state/store'
import { APP_ZOOM, DEFAULT_FILE_ZOOM, FILE_ZOOM } from './constants'
import type { ShortcutAction } from './shortcuts'

export type AppCommand = {
  id: string
  label: string
  /** The rebindable action whose live binding the palette shows on the right. */
  shortcut?: ShortcutAction
  run: () => void
}

/**
 * The Spotlight registry: every command is a thin wrapper over a store
 * action, so the palette can never drift from what the app can do. Read
 * inside a reactive scope, it follows the open tab and settings.
 */
export function appCommands(): AppCommand[] {
  const active = store.active
  const commands: AppCommand[] = [
    { id: 'quick-open', label: 'Quick open files', shortcut: 'quickOpen', run: () => actions.toggleQuickOpen(true) },
    { id: 'search', label: 'Search in files', shortcut: 'search', run: () => actions.focusSearch() },
    { id: 'settings', label: 'Open settings', shortcut: 'settings', run: () => actions.toggleSettings(true) },
    { id: 'sidebar', label: 'Toggle sidebar', shortcut: 'sidebar', run: () => actions.toggleSidebar() },
    { id: 'new-file', label: 'New file…', shortcut: 'newFile', run: () => actions.toggleNewFile(true) },
    { id: 'reopen-tab', label: 'Reopen closed tab', shortcut: 'reopenTab', run: () => void actions.reopenClosedTab() },
    {
      id: 'app-zoom-in',
      label: 'App zoom in',
      shortcut: 'appZoomIn',
      run: () => actions.bumpAppZoom(APP_ZOOM.step / 100),
    },
    {
      id: 'app-zoom-out',
      label: 'App zoom out',
      shortcut: 'appZoomOut',
      run: () => actions.bumpAppZoom(-APP_ZOOM.step / 100),
    },
    { id: 'app-zoom-reset', label: 'App zoom reset', shortcut: 'appZoomReset', run: () => actions.resetAppZoom() },
  ]
  if (active) {
    commands.push(
      { id: 'save', label: 'Save file', shortcut: 'save', run: () => void actions.save(active) },
      { id: 'close-tab', label: 'Close tab', shortcut: 'closeTab', run: () => actions.closeTab(active) },
      { id: 'file-zoom-in', label: 'File zoom in', shortcut: 'fileZoomIn', run: () => actions.zoomTab(active, FILE_ZOOM.step) },
      {
        id: 'file-zoom-out',
        label: 'File zoom out',
        shortcut: 'fileZoomOut',
        run: () => actions.zoomTab(active, -FILE_ZOOM.step),
      },
      {
        id: 'file-zoom-reset',
        label: 'File zoom reset',
        shortcut: 'fileZoomReset',
        run: () => actions.setTabZoom(active, DEFAULT_FILE_ZOOM),
      },
    )
  }
  commands.push(
    {
      id: 'toggle-theme',
      label: 'Toggle light and dark theme',
      run: () => actions.setSetting('theme', store.settings.theme === 'dark' ? 'light' : 'dark'),
    },
    {
      id: 'word-wrap',
      label: `Turn word wrap ${store.settings.wordWrap ? 'off' : 'on'}`,
      run: () => actions.setSetting('wordWrap', !store.settings.wordWrap),
    },
    {
      id: 'toggle-lsp',
      label: `Turn language intelligence ${store.lspEnabled ? 'off' : 'on'}`,
      run: () => actions.setLspEnabled(!store.lspEnabled),
    },
    { id: 'reload-project', label: 'Reload project', run: () => void actions.reloadProject() },
    { id: 'home', label: 'Open another folder…', run: () => actions.toggleHome(true) },
  )
  return commands
}
