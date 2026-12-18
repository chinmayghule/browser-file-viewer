import { Show } from 'solid-js'
import { actions, isDirty, isMarkdown, store } from '../state/store'

export function StatusBar() {
  const active = () => store.tabs.find((t) => t.path === store.active)
  return (
    <div class="flex gap-4 px-3 py-1 bg-sidebar border-t border-border text-xs text-muted-foreground">
      <span class="flex-1 truncate">{store.status || active()?.path || ''}</span>
      <Show when={active()}>
        {(tab) => (
          <>
            <span>{tab().doc.split('\n').length} lines</span>
            <span class={isDirty(tab()) ? 'text-[var(--highlight)]' : undefined}>{isDirty(tab()) ? 'modified' : 'saved'}</span>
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
