import { createEffect } from 'solid-js'
import { actions, isMarkdown, store } from './state/store'
import { Tabs } from './components/Tabs'
import { Tree } from './components/Tree'
import { StatusBar } from './components/StatusBar'
import { Editor } from './components/Editor'
import { MarkdownPreview } from './components/MarkdownPreview'
import { Search } from './components/Search'
import { Show } from 'solid-js'

export default function App() {
  createEffect(
    () => true,
    () => {
      void actions.loadDir('')
      void actions.loadInfo().then(() => actions.restoreSession())
      const onKey = (e: KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
          e.preventDefault()
          document.querySelector<HTMLInputElement>('.search-input')?.focus()
        }
      }
      window.addEventListener('keydown', onKey)
      const stop = actions.watch()
      return () => {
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

  const activeTab = () => store.tabs.find((t) => t.path === store.active)

  return (
    <div class="app">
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
    </div>
  )
}
