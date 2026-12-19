import { createEffect, createSignal, Show } from 'solid-js'
import { actions, previewKind, store } from './state/store'
import { Tabs } from './components/Tabs'
import { Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { Editor } from './components/Editor'
import { MarkdownPreview } from './components/MarkdownPreview'
import { ImagePreview } from './components/ImagePreview'
import { ViewerHeader } from './components/ViewerHeader'
import { EmptyState } from './components/EmptyState'
import { Settings } from './components/Settings'
import { Home } from './components/Home'
import { QuickOpen } from './components/QuickOpen'
import { Spotlight } from './components/Spotlight'
import { NewFileDialog } from './components/NewFileDialog'
import { APP_ZOOM, DEFAULT_FILE_ZOOM, FILE_ZOOM, SIDEBAR_WIDTH } from './lib/constants'
import { narrow } from './lib/media'
import { matchesShortcut, SAVE_ALIAS, type ShortcutAction } from './lib/shortcuts'

/** True while focus is in a field or the editor: app zoom must not fire there. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

export default function App() {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const [schemeDark, setSchemeDark] = createSignal(media.matches)
  /** True while the sidebar edge is dragged: the width must not animate then. */
  const [resizing, setResizing] = createSignal(false)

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
        if (e.key === 'Escape' && store.drawerOpen) {
          actions.closeDrawer()
          return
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
        if (hit('quickOpen')) {
          actions.toggleQuickOpen()
          return
        }
        if (hit('spotlight')) {
          actions.toggleSpotlight()
          return
        }
        if (hit('newFile')) {
          actions.toggleNewFile()
          return
        }
        if (hit('reopenTab')) {
          void actions.reopenClosedTab()
          return
        }
        // Ctrl+S stays a save alias whatever the rebindable map says. The
        // editor's own keymap handles it first and marks the event handled.
        if (!e.defaultPrevented && (hit('save') || matchesShortcut(e, SAVE_ALIAS))) {
          e.preventDefault()
          if (store.active) void actions.save(store.active)
          return
        }
        if (hit('search')) {
          actions.focusSearch()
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
      // Cursor and scroll changes do not retrigger the session effect: flush
      // them once when the page goes away, so a reload reopens at the caret.
      const onPageHide = () => actions.persistSession()
      window.addEventListener('pagehide', onPageHide)
      const stop = actions.watch()
      return () => {
        media.removeEventListener('change', onScheme)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('pagehide', onPageHide)
        stop()
      }
    },
  )

  // A drawer left open when the window grows is redundant: the docked sidebar
  // takes over at md, so drop it as soon as the viewport is wide again.
  createEffect(
    () => narrow(),
    (isNarrow) => {
      if (!isNarrow) actions.closeDrawer()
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
        store.settings.wordWrap,
        store.settings.sidebarSide,
        store.settings.motion,
        schemeDark(),
      ] as const,
    () => {
      const settings = store.settings
      const root = document.documentElement
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && schemeDark())
      root.classList.toggle('dark', dark)
      root.style.colorScheme = dark ? 'dark' : 'light'
      root.dataset.motion = settings.motion
      root.style.setProperty('--editor-font', `${settings.fontSize}px`)
      root.style.setProperty('--sidebar-width', `${settings.sidebarWidth}px`)
      const app = document.getElementById('root')
      if (app) app.style.zoom = String(settings.zoom)
      actions.persistSettings()
    },
  )

  const activeTab = () => store.tabs.find((t) => t.path === store.active)
  const sidebarRight = () => store.settings.sidebarSide === 'right'
  // Under md the shell is a single column and the sidebar becomes a drawer;
  // from md up the two-column grid follows the sidebar side and open state.
  const columns = () => {
    if (sidebarRight()) return store.sidebarOpen ? 'md:grid-cols-[1fr_var(--sidebar-width)]' : 'md:grid-cols-[1fr_0px]'
    return store.sidebarOpen ? 'md:grid-cols-[var(--sidebar-width)_1fr]' : 'md:grid-cols-[0px_1fr]'
  }

  /** Drag the sidebar edge to resize it; the width persists in settings. */
  const startResize = (e: PointerEvent) => {
    e.preventDefault()
    setResizing(true)
    const startX = e.clientX
    const startWidth = store.settings.sidebarWidth
    const move = (ev: PointerEvent) => {
      const dx = sidebarRight() ? startX - ev.clientX : ev.clientX - startX
      actions.setSetting('sidebarWidth', Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, Math.round(startWidth + dx))))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setResizing(false)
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
            <div
              class={`app-shell grid h-full grid-cols-1 grid-rows-[1fr_auto] bg-background text-foreground ${columns()} ${
                resizing() ? 'resizing' : ''
              }`}
            >
              <Show when={store.drawerOpen}>
                <div
                  class="fixed inset-0 z-30 bg-[var(--drawer-scrim)] md:hidden"
                  onClick={() => actions.closeDrawer()}
                  aria-hidden="true"
                />
              </Show>
              {/* Never `hidden` on desktop: the grid track animates to 0 and the pane
                  clips its fixed-width content, so opening and closing are smooth. */}
              <aside
                class={`sidebar-pane relative flex min-h-0 min-w-0 flex-col border-border bg-sidebar max-md:fixed max-md:inset-y-0 max-md:z-40 max-md:w-[var(--drawer-width)] max-md:shadow-xl md:row-span-2 ${
                  store.drawerOpen ? 'max-md:flex' : 'max-md:hidden'
                } ${store.sidebarOpen ? 'md:flex' : 'md:hidden'} ${
                  sidebarRight()
                    ? 'border-l max-md:right-0 md:col-start-2'
                    : 'border-r max-md:left-0 md:col-start-1'
                }`}
                data-closed={store.sidebarOpen ? undefined : true}
                inert={!store.sidebarOpen}
              >
                <div class="sidebar-pane-inner flex min-h-0 flex-col">
                  <Sidebar />
                </div>
                <div
                  class={`absolute inset-y-0 z-10 w-1.5 cursor-col-resize hover:bg-[var(--highlight)]/40 max-md:hidden ${
                    sidebarRight() ? '-left-1' : '-right-1'
                  }`}
                  onPointerDown={startResize}
                  aria-hidden="true"
                />
              </aside>
              <div
                class={`row-start-1 flex min-h-0 min-w-0 flex-col max-md:col-start-1 ${
                  sidebarRight() ? 'md:col-start-1' : 'md:col-start-2'
                }`}
              >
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
                          {(tab) => {
                            const kind = () => (tab().mode === 'preview' ? previewKind(tab().path) : null)
                            return (
                              <Show
                                when={kind()}
                                fallback={
                                  <Editor
                                    path={tab().path}
                                    doc={tab().doc}
                                    openTabs={store.tabs.map((t) => t.path)}
                                    zoom={tab().zoom}
                                    onChange={actions.setDoc}
                                    onSave={(p) => void actions.save(p)}
                                    onCursor={(line, col) => actions.setCursor(line, col)}
                                    onScroll={(p, scroll) => actions.setScroll(p, scroll)}
                                  />
                                }
                              >
                                <Show
                                  when={kind() === 'markdown'}
                                  fallback={<ImagePreview path={tab().path} zoom={tab().zoom} />}
                                >
                                  <MarkdownPreview doc={tab().doc} zoom={tab().zoom} />
                                </Show>
                              </Show>
                            )
                          }}
                        </Show>
                      </section>
                    </>
                  }
                >
                  <Home />
                </Show>
              </div>
              <div class={`row-start-2 max-md:col-start-1 ${sidebarRight() ? 'md:col-start-1' : 'md:col-start-2'}`}>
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
      <QuickOpen />
      <Spotlight />
      <NewFileDialog />
    </>
  )
}
