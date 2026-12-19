import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { actions, store } from '../state/store'
import type { Entry } from '../lib/api'
import { flattenTree, type TreeRow } from '../lib/tree'
import { FileIcon } from './FileIcon'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'

const ROW_HEIGHT = 24
const OVERSCAN = 10
// A private type keeps tree drags apart from tab drags (plain text).
const PATH_MIME = 'application/x-bfv-path'

type Row = TreeRow

type SelectMode = 'replace' | 'toggle' | 'range'

type PendingMove = { from: string; to: string; rename: boolean }

const parentOf = (path: string) => path.split('/').slice(0, -1).join('')
const baseName = (path: string) => path.split('/').pop() ?? path
const hasPathData = (transfer: DataTransfer | null) => !!transfer && Array.from(transfer.types).includes(PATH_MIME)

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
      class="size-3.5 shrink-0 text-[var(--dir)]"
      aria-hidden="true"
    >
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-3"
      aria-hidden="true"
    >
      <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
      <path d="m15 5 4 4" />
    </svg>
  )
}

type RowProps = {
  row: Row
  active: boolean
  selected: boolean
  tabbable: boolean
  renaming: boolean
  renameValue: string
  dropTarget: boolean
  onActivate: (e: MouseEvent) => void
  onFocus: () => void
  onStartRename: () => void
  onRenameInput: (value: string) => void
  onCommitRename: () => void
  onCancelRename: () => void
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDragLeave: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  onDragEnd: () => void
}

function Row(props: RowProps) {
  const entry = () => props.row.entry
  const isDir = () => entry().dir
  const expanded = () => !!store.expanded[entry().path]
  // One background wins: a drop target, then the multi-selection, then the
  // active file.
  const background = () =>
    props.dropTarget
      ? ' bg-accent ring-1 ring-ring ring-inset'
      : props.selected
        ? ' bg-accent'
        : props.active
          ? ' bg-secondary'
          : ''

  return (
    <div
      class={`group mx-1 flex h-6 cursor-pointer items-center gap-1 overflow-hidden rounded-sm px-1.5 whitespace-nowrap select-none hover:bg-accent focus:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset${background()}`}
      style={{ 'padding-left': `${8 + props.row.depth * 12}px` }}
      role="treeitem"
      aria-expanded={isDir() ? (expanded() ? 'true' : 'false') : undefined}
      aria-selected={props.selected ? 'true' : 'false'}
      tabindex={props.tabbable ? '0' : '-1'}
      data-tree-path={entry().path}
      draggable={props.renaming ? 'false' : 'true'}
      onClick={(e) => props.onActivate(e)}
      onFocus={props.onFocus}
      onDragStart={props.onDragStart}
      onDragOver={props.onDragOver}
      onDragLeave={props.onDragLeave}
      onDrop={props.onDrop}
      onDragEnd={props.onDragEnd}
    >
      <span class="inline-block w-3 flex-none text-center text-muted-foreground">
        {isDir() ? (expanded() ? '\u25be' : '\u25b8') : ''}
      </span>
      <Show when={isDir()} fallback={<FileIcon path={entry().path} class="size-3.5" />}>
        <FolderIcon />
      </Show>

      <Show
        when={props.renaming}
        fallback={<span class="min-w-0 truncate text-xs">{entry().name}</span>}
      >
        <input
          class="h-5 min-w-0 flex-1 rounded-sm border border-input bg-background px-1 text-xs outline-none focus-visible:border-ring"
          aria-label={`Rename ${entry().name}`}
          value={props.renameValue}
          ref={(el) =>
            queueMicrotask(() => {
              el.focus()
              el.select()
            })
          }
          onInput={(e) => props.onRenameInput(e.currentTarget.value)}
          onClick={(e) => e.stopPropagation()}
          onBlur={props.onCancelRename}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') {
              // Without preventDefault the keyup lands on whatever the
              // confirmation dialog focuses and activates it.
              e.preventDefault()
              props.onCommitRename()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              props.onCancelRename()
            }
          }}
        />
      </Show>

      <Show when={!props.renaming}>
        <button
          type="button"
          class="ml-auto hidden size-4 flex-none place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground group-hover:grid focus-visible:grid"
          aria-label={`Rename ${entry().name}`}
          title="Rename (F2)"
          draggable="false"
          onClick={(e) => {
            e.stopPropagation()
            props.onStartRename()
          }}
        >
          <PencilIcon />
        </button>
      </Show>
    </div>
  )
}

/** Fixed-row-height windowed tree with inline rename, drag-and-drop move and keyboard navigation. */
export function Tree() {
  let container: HTMLDivElement | undefined
  let bar: HTMLDivElement | undefined
  const [scrollTop, setScrollTop] = createSignal(0)
  const [height, setHeight] = createSignal(600)
  const [focusedPath, setFocusedPath] = createSignal('')
  const [renaming, setRenaming] = createSignal<string | null>(null)
  const [renameValue, setRenameValue] = createSignal('')
  const [dropTarget, setDropTarget] = createSignal<string | null>(null)
  const [pending, setPending] = createSignal<PendingMove | null>(null)

  // Reuse Row objects for unchanged entries: <For> keys by identity, so an
  // expansion must not remount (and blur) the rows that stayed.
  let previousRows: Row[] = []
  const rows = createMemo(() => {
    const next = flattenTree(store.entries, store.expanded)
    const before = new Map(previousRows.map((r) => [r.entry.path, r]))
    const stable = next.map((r) => {
      const old = before.get(r.entry.path)
      return old && old.entry === r.entry && old.depth === r.depth ? old : r
    })
    previousRows = stable
    return stable
  })
  const selectedSet = createMemo(() => new Set(store.selected))
  const start = () => Math.max(0, Math.floor(scrollTop() / ROW_HEIGHT) - OVERSCAN)
  const end = () => Math.min(rows().length, Math.ceil((scrollTop() + height()) / ROW_HEIGHT) + OVERSCAN)

  // Exactly one row is in the tab order: the last focused one, or the first.
  const tabbable = () => {
    const list = rows()
    return list.some((r) => r.entry.path === focusedPath()) ? focusedPath() : (list[0]?.entry.path ?? '')
  }

  createEffect(
    () => true,
    () => {
      if (!container) return
      const ro = new ResizeObserver(() => setHeight(container!.clientHeight))
      ro.observe(container)
      return () => ro.disconnect()
    },
  )

  // A row that vanished (collapsed dir, moved entry) cannot keep the focus or
  // an open rename: its input unmounts without a blur, so clear it here.
  createEffect(
    () => rows(),
    (list) => {
      if (focusedPath() && !list.some((r) => r.entry.path === focusedPath())) {
        setFocusedPath(list[0]?.entry.path ?? '')
      }
      if (renaming() && !list.some((r) => r.entry.path === renaming())) cancelRename()
    },
  )

  const reveal = (path: string) => {
    const index = rows().findIndex((r) => r.entry.path === path)
    if (index < 0 || !container) return
    const top = index * ROW_HEIGHT
    if (top < container.scrollTop) container.scrollTop = top
    else if (top + ROW_HEIGHT > container.scrollTop + container.clientHeight) {
      container.scrollTop = top + ROW_HEIGHT - container.clientHeight
    }
    setScrollTop(container.scrollTop)
  }

  const focusPath = (path: string) => {
    setFocusedPath(path)
    reveal(path)
    queueMicrotask(() => {
      const el = [...(container?.querySelectorAll<HTMLElement>('[data-tree-path]') ?? [])].find(
        (node) => node.dataset.treePath === path,
      )
      el?.focus()
    })
  }

  // A click anywhere outside the tree (editor, tabs, ...) drops the selection.
  createEffect(
    () => true,
    () => {
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as Node
        if (container?.contains(target) || bar?.contains(target)) return
        if (store.selected.length) actions.clearSelection()
      }
      document.addEventListener('pointerdown', onPointerDown)
      return () => document.removeEventListener('pointerdown', onPointerDown)
    },
  )

  const activate = (entry: Entry, e: MouseEvent) => {
    const mode: SelectMode = e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'replace'
    setFocusedPath(entry.path)
    actions.selectEntry(entry.path, mode)
    // Modifier clicks only change the selection; a plain click opens too.
    if (mode !== 'replace') return
    open(entry)
  }

  const open = (entry: Entry) => {
    void (entry.dir ? actions.toggleDir(entry.path) : actions.openFile(entry.path))
  }

  const moveFocus = (delta: number) => {
    const list = rows()
    if (!list.length) return
    const current = list.findIndex((r) => r.entry.path === focusedPath())
    const index = Math.max(0, Math.min(list.length - 1, (current < 0 ? 0 : current) + delta))
    actions.selectEntry(list[index].entry.path, 'replace')
    focusPath(list[index].entry.path)
  }

  /** Shift+Arrow: grows the selection from the anchor to the next row. */
  const extendFocus = (delta: number) => {
    const list = rows()
    if (!list.length) return
    const current = list.findIndex((r) => r.entry.path === focusedPath())
    const index = Math.max(0, Math.min(list.length - 1, (current < 0 ? 0 : current) + delta))
    actions.selectEntry(list[index].entry.path, 'range')
    focusPath(list[index].entry.path)
  }

  const startRename = (path: string) => {
    setFocusedPath(path)
    setRenameValue(baseName(path))
    setRenaming(path)
  }

  const cancelRename = () => {
    setRenaming(null)
    setRenameValue('')
  }

  /** Moves/renames once; directories get a confirmation first. */
  const requestMove = (from: string, to: string, rename = false) => {
    if (!from || !to || from === to) return
    // A directory cannot move into itself or its own subtree.
    if (parentOf(to) === from || parentOf(to).startsWith(`${from}/`)) return
    const dir = rows().find((r) => r.entry.path === from)?.entry.dir ?? false
    if (dir) {
      setPending({ from, to, rename })
      return
    }
    void (rename ? actions.renameEntry(from, baseName(to)) : actions.moveEntry(from, to)).then(
      (ok) => ok && focusPath(to),
    )
  }

  const commitRename = (path: string) => {
    const name = renameValue().trim()
    cancelRename()
    if (!name || name === baseName(path) || name === '.' || name === '..' || name.includes('/')) return
    const parent = parentOf(path)
    requestMove(path, parent ? `${parent}/${name}` : name, true)
  }

  const confirmPending = () => {
    const move = pending()
    setPending(null)
    if (!move) return
    void (move.rename ? actions.renameEntry(move.from, baseName(move.to)) : actions.moveEntry(move.from, move.to)).then(
      (ok) => ok && focusPath(move.to),
    )
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (renaming()) return
    if (!(e.target as HTMLElement).dataset?.treePath) return
    const list = rows()
    if (!list.length) return
    const index = Math.max(0, list.findIndex((r) => r.entry.path === focusedPath()))
    const row = list[index]
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (e.shiftKey) extendFocus(1)
        else moveFocus(1)
        break
      case 'ArrowUp':
        e.preventDefault()
        if (e.shiftKey) extendFocus(-1)
        else moveFocus(-1)
        break
      case 'Escape':
        e.preventDefault()
        actions.clearSelection()
        break
      case 'a':
      case 'A':
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
          actions.selectAll()
        }
        break
      case 'Home':
        e.preventDefault()
        focusPath(list[0].entry.path)
        break
      case 'End':
        e.preventDefault()
        focusPath(list[list.length - 1].entry.path)
        break
      case 'ArrowRight':
        e.preventDefault()
        if (row.entry.dir) {
          if (!store.expanded[row.entry.path]) void actions.toggleDir(row.entry.path)
          else moveFocus(1)
        }
        break
      case 'ArrowLeft':
        e.preventDefault()
        if (row.entry.dir && store.expanded[row.entry.path]) void actions.toggleDir(row.entry.path)
        else if (parentOf(row.entry.path)) focusPath(parentOf(row.entry.path))
        break
      case 'Enter':
        e.preventDefault()
        open(row.entry)
        break
      case 'F2':
        e.preventDefault()
        startRename(row.entry.path)
        break
    }
  }

  return (
    <>
      <div
        class={`min-h-0 flex-1 overflow-auto${dropTarget() === '' ? ' ring-1 ring-ring ring-inset' : ''}`}
        role="tree"
        aria-label="Project files"
        aria-multiselectable="true"
        ref={container}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onKeyDown={onKeyDown}
        onDragOver={(e) => {
          if (!hasPathData(e.dataTransfer)) return
          e.preventDefault()
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
          setDropTarget('')
        }}
        onDragLeave={(e) => {
          const next = e.relatedTarget as Node | null
          if (next && container?.contains(next)) return
          if (dropTarget() === '') setDropTarget(null)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDropTarget(null)
          const from = e.dataTransfer?.getData(PATH_MIME)
          if (from) requestMove(from, baseName(from))
        }}
      >
        <div style={{ height: `${rows().length * ROW_HEIGHT}px`, position: 'relative' }}>
          <div style={{ position: 'absolute', top: `${start() * ROW_HEIGHT}px`, left: '0', right: '0' }}>
            <For each={rows().slice(start(), end())}>
              {(row) => (
                <Row
                  row={row}
                  active={store.active === row.entry.path}
                  selected={selectedSet().has(row.entry.path)}
                  tabbable={tabbable() === row.entry.path}
                  renaming={renaming() === row.entry.path}
                  renameValue={renameValue()}
                  dropTarget={dropTarget() === row.entry.path}
                  onActivate={(e) => activate(row.entry, e)}
                  onFocus={() => setFocusedPath(row.entry.path)}
                  onStartRename={() => startRename(row.entry.path)}
                  onRenameInput={setRenameValue}
                  onCommitRename={() => commitRename(row.entry.path)}
                  onCancelRename={cancelRename}
                  onDragStart={(e) => {
                    e.dataTransfer?.setData(PATH_MIME, row.entry.path)
                    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragOver={(e) => {
                    if (!hasPathData(e.dataTransfer)) return
                    e.preventDefault()
                    e.stopPropagation()
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
                    // A file row is a target too: its parent directory is.
                    setDropTarget(row.entry.dir ? row.entry.path : parentOf(row.entry.path))
                  }}
                  onDragLeave={(e) => {
                    const next = e.relatedTarget as Node | null
                    if (next && (e.currentTarget as Node).contains(next)) return
                    if (dropTarget() === row.entry.path) setDropTarget(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setDropTarget(null)
                    const from = e.dataTransfer?.getData(PATH_MIME)
                    if (!from) return
                    // Dropping on a folder moves into it; dropping on a file
                    // moves next to it - that is how an entry gets back to
                    // the root when every root row is a file.
                    const parent = row.entry.dir ? row.entry.path : parentOf(row.entry.path)
                    requestMove(from, parent ? `${parent}/${baseName(from)}` : baseName(from))
                  }}
                  onDragEnd={() => setDropTarget(null)}
                />
              )}
            </For>
          </div>
        </div>
        <Show when={rows().length === 0}>
          <div class="p-2 text-muted-foreground">empty project</div>
        </Show>
      </div>

      <Show when={store.selected.length > 0}>
        <div
          ref={bar}
          class="flex h-8 flex-none items-center gap-2 border-t border-border px-2 text-xs text-muted-foreground"
          role="status"
        >
          <span class="min-w-0 flex-1 truncate">
            {store.selected.length} selected
          </span>
          <Button variant="ghost" size="sm" onClick={() => actions.clearSelection()}>
            Clear
          </Button>
        </div>
      </Show>

      <Dialog
        open={pending() !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
      >
        <DialogContent class="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{pending()?.rename ? 'Rename folder?' : 'Move folder?'}</DialogTitle>
            <DialogDescription>
              {pending()?.from} → {pending()?.to}
            </DialogDescription>
          </DialogHeader>
          <p class="text-xs text-muted-foreground">The folder and everything inside it moves on disk.</p>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={confirmPending}>
              {pending()?.rename ? 'Rename' : 'Move'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
