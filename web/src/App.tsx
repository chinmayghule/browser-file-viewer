import { createEffect } from 'solid-js'
import { actions, store } from './state/store'
import { Tabs } from './components/Tabs'
import { Tree } from './components/Tree'
import { StatusBar } from './components/StatusBar'
import { Editor } from './components/Editor'
import { Show } from 'solid-js'

export default function App() {
  createEffect(
    () => true,
    () => {
      void actions.loadDir('')
      return actions.watch() // cleanup on dispose
    },
  )

  const activeTab = () => store.tabs.find((t) => t.path === store.active)

  return (
    <div class="app">
      <aside class="sidebar">
        <Tree />
      </aside>
      <div class="work">
        <Tabs />
        <section class="pane">
          <Show when={activeTab()} fallback={<div class="empty-pane">Open a file from the tree</div>}>
            {(tab) => (
              <Editor
                path={tab().path}
                doc={tab().doc}
                onChange={actions.setDoc}
                onSave={(p) => void actions.save(p)}
              />
            )}
          </Show>
        </section>
      </div>
      <StatusBar />
    </div>
  )
}
