import { For, Show } from 'solid-js'
import { actions, store } from '../state/store'
import type { Entry } from '../lib/api'

function Row(props: { entry: Entry; depth: number }) {
  const isDir = () => props.entry.dir
  const expanded = () => !!store.expanded[props.entry.path]
  return (
    <>
      <div
        class={`tree-row${store.active === props.entry.path ? ' active' : ''}`}
        style={{ 'padding-left': `${8 + props.depth * 12}px` }}
        role="treeitem"
        aria-expanded={isDir() ? (expanded() ? 'true' : 'false') : undefined}
        onClick={() => void (isDir() ? actions.toggleDir(props.entry.path) : actions.openFile(props.entry.path))}
      >
        <span class="chev">{isDir() ? (expanded() ? '\u25be' : '\u25b8') : ''}</span>
        <span class={isDir() ? 'tree-dir' : 'tree-file'}>{props.entry.name}</span>
      </div>
      <Show when={isDir() && expanded()}>
        <For each={store.entries[props.entry.path] ?? []}>
          {(child) => <Row entry={child} depth={props.depth + 1} />}
        </For>
      </Show>
    </>
  )
}

export function Tree() {
  return (
    <div class="tree" role="tree">
      <For each={store.entries[''] ?? []}>{(entry) => <Row entry={entry} depth={0} />}</For>
    </div>
  )
}
