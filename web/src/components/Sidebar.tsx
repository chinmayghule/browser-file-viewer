import { createSignal, Show } from 'solid-js'
import { actions, store } from '../state/store'
import { narrow } from '../lib/media'
import { formatShortcut } from '../lib/shortcuts'
import { Search } from './Search'
import { SearchResults } from './SearchResults'
import { Tree } from './Tree'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'

// Inline SVG icons from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors.
function RefreshIcon() {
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
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </svg>
  )
}

function SettingsIcon() {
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
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function PanelIcon() {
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
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d={store.settings.sidebarSide === 'right' ? 'M15 3v18' : 'M9 3v18'} />
    </svg>
  )
}

function HomeIcon() {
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
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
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

const ICON_BUTTON =
  'grid size-6 flex-none cursor-pointer place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50'

/** The project name: the basename of the served root, '/' for the filesystem root. */
function projectName(): string {
  const root = store.rootPath
  if (!root) return 'Project'
  const base = root.split('/').filter(Boolean).pop()
  return base ?? '/'
}

/** Sidebar chrome: project header with reload and settings, search + tree, collapse footer. */
export function Sidebar() {
  const [confirmClose, setConfirmClose] = createSignal(false)

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <header class="flex h-9 flex-none items-center gap-0.5 border-b border-border pl-3 pr-1.5">
        <span class="min-w-0 flex-1 truncate text-xs font-semibold" title={store.rootPath || 'Project root'}>
          {projectName()}
        </span>
        <button
          type="button"
          class={ICON_BUTTON}
          aria-label="Home"
          aria-pressed={store.homeOpen ? 'true' : 'false'}
          title="Home"
          onClick={() => actions.toggleHome()}
        >
          <HomeIcon />
        </button>
        <button
          type="button"
          class={ICON_BUTTON}
          aria-label="Reload project"
          title="Reload project"
          disabled={!store.rootPath}
          onClick={() => void actions.reloadProject()}
        >
          <RefreshIcon />
        </button>
        <button
          type="button"
          class={ICON_BUTTON}
          aria-label="Close project"
          title="Close project"
          disabled={!store.rootPath}
          onClick={() => setConfirmClose(true)}
        >
          <CloseIcon />
        </button>
        <button
          type="button"
          class={ICON_BUTTON}
          aria-label="Open settings"
          title={`Settings (${formatShortcut(store.settings.shortcuts.settings)})`}
          onClick={() => actions.toggleSettings(true)}
        >
          <SettingsIcon />
        </button>
      </header>

      <Search />
      <Show when={store.searchQuery.trim()} fallback={<Tree />}>
        <SearchResults />
      </Show>

      <footer class="flex h-8 flex-none items-center justify-between border-t border-border px-1.5">
        <button
          type="button"
          class="flex h-6 cursor-pointer items-center gap-1.5 rounded-sm px-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label={narrow() ? 'Close sidebar' : 'Hide sidebar'}
          title={`${narrow() ? 'Close sidebar' : 'Hide sidebar'} (${formatShortcut(store.settings.shortcuts.sidebar)})`}
          onClick={() => actions.toggleSidebar()}
        >
          <PanelIcon />
          {narrow() ? 'Close sidebar' : 'Hide sidebar'}
        </button>
        <span class="pr-1 font-mono text-[11px] text-muted-foreground" aria-hidden="true">
          {formatShortcut(store.settings.shortcuts.sidebar)}
        </span>
      </footer>

      <Dialog open={confirmClose()} onOpenChange={setConfirmClose}>
        <DialogContent class="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Close project?</DialogTitle>
            <DialogDescription>
              {projectName()} closes; its open tabs are remembered and come back when you reopen it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmClose(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setConfirmClose(false)
                void actions.closeProject()
              }}
            >
              Close project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
