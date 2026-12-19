import { createSignal, For, Show } from 'solid-js'
import { actions, store } from '../state/store'
import { Button } from './ui/button'
import { FolderPicker } from './FolderPicker'

// Inline SVG icons from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors.
function BrandMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-7"
      aria-hidden="true"
    >
      <path d="M4 4h5l2 3h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
      <path d="m10 12-2 2 2 2" />
      <path d="m14 12 2 2-2 2" />
    </svg>
  )
}

function OpenFolderIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-4"
      aria-hidden="true"
    >
      <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
    </svg>
  )
}

function FolderIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-4 shrink-0 text-[var(--dir)]"
      aria-hidden="true"
    >
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-3.5"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

const MINUTE = 60
const HOUR = MINUTE * 60
const DAY = HOUR * 24
const MONTH = DAY * 30
const YEAR = DAY * 365

/** Compact relative time for the recents list: "just now", "5 min ago", "3 d ago". */
function relativeTime(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 45) return 'just now'
  const units: [number, string][] = [
    [YEAR, 'y'],
    [MONTH, 'mo'],
    [DAY, 'd'],
    [HOUR, 'h'],
    [MINUTE, 'min'],
  ]
  for (const [size, label] of units) {
    if (seconds >= size) return `${Math.round(seconds / size)} ${label} ago`
  }
  return 'just now'
}

/**
 * The launch screen: brand, an open-folder button, recent folders and a hint.
 * Shown full-screen before a root is open and over the editor from the sidebar
 * header's home button.
 */
export function Home() {
  const [pickerOpen, setPickerOpen] = createSignal(false)
  const [error, setError] = createSignal('')

  const openRecent = async (path: string) => {
    setError('')
    if (!(await actions.switchRoot(path))) setError(store.status)
  }

  const openFolder = async (path: string): Promise<boolean> => {
    setError('')
    if (await actions.switchRoot(path)) return true
    setError(store.status)
    return false
  }

  return (
    <div class="flex h-full min-h-0 flex-1 flex-col overflow-auto bg-background">
      <div class="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-8 sm:gap-8 sm:px-6 sm:py-12">
        <header class="flex flex-col items-center gap-4 text-center">
          <div class="grid size-14 place-items-center rounded-2xl border border-border bg-sidebar text-foreground shadow-sm">
            <BrandMark />
          </div>
          <div class="grid gap-1">
            <h1 class="text-2xl font-semibold tracking-tight">bfv</h1>
            <p class="text-sm text-muted-foreground">A local code editor. Pick a folder to start.</p>
          </div>
          <Button size="lg" class="mt-1" onClick={() => setPickerOpen(true)}>
            <OpenFolderIcon />
            Open folder
          </Button>
        </header>

        <section aria-labelledby="recents-heading" class="grid gap-2">
          <h2 id="recents-heading" class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Recent folders
          </h2>
          <Show
            when={store.recents.length > 0}
            fallback={
              <p class="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                No folders yet. Open one and it shows up here.
              </p>
            }
          >
            <ul class="grid gap-1">
              <For each={store.recents}>
                {(recent) => (
                  <li class="group flex items-center gap-2 rounded-lg border border-transparent pr-1.5 hover:border-border hover:bg-accent/50">
                    <button
                      type="button"
                      class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                      title={recent.path}
                      onClick={() => void openRecent(recent.path)}
                    >
                      <FolderIcon />
                      <span class="grid min-w-0">
                        <span class="truncate text-sm font-medium">{recent.name}</span>
                        <span class="truncate font-mono text-[11px] text-muted-foreground">{recent.path}</span>
                      </span>
                    </button>
                    <span class="flex-none text-[11px] text-muted-foreground">{relativeTime(recent.at)}</span>
                    <button
                      type="button"
                      class="grid size-6 flex-none cursor-pointer place-items-center rounded-sm text-muted-foreground opacity-0 hover:bg-border hover:text-foreground focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none group-hover:opacity-100"
                      aria-label={`Forget ${recent.path}`}
                      title="Forget this folder"
                      onClick={() => actions.forgetRecent(recent.path)}
                    >
                      <CloseIcon />
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={error()}>
            <p role="alert" class="text-xs text-destructive">
              {error()}
            </p>
          </Show>
        </section>

        <footer class="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-xs text-muted-foreground">
          <span>Everything stays on this machine - no uploads, no telemetry.</span>
          <Show when={store.rootPath}>
            <button
              type="button"
              class="cursor-pointer rounded-sm px-1 underline underline-offset-2 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => actions.toggleHome(false)}
            >
              Back to the editor
            </button>
          </Show>
        </footer>
      </div>

      <FolderPicker
        open={pickerOpen()}
        onOpenChange={setPickerOpen}
        initialPath={store.rootPath || undefined}
        onOpen={openFolder}
      />
    </div>
  )
}
