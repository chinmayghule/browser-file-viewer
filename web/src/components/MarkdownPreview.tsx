import { createEffect, createSignal, onCleanup } from 'solid-js'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

let mermaidPromise: Promise<typeof import('mermaid').default> | undefined
let renderSeq = 0

const DIAGRAM_ZOOM = { min: 0.2, max: 8, sensitivity: 0.0015 }

function loadMermaid() {
  mermaidPromise ??= import('mermaid').then((m) => {
    m.default.initialize({ startOnLoad: false, theme: 'dark' })
    return m.default
  })
  return mermaidPromise
}

async function renderMermaid(pane: HTMLElement) {
  const blocks = [...pane.querySelectorAll('code.language-mermaid')]
  if (!blocks.length) return
  const mermaid = await loadMermaid()
  for (const block of blocks) {
    const source = block.textContent ?? ''
    const holder = document.createElement('div')
    holder.className = 'mermaid-holder'
    const pre = block.closest('pre')
    if (!pre) continue
    pre.replaceWith(holder)
    try {
      const { svg } = await mermaid.render(`mermaid-${++renderSeq}`, source)
      holder.innerHTML = svg
    } catch (err) {
      holder.textContent = `mermaid error: ${(err as Error).message}`
      holder.classList.add('mermaid-error')
    }
  }
}

const COPY_RESET_MS = 1500
const copyTimers = new WeakMap<HTMLElement, number>()

function makeButton(className: string, label: string, title: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = label
  button.title = title
  button.setAttribute('aria-label', title)
  return button
}

/**
 * The preview body comes from innerHTML, so injected nodes never get their own
 * listeners. This pass only wraps/annotates them; clicks are handled once by
 * delegation on the preview container.
 */
function decorate(pane: HTMLElement) {
  for (const pre of pane.querySelectorAll('pre')) {
    if (pre.parentElement?.classList.contains('code-block')) continue
    if (pre.querySelector('code.language-mermaid')) continue // becomes a diagram
    const wrapper = document.createElement('div')
    wrapper.className = 'code-block'
    pre.replaceWith(wrapper)
    wrapper.append(pre, makeButton('code-copy', 'Copy', 'Copy code'))
  }

  for (const table of pane.querySelectorAll('table')) {
    if (table.parentElement?.classList.contains('table-scroll')) continue
    const wrapper = document.createElement('div')
    wrapper.className = 'table-scroll'
    table.replaceWith(wrapper)
    wrapper.append(table)
  }

  for (const holder of pane.querySelectorAll('.mermaid-holder')) {
    if (!holder.querySelector('svg') || holder.querySelector('.diagram-open')) continue
    holder.classList.add('diagram-block')
    holder.append(makeButton('diagram-open', '\u26f6', 'Open diagram fullscreen'))
  }

  for (const svg of pane.querySelectorAll('svg')) {
    if (svg.closest('.mermaid-holder') || svg.parentElement?.classList.contains('diagram-block')) continue
    if (svg.parentElement?.closest('svg')) continue // nested svg belongs to the outer diagram
    const wrapper = document.createElement('span')
    wrapper.className = 'diagram-block'
    svg.replaceWith(wrapper)
    wrapper.append(svg, makeButton('diagram-open', '\u26f6', 'Open diagram fullscreen'))
  }
}

function legacyCopy(text: string): boolean {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.append(area)
  area.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    area.remove()
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Permission denied or no secure context: fall through to the legacy path.
  }
  return legacyCopy(text)
}

function flashCopy(button: HTMLElement, ok: boolean) {
  const timer = copyTimers.get(button)
  if (timer !== undefined) window.clearTimeout(timer)
  button.textContent = ok ? 'Copied' : 'Copy failed'
  button.classList.toggle('copied', ok)
  button.classList.toggle('copy-failed', !ok)
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.textContent = 'Copy'
      button.classList.remove('copied', 'copy-failed')
      copyTimers.delete(button)
    }, COPY_RESET_MS),
  )
}

/** Rendered markdown: sanitized HTML, lazy mermaid diagrams and block chrome. */
export function MarkdownPreview(props: { doc: string }) {
  let pane: HTMLDivElement | undefined
  let stage: HTMLDivElement | undefined
  let shown: SVGSVGElement | undefined
  let disposed = false
  let scale = 1
  let tx = 0
  let ty = 0
  let dragging = false
  let lastX = 0
  let lastY = 0

  const [viewer, setViewer] = createSignal<SVGSVGElement | null>(null)

  onCleanup(() => {
    disposed = true
  })

  const html = () => DOMPurify.sanitize(marked.parse(props.doc, { async: false }) as string)

  const onPaneClick = (event: MouseEvent) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const copyButton = target.closest('.code-copy')
    if (copyButton instanceof HTMLElement) {
      const code = copyButton.closest('.code-block')?.querySelector('pre')
      if (!code) return
      void copyText(code.textContent ?? '').then((ok) => flashCopy(copyButton, ok))
      return
    }
    const openButton = target.closest('.diagram-open')
    if (openButton) {
      const svg = openButton.closest('.diagram-block')?.querySelector('svg')
      if (svg instanceof SVGSVGElement) setViewer(svg)
    }
  }

  const applyTransform = () => {
    if (shown) shown.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
  }

  const onWheel = (event: WheelEvent) => {
    if (!shown) return
    event.preventDefault()
    const next = Math.min(DIAGRAM_ZOOM.max, Math.max(DIAGRAM_ZOOM.min, scale * Math.exp(-event.deltaY * DIAGRAM_ZOOM.sensitivity)))
    const rect = stage?.getBoundingClientRect()
    if (rect) {
      // Zoom around the pointer instead of the diagram center.
      const px = event.clientX - (rect.left + rect.width / 2)
      const py = event.clientY - (rect.top + rect.height / 2)
      tx = px - (px - tx) * (next / scale)
      ty = py - (py - ty) * (next / scale)
    }
    scale = next
    applyTransform()
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    dragging = true
    lastX = event.clientX
    lastY = event.clientY
    stage?.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return
    tx += event.clientX - lastX
    ty += event.clientY - lastY
    lastX = event.clientX
    lastY = event.clientY
    applyTransform()
  }

  const onPointerUp = (event: PointerEvent) => {
    if (!dragging) return
    dragging = false
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId)
  }

  // Bring the diagram into the overlay, fitted to the viewport, and tear the
  // overlay listeners down again when it closes.
  createEffect(
    () => viewer(),
    (svg) => {
      const viewport = stage
      if (!svg || !viewport) return
      const rect = svg.getBoundingClientRect()
      const clone = svg.cloneNode(true) as SVGSVGElement
      clone.style.maxWidth = 'none'
      clone.style.maxHeight = 'none'
      if (rect.width > 0 && rect.height > 0) {
        clone.style.width = `${rect.width}px`
        clone.style.height = `${rect.height}px`
      }
      shown = clone
      viewport.append(clone)
      // Explicit non-passive listener: preventDefault must work for zoom.
      viewport.addEventListener('wheel', onWheel, { passive: false })

      const stageRect = viewport.getBoundingClientRect()
      const fit = Math.min(
        1,
        (stageRect.width * 0.9) / Math.max(rect.width, 1),
        (stageRect.height * 0.85) / Math.max(rect.height, 1),
      )
      scale = Number.isFinite(fit) && fit > 0 ? fit : 1
      tx = 0
      ty = 0
      applyTransform()

      const onKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        setViewer(null)
      }
      window.addEventListener('keydown', onKey)
      return () => {
        window.removeEventListener('keydown', onKey)
        viewport.removeEventListener('wheel', onWheel)
        clone.remove()
        shown = undefined
        dragging = false
      }
    },
  )

  createEffect(
    () => props.doc,
    () => {
      if (!pane) return
      // The DOM has the new html by now; annotate it and render diagrams into it.
      decorate(pane)
      void renderMermaid(pane).then(() => {
        if (disposed || !pane) return
        decorate(pane) // mermaid holders only exist after the async render
      })
    },
  )

  return (
    <>
      <div class="md-preview" ref={pane} innerHTML={html()} onClick={onPaneClick} />
      <div
        class={`svg-overlay${viewer() ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Diagram viewer"
        onClick={() => setViewer(null)}
      >
        <button
          type="button"
          class="svg-overlay-close"
          aria-label="Close fullscreen diagram"
          onClick={() => setViewer(null)}
        >
          &times;
        </button>
        <span class="svg-overlay-hint">Scroll to zoom &middot; drag to pan &middot; Esc to close</span>
        <div
          class="svg-stage"
          ref={stage}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
    </>
  )
}
