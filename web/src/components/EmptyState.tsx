import { For } from 'solid-js'
import { store } from '../state/store'
import { formatShortcut, type ShortcutAction } from '../lib/shortcuts'

// Inline SVG icon from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors.
function FileSearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-10 text-muted-foreground/70"
      aria-hidden="true"
    >
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M4.268 21a2 2 0 0 0 1.727 1H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3" />
      <path d="m9 18-1.5-1.5" />
      <circle cx="7" cy="14" r="3" />
    </svg>
  )
}

const HINTS: { action: ShortcutAction; label: string }[] = [
  { action: 'quickOpen', label: 'quick open' },
  { action: 'search', label: 'search' },
  { action: 'sidebar', label: 'sidebar' },
  { action: 'settings', label: 'settings' },
]

/** The viewer's no-file placeholder: what to do next, with the live key bindings. */
export function EmptyState() {
  return (
    <div class="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
      <FileSearchIcon />
      <h2 class="mt-2 text-lg font-semibold text-foreground">No file open</h2>
      <p class="text-[13px]">Open a folder, then pick a file from the sidebar.</p>
      <p class="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs">
        <For each={HINTS}>
          {(hint) => (
            <span class="flex items-center gap-1">
              <kbd class="rounded border border-border bg-accent px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {formatShortcut(store.settings.shortcuts[hint.action])}
              </kbd>
              {hint.label}
            </span>
          )}
        </For>
      </p>
    </div>
  )
}
