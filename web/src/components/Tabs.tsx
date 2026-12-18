import { For, Show } from 'solid-js'
import { actions, isDirty, store } from '../state/store'

export function Tabs() {
  return (
    <div class="tabs" role="tablist">
      <For each={store.tabs}>
        {(tab) => (
          <div
            class={`tab${store.active === tab.path ? ' active' : ''}`}
            role="tab"
            aria-selected={store.active === tab.path ? 'true' : 'false'}
            draggable="true"
            onDragStart={(e) => e.dataTransfer?.setData('text/plain', tab.path)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const from = e.dataTransfer?.getData('text/plain')
              if (from) actions.moveTab(from, tab.path)
            }}
            onClick={() => actions.activate(tab.path)}
            onAuxClick={(e) => {
              if (e.button === 1) actions.closeTab(tab.path)
            }}
          >
            <span class="tab-name">{tab.path.split('/').pop()}</span>
            <Show when={tab.changedOnDisk}>
              <span class="stale" aria-label="changed on disk" title="changed on disk">
                ⚠
              </span>
            </Show>
            <Show when={isDirty(tab)}>
              <span class="dirty" aria-label="modified">
        ●
              </span>
            </Show>
            <button
              class="tab-close"
              aria-label={`close ${tab.path}`}
              onClick={(e) => {
                e.stopPropagation()
                actions.closeTab(tab.path)
              }}
            >
              ×
            </button>
          </div>
        )}
      </For>
    </div>
  )
}
