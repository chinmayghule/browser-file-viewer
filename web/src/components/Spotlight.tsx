import { actions, store } from '../state/store'
import { appCommands } from '../lib/commands'
import { rankEntries } from '../lib/fuzzy'
import { formatShortcut } from '../lib/shortcuts'
import { Palette, type PaletteRow } from './Palette'

/** Rows kept per query; the registry is small, the cap is just symmetry. */
const MAX_RESULTS = 50

/**
 * Spotlight (Alt+Shift+P): the command palette. It reuses the quick-open
 * shell over the app's command registry, fuzzy-filtered, with each command's
 * live shortcut on the right.
 */
export function Spotlight() {
  const rows = (query: string): PaletteRow[] => {
    const commands = appCommands()
    const q = query.trim()
    const matched = q
      ? rankEntries(
          commands.map((command) => ({ path: command.label, command })),
          q,
          MAX_RESULTS,
        ).map((result) => ({ command: result.entry.command, positions: result.positions }))
      : commands.map((command) => ({ command, positions: undefined }))
    return matched.map(({ command, positions }) => ({
      id: `command-${command.id}`,
      label: command.label,
      positions,
      hint: command.shortcut ? formatShortcut(store.settings.shortcuts[command.shortcut]) : undefined,
      run: command.run,
    }))
  }

  return (
    <Palette
      open={store.spotlightOpen}
      label="Spotlight"
      placeholder="Search commands…"
      rows={rows}
      onClose={() => actions.toggleSpotlight(false)}
      empty={(query) => (query.trim() ? 'No matching commands.' : 'No commands available.')}
      footer={(_query, count) => `${count} command${count === 1 ? '' : 's'}`}
    />
  )
}
