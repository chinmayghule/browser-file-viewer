import { createEffect, createSignal, For, Show } from 'solid-js'
import { api, store } from '../state/store'
import { ApiError, type BrowseListing } from '../lib/api'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { Input } from './ui/input'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Where the picker starts; the server's home directory when empty. */
  initialPath?: string
  /** Opens the folder. Resolves true on success, false to keep the dialog open. */
  onOpen: (path: string) => Promise<boolean>
}

type Crumb = { name: string; path: string }

/** '/home/me/proj' -> [{ '/', '/' }, { home, '/home' }, ...]: every prefix is clickable. */
function crumbs(path: string): Crumb[] {
  const parts = path.split('/').filter(Boolean)
  const list: Crumb[] = [{ name: '/', path: '/' }]
  let acc = ''
  for (const part of parts) {
    acc += `/${part}`
    list.push({ name: part, path: acc })
  }
  return list
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'Permission denied for this folder.'
    if (err.status === 404) return 'This folder no longer exists.'
    if (err.status === 400) return 'That path is not a folder.'
    return `Could not list this folder (${err.status}).`
  }
  return `Could not list this folder: ${(err as Error).message}`
}

// Inline SVG icons from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors.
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

function ParentIcon() {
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
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  )
}

const ROW =
  'flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none'

/** Folder picker: browses the machine's directories through the server's /api/browse. */
export function FolderPicker(props: Props) {
  const [listing, setListing] = createSignal<BrowseListing | null>(null)
  const [draft, setDraft] = createSignal('')
  const [loading, setLoading] = createSignal(false)
  const [opening, setOpening] = createSignal(false)
  const [error, setError] = createSignal('')
  let request = 0

  const load = async (path?: string) => {
    const id = ++request
    setLoading(true)
    setError('')
    try {
      const next = await api.browse(path)
      if (id !== request) return
      setListing(next)
      // A slow initial listing must not overwrite a path the user is typing.
      if (path || !draft()) setDraft(next.path)
    } catch (err) {
      if (id !== request) return
      setError(describeError(err))
    } finally {
      if (id === request) setLoading(false)
    }
  }

  // Every open starts from the initial folder; browsing resets it each time.
  createEffect(
    () => props.open,
    (open) => {
      if (open) void load(props.initialPath)
    },
  )

  const jump = () => {
    const path = draft().trim()
    if (path) void load(path)
  }

  const openCurrent = async () => {
    const path = listing()?.path
    if (!path) return
    setOpening(true)
    setError('')
    try {
      if (await props.onOpen(path)) props.onOpenChange(false)
      else setError(store.status || 'Could not open this folder.')
    } finally {
      setOpening(false)
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Open folder</DialogTitle>
          <DialogDescription>Browse this machine for the folder to edit. Nothing is uploaded.</DialogDescription>
        </DialogHeader>

        <div class="grid gap-2">
          <form
            class="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              jump()
            }}
          >
            <Input
              aria-label="Folder path"
              class="font-mono text-xs"
              value={draft()}
              spellcheck={false}
              autocomplete="off"
              onValueChange={(value) => setDraft(value)}
            />
            <Button type="submit" variant="outline" size="sm">
              Go
            </Button>
          </form>

          <nav
            aria-label="Current folder"
            class="flex items-center gap-0.5 overflow-x-auto font-mono text-xs whitespace-nowrap text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <For each={crumbs(listing()?.path ?? '')}>
              {(crumb, index) => (
                <>
                  <Show when={index() > 0}>
                    <span aria-hidden="true" class="text-border">
                      /
                    </span>
                  </Show>
                  <button
                    type="button"
                    class="cursor-pointer rounded-sm px-1 py-0.5 hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                    aria-current={crumb.path === listing()?.path ? 'location' : undefined}
                    onClick={() => void load(crumb.path)}
                  >
                    {crumb.name}
                  </button>
                </>
              )}
            </For>
          </nav>

          <div
            class={`max-h-64 min-h-48 overflow-auto rounded-lg border border-border bg-background ${
              loading() ? 'pointer-events-none opacity-60' : ''
            }`}
            aria-busy={loading() ? 'true' : 'false'}
          >
            <Show when={listing() && listing()!.parent !== listing()!.path}>
              <button type="button" class={ROW} onClick={() => void load(listing()!.parent)}>
                <ParentIcon />
                <span class="font-mono">..</span>
              </button>
            </Show>
            <For each={listing()?.dirs ?? []}>
              {(dir) => (
                <button type="button" class={ROW} title={dir.path} onClick={() => void load(dir.path)}>
                  <FolderIcon />
                  <span class="truncate">{dir.name}</span>
                </button>
              )}
            </For>
            <Show when={!loading() && listing() && listing()!.dirs.length === 0}>
              <p class="px-3 py-2 text-xs text-muted-foreground">No subfolders.</p>
            </Show>
            <Show when={loading()}>
              <p class="px-3 py-2 text-xs text-muted-foreground">Loading…</p>
            </Show>
          </div>

          <Show when={error()}>
            <div
              role="alert"
              class="flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
            >
              <span>{error()}</span>
              <button
                type="button"
                class="flex-none cursor-pointer rounded-sm px-1 underline underline-offset-2 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => void load(listing()?.path)}
              >
                Retry
              </button>
            </div>
          </Show>
        </div>

        <DialogFooter class="bg-accent/50">
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!listing() || loading() || opening()} onClick={() => void openCurrent()}>
            {opening() ? 'Opening…' : 'Open this folder'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
