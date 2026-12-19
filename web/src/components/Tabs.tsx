import { For, Show } from 'solid-js'
import { actions, isDirty, store } from '../state/store'
import { FileIcon } from './FileIcon'

export function Tabs() {
  return (
    <div class="flex overflow-x-auto bg-sidebar border-b border-border" role="tablist">
      <For each={store.tabs}>
        {(tab) => (
          <div
            class={`flex items-center gap-1.5 max-w-[var(--tab-max-width)] my-1 ml-1 rounded-md px-2.5 py-1 text-muted-foreground cursor-pointer whitespace-nowrap ${
              store.active === tab.path ? 'bg-background text-foreground' : ''
            }`}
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
            <FileIcon path={tab.path} class="size-3.5" />
            <span class="truncate">{tab.path.split('/').pop()}</span>
            <Show when={tab.changedOnDisk}>
              <span class="text-[var(--warning-fg)]" aria-label="changed on disk" title="changed on disk">
                ⚠
              </span>
            </Show>
            <Show when={isDirty(tab)}>
              <span class="text-[var(--highlight)]" aria-label="modified">
        ●
              </span>
            </Show>
            <button
              class="cursor-pointer rounded-[3px] px-0.5 text-sm leading-none hover:bg-secondary"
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
