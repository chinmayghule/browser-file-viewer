import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { highlightSegments } from '../lib/fuzzy'

/** One selectable row in a palette list. */
export type PaletteRow = {
  /** Stable key, unique within the list. */
  id: string
  label: string
  /** Matched character indices into label. */
  positions?: number[]
  /** Right-aligned secondary text: a parent directory or a shortcut. */
  hint?: string
  hintPositions?: number[]
  icon?: JSX.Element
  run: () => void
}

type Props = {
  open: boolean
  /** Accessible name of the dialog. */
  label: string
  placeholder: string
  /** Rows for the current query; called only while open. */
  rows: (query: string) => PaletteRow[]
  footer?: (query: string, count: number) => JSX.Element | string
  empty?: (query: string) => string
  /** Fired each time the palette opens, before the first query. */
  onOpen?: () => void
  onClose: () => void
}

/** Matched characters, bold and highlighted like VS Code's quick input. */
function Matched(props: { text: string; positions?: number[]; offset?: number }) {
  return (
    <For each={highlightSegments(props.text, props.positions ?? [], props.offset ?? 0)}>
      {(segment) => <span class={segment.hit ? 'font-semibold text-[var(--highlight)]' : ''}>{segment.text}</span>}
    </For>
  )
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-4 shrink-0 text-muted-foreground"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

/**
 * The shared VS Code-like quick input shell: a top-centered overlay with one
 * input, a keyboard-navigable listbox and a footer. Quick open and Spotlight
 * differ only in the rows they supply.
 */
export function Palette(props: Props) {
  let list: HTMLDivElement | undefined
  const [query, setQuery] = createSignal('')
  const [active, setActive] = createSignal(0)

  const rows = createMemo(() => props.rows(query()))

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return
      setQuery('')
      setActive(0)
      props.onOpen?.()
    },
  )

  // A shrinking list must never leave the selection past the end.
  createEffect(
    () => (props.open ? rows().length : -1),
    (length) => {
      if (length < 0) return
      if (active() >= length) setActive(Math.max(0, length - 1))
    },
  )

  createEffect(
    () => (props.open ? active() : -1),
    (index) => {
      if (index < 0) return
      list?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
    },
  )

  const move = (delta: number) => {
    const length = rows().length
    if (!length) return
    setActive((index) => Math.max(0, Math.min(length - 1, index + delta)))
  }

  const accept = (row?: PaletteRow) => {
    if (!row) return
    props.onClose()
    row.run()
  }

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-start justify-center bg-black/20 pt-[12vh]" onPointerDown={props.onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={props.label}
          class="w-[min(680px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-2xl"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div class="flex items-center gap-2 border-b border-border px-3">
            <SearchIcon />
            <input
              ref={(el) => queueMicrotask(() => el.focus())}
              class="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              placeholder={props.placeholder}
              aria-label={props.placeholder}
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-autocomplete="list"
              aria-activedescendant={rows().length ? `palette-option-${active()}` : undefined}
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value)
                setActive(0)
              }}
              onKeyDown={(e) => {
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
                  accept(rows()[active()])
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  props.onClose()
                } else if (e.key === 'Tab') {
                  e.preventDefault()
                }
              }}
            />
            <kbd class="rounded border border-border bg-accent px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              esc
            </kbd>
          </div>

          <div
            id="palette-list"
            role="listbox"
            aria-label={props.label}
            class="max-h-[50vh] overflow-y-auto p-1"
            ref={list}
            onPointerDown={(e) => e.preventDefault()}
          >
            <For each={rows()}>
              {(row, index) => (
                <div
                  id={`palette-option-${index()}`}
                  role="option"
                  aria-selected={index() === active() ? 'true' : 'false'}
                  data-index={index()}
                  class={`flex h-7 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-xs ${
                    index() === active() ? 'bg-accent text-foreground' : 'text-foreground/90'
                  }`}
                  onMouseMove={() => setActive(index())}
                  onClick={() => accept(row)}
                >
                  {row.icon}
                  <span class="min-w-0 truncate">
                    <Matched text={row.label} positions={row.positions} />
                  </span>
                  <Show when={row.hint}>
                    <span class="ml-auto min-w-0 truncate pl-2 font-mono text-[11px] text-muted-foreground">
                      <Matched text={row.hint!} positions={row.hintPositions} />
                    </span>
                  </Show>
                </div>
              )}
            </For>
            <Show when={rows().length === 0}>
              <div class="px-3 py-6 text-center text-xs text-muted-foreground">
                {props.empty?.(query()) ?? 'No matches.'}
              </div>
            </Show>
          </div>

          <footer class="flex items-center justify-between border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
            <span>{props.footer?.(query(), rows().length)}</span>
            <span aria-hidden="true">↑↓ navigate · ↵ open · esc close</span>
          </footer>
        </div>
      </div>
    </Show>
  )
}
