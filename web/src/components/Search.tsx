import { createEffect, createSignal, Show } from 'solid-js'
import { actions, store } from '../state/store'

const SEARCH_DEBOUNCE_MS = 250

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-3"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

/** Content-search input: debounced streaming search, Escape/× clears it. */
export function Search() {
  let input: HTMLInputElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const [text, setText] = createSignal('')

  const run = (value: string, immediate = false) => {
    clearTimeout(timer)
    if (immediate) actions.search(value)
    else timer = setTimeout(() => actions.search(value), SEARCH_DEBOUNCE_MS)
  }

  const clear = () => {
    clearTimeout(timer)
    setText('')
    actions.search('')
    input?.focus()
  }

  // Alt+Shift+F bumps this counter; the sidebar may have just been shown.
  createEffect(
    () => store.searchFocusRequest,
    (request) => {
      if (request === 0) return
      queueMicrotask(() => {
        input?.focus()
        input?.select()
      })
    },
  )

  return (
    <div class="flex-none border-b border-border p-2">
      <div class="relative">
        <SearchIcon />
        <input
          ref={input}
          class="search-input h-7 w-full rounded-sm border border-border bg-background pr-7 pl-7 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--highlight)]"
          placeholder="Search in files…"
          aria-label="Search in files"
          value={text()}
          onInput={(e) => {
            setText(e.currentTarget.value)
            run(e.currentTarget.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              clear()
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(text(), true)
            } else if (e.key === 'ArrowDown') {
              const results = document.querySelector<HTMLElement>('[aria-label="Search results"]')
              if (results) {
                e.preventDefault()
                results.focus()
              }
            }
          }}
        />
        <Show when={text()}>
          <button
            type="button"
            class="absolute top-1/2 right-1 grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Clear search"
            onClick={clear}
          >
            <XIcon />
          </button>
        </Show>
      </div>
    </div>
  )
}
