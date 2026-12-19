import { createMemo, Show } from 'solid-js'
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { actions, hasCodeView, isDirty, store } from '../state/store'
import { getFileStats } from '../lib/fileStats'
import { formatShortcut } from '../lib/shortcuts'
import { effectiveIndent, indentLabel } from '../lib/indent'

const percent = (factor: number) => `${Math.round(factor * 100)}%`

export function StatusBar() {
  const active = () => store.tabs.find((t) => t.path === store.active)
  const stats = createMemo(() => getFileStats(active()?.doc ?? ''))
  /** The indent the active tab actually edits with (detected plus overrides). */
  const indent = createMemo(() => indentLabel(effectiveIndent(active()?.doc ?? '', store.settings)))

  const language = () => {
    const path = active()?.path
    if (!path) return ''
    return LanguageDescription.matchFilename(languages, path)?.name ?? 'Plain text'
  }

  /** Files in the directories loaded so far: the tree lists lazily. */
  const fileCount = createMemo(() => {
    const paths = new Set<string>()
    for (const entries of Object.values(store.entries)) {
      for (const entry of entries) if (!entry.dir) paths.add(entry.path)
    }
    return paths.size
  })

  return (
    <div class="flex h-6 items-center gap-2.5 overflow-hidden border-t border-border bg-sidebar px-2 text-xs whitespace-nowrap text-muted-foreground">
      <span class="min-w-0 flex-1 truncate" title={active()?.path ?? store.status}>
        {store.status || active()?.path || 'No file open'}
      </span>

      <Show
        when={active()}
        fallback={
          <>
            <Show
              when={fileCount() > 0}
              fallback={<span class="flex-none">Open a file from the tree</span>}
            >
              <span class="flex-none">
                {fileCount()} file{fileCount() === 1 ? '' : 's'}
              </span>
            </Show>
          </>
        }
      >
        {(tab) => (
          <>
            <span class="flex-none max-sm:hidden">{language()}</span>
            <span class="flex-none" title="Editor indentation">
              {indent()}
            </span>
            <span class="flex-none">
              Ln {store.cursor.line}, Col {store.cursor.col}
            </span>
            <span class="flex-none max-sm:hidden">{stats().lines} lines</span>
            <span class="flex-none max-sm:hidden">{stats().words} words</span>
            <span class="flex-none max-sm:hidden">{stats().chars} chars</span>
            <span class={`flex-none ${isDirty(tab()) ? 'text-[var(--highlight)]' : ''}`}>
              {isDirty(tab()) ? 'modified' : 'saved'}
            </span>
            <Show when={hasCodeView(tab().path)}>
              <button
                type="button"
                class="flex-none cursor-pointer rounded border border-border px-1.5 text-xs text-muted-foreground hover:text-foreground"
                title="Toggle raw/preview"
                onClick={() => actions.toggleMode(tab().path)}
              >
                {tab().mode === 'preview' ? 'raw' : 'preview'}
              </button>
            </Show>
            <span class="flex-none max-sm:hidden" title={`File zoom (${formatShortcut(store.settings.shortcuts.fileZoomIn)} / ${formatShortcut(store.settings.shortcuts.fileZoomOut)})`}>
              File {percent(tab().zoom)}
            </span>
          </>
        )}
      </Show>

      <span class="flex-none max-sm:hidden" title={`App zoom (${formatShortcut(store.settings.shortcuts.appZoomIn)} / ${formatShortcut(store.settings.shortcuts.appZoomOut)})`}>
        App {percent(store.settings.zoom)}
      </span>
    </div>
  )
}
