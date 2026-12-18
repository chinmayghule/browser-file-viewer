import { createEffect, createSignal, Show } from 'solid-js'
import { actions, isMarkdown, store } from './state/store'
import { Tabs } from './components/Tabs'
import { Tree } from './components/Tree'
import { StatusBar } from './components/StatusBar'
import { Editor } from './components/Editor'
import { MarkdownPreview } from './components/MarkdownPreview'
import { Search } from './components/Search'
import { Settings } from './components/Settings'

export default function App() {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const [schemeDark, setSchemeDark] = createSignal(media.matches)

  createEffect(
    () => true,
    () => {
      void actions.loadDir('')
      void actions.loadInfo().then(() => actions.restoreSession())
      const onScheme = (e: MediaQueryListEvent) => setSchemeDark(e.matches)
      media.addEventListener('change', onScheme)
      const onKey = (e: KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
          e.preventDefault()
          document.querySelector<HTMLInputElement>('.search-input')?.focus()
        }
        if ((e.ctrlKey || e.metaKey) && e.key === ',') {
          e.preventDefault()
          actions.toggleSettings()
        }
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
      document.body.style.fontFamily =
        settings.fontFamily === 'inter'
          ? "'Inter Variable', ui-sans-serif, system-ui, sans-serif"
          : 'system-ui, sans-serif'
      const app = document.getElementById('root')
      if (app) app.style.zoom = String(settings.zoom)
      actions.persistSettings()
    },
  )

  const activeTab = () => store.tabs.find((t) => t.path === store.active)

  return (
    <div class={`app${store.settings.sidebarSide === 'right' ? ' sidebar-right' : ''}`}>
      <aside class="sidebar">
        <Search />
        <Tree />
      </aside>
      <div class="work">
        <Tabs />
        <Show when={activeTab()?.changedOnDisk}>
          <div class="banner" role="alert">
            <span>This file changed on disk while you were editing it.</span>
            <button class="banner-btn" onClick={() => void actions.reloadTab(store.active!)}>
              Reload from disk
            </button>
            <button class="banner-btn" onClick={() => actions.dismissChangedOnDisk(store.active!)}>
              Keep my version
            </button>
          </div>
        </Show>
        <section class="pane">
          <Show when={activeTab()} fallback={<div class="empty-pane">Open a file from the tree</div>}>
            {(tab) => (
              <Show when={tab().mode === 'preview' && isMarkdown(tab().path)} fallback={
                <Editor
                  path={tab().path}
                  doc={tab().doc}
                  openTabs={store.tabs.map((t) => t.path)}
                  onChange={actions.setDoc}
                  onSave={(p) => void actions.save(p)}
                />
              }>
                <MarkdownPreview doc={tab().doc} />
              </Show>
            )}
          </Show>
        </section>
      </div>
      <StatusBar />
      <Settings />
    </div>
  )
}
