import { For, Show } from 'solid-js'
import { actions, store } from '../state/store'

const SEARCH_DEBOUNCE_MS = 250

export function Search() {
  let input: HTMLInputElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const onInput = (value: string) => {
    clearTimeout(timer)
    timer = setTimeout(() => actions.search(value), SEARCH_DEBOUNCE_MS)
  }

  const clear = () => {
    if (input) input.value = ''
    actions.search('')
  }

  return (
    <div class="flex flex-col min-h-0 border-b border-border">
      <input
        ref={input}
        class="search-input m-2 px-2.5 py-1.5 bg-background text-foreground border border-border rounded-sm outline-none focus:border-[var(--highlight)]"
        placeholder="Search in files…"
        aria-label="Search in files"
        onInput={(e) => onInput(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') clear()
        }}
      />
      <Show when={store.searchResults.length > 0}>
        <div class="overflow-auto max-h-[40vh]">
          <For each={store.searchResults}>
            {(m) => (
              <button
                class="block w-full text-left bg-transparent border-0 text-foreground px-2 py-1 cursor-pointer hover:bg-accent"
                onClick={() => void actions.openFile(m.path)}
              >
                <span class="block text-[var(--dir)] text-xs">
                  {m.path}:{m.line}
                </span>
                <span class="block truncate font-mono text-xs text-muted-foreground">{m.text.trim()}</span>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}
