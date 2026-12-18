import { createEffect, onCleanup } from 'solid-js'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

let mermaidPromise: Promise<typeof import('mermaid').default> | undefined
let renderSeq = 0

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

/** Rendered markdown: sanitized HTML plus lazy mermaid diagrams. */
export function MarkdownPreview(props: { doc: string }) {
  let pane: HTMLDivElement | undefined
  let disposed = false
  onCleanup(() => {
    disposed = true
  })

  const html = () => DOMPurify.sanitize(marked.parse(props.doc, { async: false }) as string)

  createEffect(
    () => props.doc,
    () => {
      if (!pane) return
      // The DOM has the new html by now; render diagrams into it.
      void renderMermaid(pane).then(() => {
        if (disposed) return
      })
    },
  )

  return <div class="md-preview" ref={pane} innerHTML={html()} />
}
