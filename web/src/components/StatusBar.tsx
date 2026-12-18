import { Show } from 'solid-js'
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { actions, isDirty, isMarkdown, store } from '../state/store'

export function StatusBar() {
  const active = () => store.tabs.find((t) => t.path === store.active)
  const language = () => {
    const path = active()?.path
    if (!path) return ''
    return LanguageDescription.matchFilename(languages, path)?.name ?? 'Plain text'
  }
  return (
    <div class="flex gap-4 border-t border-border bg-sidebar px-3 py-1 text-xs text-muted-foreground">
      <span class="flex-1 truncate">{store.status || active()?.path || ''}</span>
      <Show when={active()}>
        {(tab) => (
          <>
            <span>{language()}</span>
            <span>
              Ln {store.cursor.line}, Col {store.cursor.col}
            </span>
            <span>{tab().doc.split('\n').length} lines</span>
            <span class={isDirty(tab()) ? 'text-[var(--highlight)]' : undefined}>
              {isDirty(tab()) ? 'modified' : 'saved'}
            </span>
            <Show when={isMarkdown(tab().path)}>
              <button
                class="cursor-pointer rounded border border-border px-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => actions.toggleMode(tab().path)}
              >
                {tab().mode === 'preview' ? 'raw' : 'preview'}
              </button>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}
