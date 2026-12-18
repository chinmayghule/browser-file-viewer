import { createEffect } from 'solid-js'
import { actions, store } from './state/store'
import { Tabs } from './components/Tabs'
import { Tree } from './components/Tree'
import { StatusBar } from './components/StatusBar'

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
          <pre class="file-view">{activeTab()?.doc ?? ''}</pre>
        </section>
      </div>
      <StatusBar />
    </div>
  )
}
