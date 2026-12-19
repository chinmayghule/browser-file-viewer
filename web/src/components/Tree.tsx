import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { actions, isDirty, store } from '../state/store'
import type { Entry } from '../lib/api'
import { flattenTree, topLevelPaths, type TreeRow } from '../lib/tree'
import { Row } from './TreeRow'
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
  const [pendingDelete, setPendingDelete] = createSignal<string[] | null>(null)

  // Reuse Row objects for unchanged entries: <For> keys by identity, so an
  // expansion or a watcher refresh (fresh Entry objects for the same files)
  // must not remount - and blur - the rows that stayed.
  let previousRows: Row[] = []
  const sameEntry = (a: Entry, b: Entry) =>
    a.path === b.path && a.name === b.name && a.dir === b.dir && a.mtime === b.mtime
  const rows = createMemo(() => {
    const next = flattenTree(store.entries, store.expanded)
    const before = new Map(previousRows.map((r) => [r.entry.path, r]))
    const stable = next.map((r) => {
      const old = before.get(r.entry.path)
      return old && sameEntry(old.entry, r.entry) && old.depth === r.depth ? old : r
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

  /** Asks before anything leaves the project; the dialog offers trash or permanent. */
  const requestDelete = (paths: string[]) => {
    const targets = topLevelPaths(paths)
    if (targets.length) setPendingDelete(targets)
  }

  const confirmDelete = (permanent: boolean) => {
    const paths = pendingDelete()
    setPendingDelete(null)
    if (paths) void actions.deleteEntries(paths, permanent)
  }

  /** Open tabs with unsaved edits that a delete of paths would close. */
  const dirtyTabs = (paths: string[]) =>
    store.tabs.filter((t) => isDirty(t) && paths.some((p) => t.path === p || t.path.startsWith(`${p}/`))).length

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
      case 'Delete':
      case 'Backspace':
        e.preventDefault()
        requestDelete(store.selected.length ? store.selected : [row.entry.path])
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
          <Button variant="destructive" size="sm" onClick={() => requestDelete(store.selected)}>
            Delete
          </Button>
          <Button variant="ghost" size="sm" onClick={() => actions.clearSelection()}>
            Clear
          </Button>
        </div>
      </Show>

      <Dialog
        open={pendingDelete() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
      >
        <DialogContent class="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Delete {pendingDelete()?.length === 1 ? 'this item' : `${pendingDelete()?.length ?? 0} items`}?
            </DialogTitle>
            <DialogDescription>
              They move to this project's trash, so you can undo. Delete permanently removes them from disk instead.
            </DialogDescription>
          </DialogHeader>
          <ul class="max-h-48 overflow-auto rounded-sm border border-border text-xs">
            <For each={pendingDelete() ?? []}>
              {(path) => (
                <li class="truncate px-2 py-0.5 font-mono" title={path}>
                  {path}
                </li>
              )}
            </For>
          </ul>
          <Show when={dirtyTabs(pendingDelete() ?? []) > 0}>
            <p class="text-xs text-[var(--danger)]">
              {dirtyTabs(pendingDelete() ?? [])} open tab(s) with unsaved changes will close.
            </p>
          </Show>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={() => confirmDelete(true)}>
              Delete permanently
            </Button>
            <Button size="sm" onClick={() => confirmDelete(false)}>
              Move to trash
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
