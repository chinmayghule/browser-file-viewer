import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { actions, store } from '../state/store'
import type { Entry } from '../lib/api'

const ROW_HEIGHT = 24
const OVERSCAN = 10

type Row = { entry: Entry; depth: number }

function visibleRows(entries: Record<string, Entry[]>, expanded: Record<string, boolean>): Row[] {
  const rows: Row[] = []
  const walk = (path: string, depth: number) => {
    for (const entry of entries[path] ?? []) {
      rows.push({ entry, depth })
      if (entry.dir && expanded[entry.path]) walk(entry.path, depth + 1)
    }
  }
  walk('', 0)
  return rows
}

function Row(props: { row: Row }) {
  const entry = () => props.row.entry
  const isDir = () => entry().dir
  const expanded = () => !!store.expanded[entry().path]
  return (
    <div
      class={`flex items-center gap-1 h-6 px-1.5 mx-1 rounded-sm cursor-pointer select-none whitespace-nowrap overflow-hidden hover:bg-accent${store.active === entry().path ? ' bg-secondary' : ''}`}
      style={{ 'padding-left': `${8 + props.row.depth * 12}px` }}
      role="treeitem"
      aria-expanded={isDir() ? (expanded() ? 'true' : 'false') : undefined}
      onClick={() => void (isDir() ? actions.toggleDir(entry().path) : actions.openFile(entry().path))}
    >
      <span class="flex-none w-3 inline-block text-center text-muted-foreground">
        {isDir() ? (expanded() ? '\u25be' : '\u25b8') : ''}
      </span>
      <span class={isDir() ? 'text-[var(--dir)]' : undefined}>{entry().name}</span>
    </div>
  )
}

/** Fixed-row-height windowed tree: only the visible slice is rendered. */
export function Tree() {
  let container: HTMLDivElement | undefined
  const [scrollTop, setScrollTop] = createSignal(0)
  const [height, setHeight] = createSignal(600)

  const rows = createMemo(() => visibleRows(store.entries, store.expanded))
  const start = () => Math.max(0, Math.floor(scrollTop() / ROW_HEIGHT) - OVERSCAN)
  const end = () => Math.min(rows().length, Math.ceil((scrollTop() + height()) / ROW_HEIGHT) + OVERSCAN)

  createEffect(
    () => true,
    () => {
      if (!container) return
      const ro = new ResizeObserver(() => setHeight(container!.clientHeight))
      ro.observe(container)
      return () => ro.disconnect()
    },
  )

  return (
    <div
      class="flex-1 overflow-auto min-h-0"
      role="tree"
      ref={container}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: `${rows().length * ROW_HEIGHT}px`, position: 'relative' }}>
        <div style={{ position: 'absolute', top: `${start() * ROW_HEIGHT}px`, left: '0', right: '0' }}>
          <For each={rows().slice(start(), end())}>{(row) => <Row row={row} />}</For>
        </div>
      </div>
      <Show when={rows().length === 0}>
        <div class="p-2 text-muted-foreground">empty project</div>
      </Show>
    </div>
  )
}
