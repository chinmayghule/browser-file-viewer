import { createEffect, createSignal, onCleanup, Show } from 'solid-js'
import { marked } from 'marked'
import DOMPurify, { type Config } from 'dompurify'

/** Above this size markdown renders as escaped plain text instead. */
const MAX_MARKDOWN_SIZE = 1024 * 1024
/** Above this size inline SVG falls back to a code block. */
const MAX_SVG_SIZE = 256 * 1024
const MERMAID_LANGUAGE = 'mermaid'
const COPY_RESET_MS = 1500
const DIAGRAM_ZOOM = { min: 0.2, max: 8, sensitivity: 0.0015 }

/** Scripts never belong in a document; foreignObject and style only in SVG. */
const SVG_SANITIZE: Config = {
  USE_PROFILES: { svg: true, svgFilters: true },
  FORBID_TAGS: ['script', 'foreignobject', 'style'],
}

/** Mermaid's own SVG keeps its <style>, but never a script. */
const MERMAID_SANITIZE: Config = {
  USE_PROFILES: { svg: true, svgFilters: true, html: true },
  FORBID_TAGS: ['script'],
}

const isDark = () => document.documentElement.classList.contains('dark')

let mermaidPromise: Promise<typeof import('mermaid').default> | undefined
let renderSeq = 0
let mermaidGeneration = 0

function loadMermaid() {
  mermaidPromise ??= import('mermaid').then((m) => m.default)
  return mermaidPromise
}

/**
 * Render every mermaid fence into a holder, and re-render existing holders
 * (their source is kept on the element) so a theme change recolors them.
 * The generated SVG is sanitized before injection.
 */
async function renderMermaid(pane: HTMLElement) {
  const blocks = [...pane.querySelectorAll('code.language-mermaid')]
  const holders = [...pane.querySelectorAll<HTMLElement>('.mermaid-holder')]
  if (!blocks.length && !holders.length) return
  const generation = ++mermaidGeneration
  const mermaid = await loadMermaid()
  if (generation !== mermaidGeneration) return
  // Read at render time: initialize again to follow the live theme.
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark() ? 'dark' : 'default' })

  const targets: { holder: HTMLElement; source: string }[] = []
  for (const holder of holders) {
    if (holder.dataset.source) targets.push({ holder, source: holder.dataset.source })
  }
  for (const block of blocks) {
    const pre = block.closest('pre')
    if (!pre) continue
    const holder = document.createElement('div')
    holder.className = 'mermaid-holder'
    holder.dataset.source = block.textContent ?? ''
    pre.replaceWith(holder)
    targets.push({ holder, source: holder.dataset.source })
  }

  for (const { holder, source } of targets) {
    const id = `mermaid-${++renderSeq}`
    try {
      const { svg } = await mermaid.render(id, source)
      if (generation !== mermaidGeneration) return
      holder.innerHTML = DOMPurify.sanitize(svg, MERMAID_SANITIZE)
      holder.classList.remove('mermaid-error')
    } catch (err) {
      if (generation !== mermaidGeneration) return
      holder.textContent = `mermaid error: ${(err as Error).message}`
      holder.classList.add('mermaid-error')
    } finally {
      // Mermaid leaves its scratch element behind when parsing fails.
      document.getElementById(`d${id}`)?.remove()
    }
  }
}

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
  for (const a of pane.querySelectorAll('a[href]')) {
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener noreferrer')
  }

  // Inline SVG: re-sanitize with the SVG profile; oversized markup stays code.
  for (const svg of [...pane.querySelectorAll('svg')]) {
    if (!svg.isConnected) continue
    if (svg.closest('.mermaid-holder') || svg.closest('.diagram-block')) continue
    if (svg.parentElement?.closest('svg')) continue // nested svg belongs to the outer diagram
    const markup = svg.outerHTML
    if (markup.length > MAX_SVG_SIZE) {
      const pre = document.createElement('pre')
      const code = document.createElement('code')
      code.className = 'language-xml'
      code.textContent = markup
      pre.append(code)
      svg.replaceWith(pre)
      continue
    }
    const template = document.createElement('template')
    template.innerHTML = DOMPurify.sanitize(markup, SVG_SANITIZE)
    const clean = template.content.querySelector('svg')
    if (!clean) {
      svg.remove()
      continue
    }
    const wrapper = document.createElement('span')
    wrapper.className = 'diagram-block'
    svg.replaceWith(wrapper)
    wrapper.append(clean, makeButton('diagram-open', '\u26f6', 'Open diagram fullscreen'))
  }

  for (const pre of pane.querySelectorAll('pre')) {
    if (pre.closest('.code-block')) continue
    if (pre.querySelector(`code.language-${MERMAID_LANGUAGE}`)) continue // becomes a diagram
    const wrapper = document.createElement('div')
    wrapper.className = 'code-block'
    pre.replaceWith(wrapper)
    const head = document.createElement('div')
    head.className = 'code-head'
    const label = document.createElement('span')
    label.className = 'code-label'
    const language = pre.querySelector('code')?.className.match(/language-([\w-]+)/)?.[1]
    label.textContent = language ?? 'Code'
    const tools = document.createElement('span')
    tools.className = 'code-tools'
    const wrap = makeButton('code-wrap', 'Wrap', 'Toggle line wrapping')
    wrap.setAttribute('aria-pressed', 'false')
    tools.append(wrap, makeButton('code-copy', 'Copy', 'Copy code'), makeButton('block-open', '\u26f6', 'Open code fullscreen'))
    head.append(label, tools)
    wrapper.append(head, pre)
  }

  for (const table of pane.querySelectorAll('table')) {
    if (table.closest('.table-block')) continue
    const wrapper = document.createElement('div')
    wrapper.className = 'table-block'
    const scroll = document.createElement('div')
    scroll.className = 'table-scroll'
    table.replaceWith(wrapper)
    scroll.append(table)
    wrapper.append(scroll, makeButton('block-open', '\u26f6', 'Open table fullscreen'))
  }

  for (const holder of pane.querySelectorAll<HTMLElement>('.mermaid-holder')) {
    if (!holder.querySelector('svg') || holder.querySelector('.diagram-open')) continue
    holder.classList.add('diagram-block')
    holder.append(makeButton('diagram-open', '\u26f6', 'Open diagram fullscreen'))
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

type Viewer = { kind: 'svg'; svg: SVGSVGElement } | { kind: 'block'; label: string; node: HTMLElement }

/** Rendered markdown: sanitized HTML, lazy mermaid diagrams and block chrome. */
export function MarkdownPreview(props: { doc: string; zoom: number }) {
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

  const [viewer, setViewer] = createSignal<Viewer | null>(null)

  const tooLarge = () => props.doc.length > MAX_MARKDOWN_SIZE
  const html = () => DOMPurify.sanitize(marked.parse(props.doc, { async: false }) as string)
  const overlayLabel = () => {
    const current = viewer()
    return current?.kind === 'block' ? `${current.label} fullscreen` : 'Diagram viewer'
  }

  onCleanup(() => {
    disposed = true
  })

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
    const wrapButton = target.closest('.code-wrap')
    if (wrapButton instanceof HTMLElement) {
      const block = wrapButton.closest('.code-block')
      if (!block) return
      const wrapped = block.classList.toggle('wrap')
      wrapButton.setAttribute('aria-pressed', wrapped ? 'true' : 'false')
      return
    }
    const openButton = target.closest('.block-open')
    if (openButton instanceof HTMLElement) {
      const block = openButton.closest('.code-block, .table-block')
      const content = block?.querySelector('pre, table')
      if (content instanceof HTMLElement) {
        const label = block?.querySelector('.code-label')?.textContent ?? 'Table'
        setViewer({ kind: 'block', label, node: content })
      }
      return
    }
    const diagramButton = target.closest('.diagram-open')
    if (diagramButton) {
      const svg = diagramButton.closest('.diagram-block')?.querySelector('svg')
      if (svg instanceof SVGSVGElement) setViewer({ kind: 'svg', svg })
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
    if (event.button !== 0 || !shown) return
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

  // Bring the diagram or block into the overlay and tear the overlay listeners
  // down again when it closes. Diagrams get wheel zoom and drag pan; code and
  // tables just scroll.
  createEffect(
    () => viewer(),
    (current) => {
      const viewport = stage
      if (!current || !viewport) return

      if (current.kind === 'block') {
        const clone = current.node.cloneNode(true) as HTMLElement
        clone.classList.add('block-full-content')
        viewport.classList.add('block-stage')
        viewport.append(clone)
        const onKey = (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          setViewer(null)
        }
        window.addEventListener('keydown', onKey)
        return () => {
          window.removeEventListener('keydown', onKey)
          viewport.classList.remove('block-stage')
          clone.remove()
        }
      }

      const svg = current.svg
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
      if (!pane || tooLarge()) return
      // The DOM has the new html by now; annotate it and render diagrams into it.
      decorate(pane)
      void renderMermaid(pane).then(() => {
        if (disposed || !pane) return
        decorate(pane) // mermaid holders only exist after the async render
      })
    },
  )

  // Re-render diagrams when the app theme flips (.dark on <html>).
  createEffect(
    () => document.documentElement,
    (root) => {
      const observer = new MutationObserver(() => {
        if (!pane || tooLarge()) return
        void renderMermaid(pane).then(() => {
          if (disposed || !pane) return
          decorate(pane)
        })
      })
      observer.observe(root, { attributes: true, attributeFilter: ['class'] })
      onCleanup(() => observer.disconnect())
    },
  )

  return (
    <>
      <div
        class="md-preview"
        ref={pane}
        onClick={onPaneClick}
        style={{ '--file-zoom': String(props.zoom) }}
      >
        <Show when={!tooLarge()} fallback={<pre class="md-plain">{props.doc}</pre>}>
          <div class="md-body" innerHTML={html()} />
        </Show>
      </div>
      <div
        class={`svg-overlay${viewer() ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={overlayLabel()}
        onClick={() => setViewer(null)}
      >
        <button
          type="button"
          class="svg-overlay-close"
          aria-label="Close fullscreen"
          onClick={() => setViewer(null)}
        >
          &times;
        </button>
        <span class="svg-overlay-hint">
          {viewer()?.kind === 'svg' ? 'Scroll to zoom \u00b7 drag to pan \u00b7 Esc to close' : 'Esc to close'}
        </span>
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
