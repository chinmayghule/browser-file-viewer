import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { actions, store } from '../state/store'
import { groupMatches, splitHighlight } from '../lib/search'
import { FileIcon } from './FileIcon'

const nameOf = (path: string) => path.split('/').pop() ?? path
const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

/** One match line, with the query highlighted where it occurs. */
function MatchText(props: { text: string; query: string }) {
  return (
    <For each={splitHighlight(props.text, props.query)}>
      {(part) =>
        part.hit ? (
          <mark class="rounded-[2px] bg-[color-mix(in_oklab,var(--dir)_30%,transparent)] text-inherit">{part.text}</mark>
        ) : (
          <span>{part.text}</span>
        )
      }
    </For>
  )
}

/**
 * Flat VS Code-like content-search results: matches grouped under a sticky
 * file header, each line numbered and highlighted. Arrow keys walk matches,
 * Enter opens the file at that line, Escape returns to the input.
 */
export function SearchResults() {
  let list: HTMLDivElement | undefined
  const [active, setActive] = createSignal(0)
  const groups = createMemo(() => groupMatches(store.searchResults))
  const total = () => store.searchResults.length
  const fileCount = () => groups().length

  // A new query starts at the top; a streaming list never leaves the
  // selection past its end.
  createEffect(
    () => store.searchQuery,
    () => {
      setActive(0)
    },
  )
  createEffect(
    () => total(),
    (length) => {
      if (active() >= length) setActive(Math.max(0, length - 1))
    },
  )

  createEffect(
    () => (total() ? active() : -1),
    (index) => {
      if (index < 0) return
      list?.querySelector<HTMLElement>(`[data-match-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
    },
  )

  const move = (delta: number) => {
    if (!total()) return
    setActive((index) => Math.max(0, Math.min(total() - 1, index + delta)))
  }

  const open = (index = active()) => {
    const match = store.searchResults[index]
    if (match) void actions.openMatch(match.path, match.line)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    } else if (e.key === 'PageDown') {
      e.preventDefault()
      move(10)
    } else if (e.key === 'PageUp') {
      e.preventDefault()
      move(-10)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      open()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      document.querySelector<HTMLInputElement>('.search-input')?.focus()
    }
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex h-6 flex-none items-center justify-between border-b border-border px-2 text-[11px] text-muted-foreground">
        <span>
          {store.searching
            ? 'Searching…'
            : total() === 0
              ? 'No results'
              : `${total()} result${total() === 1 ? '' : 's'} in ${fileCount()} file${fileCount() === 1 ? '' : 's'}`}
        </span>
        <Show when={total() > 0}>
          <span aria-hidden="true">↑↓ · ↵ open</span>
        </Show>
      </div>
      <div
        ref={list}
        role="listbox"
        aria-label="Search results"
        tabindex="0"
        aria-activedescendant={total() ? `search-match-${active()}` : undefined}
        class="min-h-0 flex-1 overflow-auto outline-none"
        onKeyDown={onKeyDown}
      >
        <For each={groups()}>
          {(group) => (
            <section>
              <header class="sticky top-0 z-10 flex h-6 items-center gap-1.5 border-b border-border bg-sidebar px-2 text-xs">
                <FileIcon path={group.path} class="size-3.5" />
                <span class="truncate font-medium">{nameOf(group.path)}</span>
                <span class="min-w-0 truncate text-[11px] text-muted-foreground">{parentOf(group.path)}</span>
                <span class="ml-auto flex-none text-[11px] text-muted-foreground">{group.matches.length}</span>
              </header>
              <For each={group.matches}>
                {({ match, index }) => (
                  <div
                    id={`search-match-${index}`}
                    role="option"
                    aria-selected={index === active() ? 'true' : 'false'}
                    data-match-index={index}
                    class={`flex h-6 cursor-pointer items-center gap-2 px-2 text-xs ${
                      index === active() ? 'bg-accent text-foreground' : 'hover:bg-accent/60'
                    }`}
                    onMouseMove={() => setActive(index)}
                    onClick={() => open(index)}
                  >
                    <span class="w-8 flex-none text-right font-mono text-[11px] text-muted-foreground">
                      {match.line}
                    </span>
                    <span class="min-w-0 truncate font-mono text-[11px]">
                      <MatchText text={match.text.trim()} query={store.searchQuery} />
                    </span>
                  </div>
                )}
              </For>
            </section>
          )}
        </For>
        <Show when={!store.searching && total() === 0 && store.searchQuery.trim()}>
          <p class="px-3 py-2 text-xs text-muted-foreground">No matches for “{store.searchQuery}”.</p>
        </Show>
      </div>
    </div>
  )
}
