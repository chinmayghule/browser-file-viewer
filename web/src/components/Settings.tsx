import { Show } from 'solid-js'
import { actions, store, type Settings as SettingsType } from '../state/store'

/** Small settings dialog, toggled with Ctrl+, or the status bar button. */
export function Settings() {
  return (
    <Show when={store.settingsOpen}>
      <div class="settings-overlay" onClick={() => actions.toggleSettings(false)}>
        <div class="settings-panel" role="dialog" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
          <h2>Settings</h2>
          <label class="setting">
            <span>Theme</span>
            <select
              value={store.settings.theme}
              onChange={(e) => actions.setSetting('theme', e.currentTarget.value as SettingsType['theme'])}
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </label>
          <label class="setting">
            <span>Editor font size</span>
            <input
              type="number"
              min="9"
              max="24"
              value={store.settings.fontSize}
              onChange={(e) => actions.setSetting('fontSize', Number(e.currentTarget.value) || 13)}
            />
          </label>
          <label class="setting">
            <span>Zoom</span>
            <select value={String(store.settings.zoom)} onChange={(e) => actions.setSetting('zoom', Number(e.currentTarget.value))}>
              <option value="0.8">80%</option>
              <option value="1">100%</option>
              <option value="1.2">120%</option>
              <option value="1.5">150%</option>
            </select>
          </label>
          <label class="setting">
            <span>Sidebar width</span>
            <input
              type="range"
              min="180"
              max="480"
              value={store.settings.sidebarWidth}
              onInput={(e) => actions.setSetting('sidebarWidth', Number(e.currentTarget.value))}
            />
          </label>
          <button class="settings-close" onClick={() => actions.toggleSettings(false)}>
            Close
          </button>
        </div>
      </div>
    </Show>
  )
}
