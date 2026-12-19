import { createEffect, createSignal, Show } from 'solid-js'
import { actions, isMarkdown, store } from './state/store'
import { Tabs } from './components/Tabs'
import { Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { Editor } from './components/Editor'
import { MarkdownPreview } from './components/MarkdownPreview'
import { ViewerHeader } from './components/ViewerHeader'
import { EmptyState } from './components/EmptyState'
import { Settings } from './components/Settings'
import { Home } from './components/Home'
import { APP_ZOOM, DEFAULT_FILE_ZOOM, FILE_ZOOM, FONT_STACKS, SIDEBAR_WIDTH } from './lib/constants'
import { matchesShortcut, type ShortcutAction } from './lib/shortcuts'

/** True while focus is in a field or the editor: app zoom must not fire there. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

export default function App() {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const [schemeDark, setSchemeDark] = createSignal(media.matches)

  createEffect(
    () => true,
    () => {
      void actions.boot()
      const onScheme = (e: MediaQueryListEvent) => setSchemeDark(e.matches)
      media.addEventListener('change', onScheme)
      const onKey = (e: KeyboardEvent) => {
        const shortcuts = store.settings.shortcuts
        /** Prevents the browser default when the event hits the binding. */
        const hit = (action: ShortcutAction): boolean => {
          if (!matchesShortcut(e, shortcuts[action])) return false
          e.preventDefault()
          return true
        }
        if (hit('fileZoomIn')) {
          if (store.active) actions.zoomTab(store.active, FILE_ZOOM.step)
          return
        }
        if (hit('fileZoomOut')) {
          if (store.active) actions.zoomTab(store.active, -FILE_ZOOM.step)
          return
        }
        if (hit('fileZoomReset')) {
          if (store.active) actions.setTabZoom(store.active, DEFAULT_FILE_ZOOM)
          return
        }
        if (hit('closeTab')) {
          if (store.active) actions.closeTab(store.active)
          return
        }
        if (hit('search')) {
          document.querySelector<HTMLInputElement>('.search-input')?.focus()
          return
        }
        if (hit('settings')) {
          actions.toggleSettings()
          return
        }
        if (hit('sidebar')) {
          actions.toggleSidebar()
          return
        }
        if (isTypingTarget(e.target)) return
        if (hit('appZoomIn')) {
          actions.bumpAppZoom(APP_ZOOM.step / 100)
          return
        }
        if (hit('appZoomOut')) {
          actions.bumpAppZoom(-APP_ZOOM.step / 100)
          return
        }
        if (hit('appZoomReset')) actions.resetAppZoom()
      }
      window.addEventListener('keydown', onKey)
      const stop = actions.watch()
      return () => {
        media.removeEventListener('change', onScheme)
        window.removeEventListener('keydown', onKey)
        stop()
      }
    },
  )

  // Persist the reopenable session whenever tabs, modes, active file or
  // expanded dirs change. The compute phase only reads, to track them.
  createEffect(
    () =>
      JSON.stringify({
        root: store.rootPath,
        tabs: store.tabs.map((t) => [t.path, t.mode]),
        active: store.active,
        expanded: Object.keys(store.expanded).filter((p) => store.expanded[p]),
      }),
    () => actions.persistSession(),
  )

  // Apply settings to the document and keep them in localStorage. The compute
  // phase lists every field (plus the resolved system scheme) so changes
  // retrigger; the apply phase reads the current values untracked.
  createEffect(
    () =>
      [
        store.settings.theme,
        store.settings.fontSize,
        store.settings.zoom,
        store.settings.sidebarWidth,
        store.settings.fontFamily,
        store.settings.wordWrap,
        store.settings.sidebarSide,
        schemeDark(),
      ] as const,
    () => {
      const settings = store.settings
      const root = document.documentElement
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && schemeDark())
      root.classList.toggle('dark', dark)
      root.style.colorScheme = dark ? 'dark' : 'light'
      root.style.setProperty('--editor-font', `${settings.fontSize}px`)
      root.style.setProperty('--sidebar-width', `${settings.sidebarWidth}px`)
      document.body.style.fontFamily = FONT_STACKS[settings.fontFamily]
      const app = document.getElementById('root')
      if (app) app.style.zoom = String(settings.zoom)
      actions.persistSettings()
    },
  )

  const activeTab = () => store.tabs.find((t) => t.path === store.active)
  const sidebarRight = () => store.settings.sidebarSide === 'right'
  const columns = () => {
    if (sidebarRight()) return store.sidebarOpen ? 'grid-cols-[1fr_var(--sidebar-width)]' : 'grid-cols-[1fr_0px]'
    return store.sidebarOpen ? 'grid-cols-[var(--sidebar-width)_1fr]' : 'grid-cols-[0px_1fr]'
  }

  /** Drag the sidebar edge to resize it; the width persists in settings. */
  const startResize = (e: PointerEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = store.settings.sidebarWidth
    const move = (ev: PointerEvent) => {
      const dx = sidebarRight() ? startX - ev.clientX : ev.clientX - startX
      actions.setSetting('sidebarWidth', Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, Math.round(startWidth + dx))))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <>
      <Show when={store.booted} fallback={<div class="h-full bg-background" aria-busy="true" />}>
        {/* Keyed on the root: a switch remounts the shell, so the editor drops
            its per-tab states and every cached listing goes with it. */}
        <Show keyed when={store.rootPath} fallback={<Home />}>
          {(_root) => (
            <div class={`grid h-full grid-rows-[1fr_auto] bg-background text-foreground ${columns()}`}>
              <aside
                class={`relative row-span-2 flex min-h-0 flex-col bg-sidebar ${store.sidebarOpen ? '' : 'hidden'} ${
                  sidebarRight() ? 'col-start-2 border-l border-border' : 'col-start-1 border-r border-border'
                }`}
              >
                <Sidebar />
                <div
                  class={`absolute inset-y-0 z-10 w-1.5 cursor-col-resize hover:bg-[var(--highlight)]/40 ${
                    sidebarRight() ? '-left-1' : '-right-1'
                  }`}
                  onPointerDown={startResize}
                  aria-hidden="true"
                />
              </aside>
              <div class={`row-start-1 flex min-h-0 min-w-0 flex-col ${sidebarRight() ? 'col-start-1' : 'col-start-2'}`}>
                <Show
                  when={store.homeOpen}
                  fallback={
                    <>
                      <Tabs />
                      <Show when={activeTab()?.changedOnDisk}>
                        <div
                          class="flex items-center gap-3 border-b border-border bg-[var(--warning-bg)] px-3 py-1.5 text-xs text-[var(--warning-fg)]"
                          role="alert"
                        >
                          <span>This file changed on disk while you were editing it.</span>
                          <button
                            class="cursor-pointer rounded-sm border border-current px-2 py-0.5 text-[11px] hover:bg-[var(--warning-bg-hover)]"
                            onClick={() => void actions.reloadTab(store.active!)}
                          >
                            Reload from disk
                          </button>
                          <button
                            class="cursor-pointer rounded-sm border border-current px-2 py-0.5 text-[11px] hover:bg-[var(--warning-bg-hover)]"
                            onClick={() => actions.dismissChangedOnDisk(store.active!)}
                          >
                            Keep my version
                          </button>
                        </div>
                      </Show>
                      <Show when={activeTab()}>{(tab) => <ViewerHeader tab={tab()} />}</Show>
                      <section class="flex min-h-0 flex-1">
                        <Show when={activeTab()} fallback={<EmptyState />}>
                          {(tab) => (
                            <Show
                              when={tab().mode === 'preview' && isMarkdown(tab().path)}
                              fallback={
                                <Editor
                                  path={tab().path}
                                  doc={tab().doc}
                                  openTabs={store.tabs.map((t) => t.path)}
                                  zoom={tab().zoom}
                                  onChange={actions.setDoc}
                                  onSave={(p) => void actions.save(p)}
                                  onCursor={(line, col) => actions.setCursor(line, col)}
                                />
                              }
                            >
                              <MarkdownPreview doc={tab().doc} zoom={tab().zoom} />
                            </Show>
                          )}
                        </Show>
                      </section>
                    </>
                  }
                >
                  <Home />
                </Show>
              </div>
              <div class={`row-start-2 ${sidebarRight() ? 'col-start-1' : 'col-start-2'}`}>
                <StatusBar />
              </div>
            </div>
          )}
        </Show>
      </Show>
      <Settings />
      <Show when={store.lastDelete}>
        <div
          class="fixed right-4 bottom-10 z-50 flex items-center gap-3 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg"
          role="status"
          aria-live="polite"
        >
          <span class="text-muted-foreground">Moved to trash</span>
          <button
            type="button"
            class="cursor-pointer rounded-sm font-medium underline underline-offset-2 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
            onClick={() => void actions.undoDelete()}
          >
            Undo
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
            aria-label="Dismiss undo"
            onClick={() => actions.dismissUndo()}
          >
            ×
          </button>
        </div>
      </Show>
    </>
  )
}
