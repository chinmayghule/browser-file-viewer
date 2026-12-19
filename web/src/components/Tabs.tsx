import { createEffect, createSignal, For, Show } from 'solid-js'
import { actions, isDirty, store } from '../state/store'
import { motionEnabled } from '../lib/motion'
import { narrow } from '../lib/media'
import { FileIcon } from './FileIcon'

const TAB_SCROLL_STEP = 200

type Overflow = { scrollable: boolean; atStart: boolean; atEnd: boolean }
const NO_OVERFLOW: Overflow = { scrollable: false, atStart: true, atEnd: true }

// Inline SVG icons from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors.
function PanelIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-3.5"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d={store.settings.sidebarSide === 'right' ? 'M15 3v18' : 'M9 3v18'} />
    </svg>
  )
}

function ChevronIcon(props: { direction: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="size-3.5"
      aria-hidden="true"
    >
      <path d={props.direction === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
    </svg>
  )
}

function CloseIcon() {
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
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

const ICON_BUTTON =
  'grid size-6 flex-none cursor-pointer place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50'

/** Open-file tabs: sidebar toggle, draggable tabs, overflow arrows and horizontal wheel scroll. */
export function Tabs() {
  let strip: HTMLDivElement | undefined
  const [overflow, setOverflow] = createSignal<Overflow>(NO_OVERFLOW)
  const [dragging, setDragging] = createSignal<string | null>(null)
  const [dropTarget, setDropTarget] = createSignal<string | null>(null)

  const updateOverflow = () => {
    const el = strip
    if (!el) return
    setOverflow({
      scrollable: el.scrollWidth > el.clientWidth + 1,
      atStart: el.scrollLeft <= 1,
      atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    })
  }

  // One setup pass: a ResizeObserver for layout changes and a native wheel
  // listener, which can be non-passive (JSX listeners may not be).
  createEffect(
    () => true,
    () => {
      const el = strip
      if (!el) return
      updateOverflow()
      const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updateOverflow)
      observer?.observe(el)
      const onWheel = (event: WheelEvent) => {
        if (el.scrollWidth <= el.clientWidth) return
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
        event.preventDefault()
        el.scrollLeft += event.deltaY
      }
      el.addEventListener('wheel', onWheel, { passive: false })
      return () => {
        observer?.disconnect()
        el.removeEventListener('wheel', onWheel)
      }
    },
  )

  // Content changes are not box resizes, so the observer alone misses them.
  createEffect(
    () => store.tabs.length,
    () => queueMicrotask(updateOverflow),
  )

  // Reveal the active tab after opening a file from the tree.
  createEffect(
    () => store.active,
    (active) => {
      if (!active || !strip) return
      const el = [...strip.children].find(
        (child) => (child as HTMLElement).dataset.tabPath === active,
      ) as HTMLElement | undefined
      if (!el) return
      if (el.offsetLeft < strip.scrollLeft) strip.scrollLeft = el.offsetLeft
      else if (el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth) {
        strip.scrollLeft = el.offsetLeft + el.offsetWidth - strip.clientWidth
      }
    },
  )

  const scrollStrip = (delta: number) =>
    strip?.scrollBy({ left: delta, behavior: motionEnabled() ? 'smooth' : 'auto' })
  const sidebarRight = () => store.settings.sidebarSide === 'right'

  return (
    <div class="flex items-stretch border-b border-border bg-sidebar text-xs">
      {/* The toggle lives on the sidebar's edge, whichever side that is, so it
          reads as part of the sidebar instead of a stray left-side control. */}
      <div
        class={`flex flex-none items-center border-border px-1 ${
          sidebarRight() ? 'order-last border-l' : 'border-r'
        }`}
      >
        <button
          type="button"
          class={ICON_BUTTON}
          aria-label="Toggle sidebar"
          aria-pressed={(narrow() ? store.drawerOpen : store.sidebarOpen) ? 'true' : 'false'}
          title={`Toggle sidebar (${store.settings.shortcuts.sidebar})`}
          onClick={() => actions.toggleSidebar()}
        >
          <PanelIcon />
        </button>
      </div>

      <div
        ref={strip}
        class="flex min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label="Open files"
        onScroll={() => updateOverflow()}
      >
        <For each={store.tabs}>
          {(tab) => (
            <div
              class={`group my-1 ml-1 flex max-w-[var(--tab-max-width)] items-center rounded-md border border-transparent text-muted-foreground hover:bg-accent/60 ${
                store.active === tab.path ? 'bg-background text-foreground shadow-[inset_0_-2px_0_var(--highlight)]' : ''
              }${dragging() === tab.path ? ' opacity-50' : ''}${
                dropTarget() === tab.path ? ' ring-1 ring-ring ring-inset' : ''
              }`}
              data-tab-path={tab.path}
              draggable="true"
              onDragStart={(e) => {
                setDragging(tab.path)
                e.dataTransfer?.setData('text/plain', tab.path)
                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                e.preventDefault()
                if (dragging() && dragging() !== tab.path) setDropTarget(tab.path)
              }}
              onDragLeave={() => {
                if (dropTarget() === tab.path) setDropTarget(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setDropTarget(null)
                const from = e.dataTransfer?.getData('text/plain')
                if (from) actions.moveTab(from, tab.path)
              }}
              onDragEnd={() => {
                setDragging(null)
                setDropTarget(null)
              }}
              onAuxClick={(e) => {
                if (e.button === 1) actions.closeTab(tab.path)
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={store.active === tab.path ? 'true' : 'false'}
                tabindex={store.active === tab.path ? '0' : '-1'}
                class="flex h-6 min-w-0 cursor-pointer items-center gap-1.5 pl-2 text-left whitespace-nowrap"
                title={`${tab.path} (drag to reorder)`}
                onClick={() => actions.activate(tab.path)}
              >
                <FileIcon path={tab.path} class="size-3.5" />
                <span class="truncate">{tab.path.split('/').pop()}</span>
                <Show when={tab.changedOnDisk}>
                  <span class="text-[var(--warning-fg)]" aria-label="changed on disk" title="changed on disk">
                    ⚠
                  </span>
                </Show>
                <Show when={isDirty(tab)}>
                  <span class="text-[var(--highlight)]" aria-label="modified" title="modified">
                    ●
                  </span>
                </Show>
              </button>
              <button
                type="button"
                class="mr-1 grid size-4 flex-none cursor-pointer place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                aria-label={`Close ${tab.path}`}
                title="Close tab"
                onClick={(e) => {
                  e.stopPropagation()
                  actions.closeTab(tab.path)
                }}
              >
                <CloseIcon />
              </button>
            </div>
          )}
        </For>
      </div>

      <Show when={overflow().scrollable}>
        <div class="flex flex-none items-center border-l border-border px-0.5">
          <button
            type="button"
            class={ICON_BUTTON}
            aria-label="Scroll tabs left"
            title="Scroll tabs left"
            disabled={overflow().atStart}
            onClick={() => scrollStrip(-TAB_SCROLL_STEP)}
          >
            <ChevronIcon direction="left" />
          </button>
          <button
            type="button"
            class={ICON_BUTTON}
            aria-label="Scroll tabs right"
            title="Scroll tabs right"
            disabled={overflow().atEnd}
            onClick={() => scrollStrip(TAB_SCROLL_STEP)}
          >
            <ChevronIcon direction="right" />
          </button>
        </div>
      </Show>
    </div>
  )
}
