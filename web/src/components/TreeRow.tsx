// One row of the project tree: icon, name, inline rename and drag handlers.

import { Show } from 'solid-js'
import { store } from '../state/store'
import { FileIcon } from './FileIcon'
import type { TreeRow } from '../lib/tree'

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

export type RowProps = {
  row: TreeRow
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

export function Row(props: RowProps) {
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
