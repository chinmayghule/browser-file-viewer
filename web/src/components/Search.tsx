import { For, Show } from 'solid-js'
import { actions, store } from '../state/store'

export function Search() {
  let input: HTMLInputElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const onInput = (value: string) => {
    clearTimeout(timer)
    timer = setTimeout(() => actions.search(value), 250)
  }

  const clear = () => {
    if (input) input.value = ''
    actions.search('')
  }

  return (
    <div class="search">
      <input
        ref={input}
        class="search-input"
        placeholder="Search in files\u2026"
        aria-label="Search in files"
        onInput={(e) => onInput(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') clear()
        }}
      />
      <Show when={store.searchResults.length > 0}>
        <div class="search-results">
          <For each={store.searchResults}>
            {(m) => (
              <button class="search-hit" onClick={() => void actions.openFile(m.path)}>
                <span class="hit-path">
                  {m.path}:{m.line}
                </span>
                <span class="hit-text">{m.text.trim()}</span>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}
