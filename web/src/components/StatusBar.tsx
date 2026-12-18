import { Show } from 'solid-js'
import { actions, isDirty, isMarkdown, store } from '../state/store'

export function StatusBar() {
  const active = () => store.tabs.find((t) => t.path === store.active)
  return (
    <div class="status">
      <span class="status-path">{store.status || active()?.path || ''}</span>
      <Show when={active()}>
        {(tab) => (
          <>
            <span>{tab().doc.split('\n').length} lines</span>
            <span class={isDirty(tab()) ? 'dirty' : undefined}>{isDirty(tab()) ? 'modified' : 'saved'}</span>
            <Show when={isMarkdown(tab().path)}>
              <button class="mode-toggle" onClick={() => actions.toggleMode(tab().path)}>
                {tab().mode === 'preview' ? 'raw' : 'preview'}
              </button>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}
