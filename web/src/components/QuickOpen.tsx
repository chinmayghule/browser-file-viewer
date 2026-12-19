import { actions, store } from '../state/store'
import { rankEntries, splitPathPositions } from '../lib/fuzzy'
import { FileIcon, FolderIcon } from './FileIcon'
import { Palette, type PaletteRow } from './Palette'

/** Rows kept per query: more than anyone arrows through, cheap to rank. */
const MAX_RESULTS = 50

/**
 * VS Code-like quick open (Alt+P): every file and folder of the project,
 * fuzzy-ranked, arrow-navigable. Enter opens a file or expands a folder in
 * the tree; Escape closes.
 */
export function QuickOpen() {
  const rows = (query: string): PaletteRow[] => {
    const q = query.trim()
    if (!q) {
      // Nothing typed yet: the tabs already open, active one first.
      return [...store.tabs]
        .sort((a, b) => Number(b.path === store.active) - Number(a.path === store.active))
        .map((tab) => ({
          id: `tab-${tab.path}`,
          label: tab.path.split('/').pop() ?? tab.path,
          hint: tab.path.includes('/') ? tab.path.slice(0, tab.path.lastIndexOf('/')) : undefined,
          icon: <FileIcon path={tab.path} class="size-3.5" />,
          run: () => void actions.openFile(tab.path),
        }))
    }
    return rankEntries(store.quickIndex, q, MAX_RESULTS).map((r) => {
      const name = r.entry.path.split('/').pop() ?? r.entry.path
      const nameOffset = r.entry.path.length - name.length
      const split = splitPathPositions(r.positions, nameOffset)
      return {
        id: `entry-${r.entry.path}`,
        label: name,
        hint: nameOffset > 0 ? r.entry.path.slice(0, nameOffset - 1) : undefined,
        positions: split.name,
        hintPositions: split.dir,
        icon: r.entry.dir ? <FolderIcon /> : <FileIcon path={r.entry.path} class="size-3.5" />,
        run: () => {
          if (r.entry.dir) void actions.expandFolder(r.entry.path)
          else void actions.openFile(r.entry.path)
        },
      }
    })
  }

  return (
    <Palette
      open={store.quickOpen}
      label="Quick open"
      placeholder="Search files and folders…"
      rows={rows}
      onOpen={() => void actions.ensureQuickIndex()}
      onClose={() => actions.toggleQuickOpen(false)}
      empty={(query) =>
        query.trim() ? 'No matching files or folders.' : 'Type to search files and folders.'
      }
      footer={(query, count) =>
        store.quickIndexing
          ? 'Indexing project…'
          : query.trim()
            ? `${count} result${count === 1 ? '' : 's'}`
            : `${store.quickIndex.length} files and folders`
      }
    />
  )
}
