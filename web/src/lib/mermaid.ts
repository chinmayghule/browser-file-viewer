// Lazy mermaid rendering for the markdown preview. Mermaid parses through
// global state, so renders are serialized in one queue; the generated SVG is
// sanitized; failures become a visible message plus the source instead of a
// silently empty holder.

import DOMPurify, { type Config } from 'dompurify'

const MERMAID_LANGUAGE = 'mermaid'
const ERROR_PREFIX = 'mermaid error: '

/** Mermaid's own SVG keeps its <style>, but never a script. */
const MERMAID_SANITIZE: Config = {
  USE_PROFILES: { svg: true, svgFilters: true, html: true },
  FORBID_TAGS: ['script'],
}

type Mermaid = typeof import('mermaid').default
type Rendered = { svg: string } | { error: string }

let mermaidPromise: Promise<Mermaid> | undefined
let renderSeq = 0
let generation = 0
/** Renders run one at a time: mermaid keeps global state while parsing. */
let queue: Promise<void> = Promise.resolve()

const isDark = () => document.documentElement.classList.contains('dark')

function loadMermaid(): Promise<Mermaid> {
  mermaidPromise ??= import('mermaid').then((m) => m.default)
  return mermaidPromise
}

/** The source of a mermaid fence, matched case-insensitively, or null. */
export function mermaidSource(code: Element): string | null {
  const language = [...code.classList].find((c) => c.startsWith('language-'))
  if (language?.slice('language-'.length).toLowerCase() !== MERMAID_LANGUAGE) return null
  return code.textContent ?? ''
}

function show(holder: HTMLElement, source: string, result: Rendered): void {
  holder.classList.toggle('mermaid-error', 'error' in result)
  holder.textContent = ''
  if ('svg' in result) {
    holder.innerHTML = result.svg
    return
  }
  const note = document.createElement('div')
  note.className = 'mermaid-error-note'
  note.textContent = ERROR_PREFIX + result.error
  const pre = document.createElement('pre')
  const code = document.createElement('code')
  code.className = `language-${MERMAID_LANGUAGE}`
  code.textContent = source
  pre.append(code)
  holder.append(note, pre)
}

async function renderOne(mermaid: Mermaid, source: string): Promise<Rendered> {
  const id = `mermaid-${++renderSeq}`
  try {
    const { svg } = await mermaid.render(id, source)
    const clean = DOMPurify.sanitize(svg, MERMAID_SANITIZE)
    // DOMPurify can drop the whole diagram: never leave an empty holder.
    if (!clean.includes('<svg')) return { error: 'the diagram was empty after sanitizing' }
    return { svg: clean }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  } finally {
    // Mermaid leaves its scratch element behind when parsing fails.
    document.getElementById(`d${id}`)?.remove()
  }
}

/**
 * Turns every mermaid fence into a holder and re-renders existing holders
 * from the source kept on them (theme changes). A newer call supersedes an
 * older one that has not started yet; a render in flight is never
 * interrupted, so mermaid is never called concurrently.
 */
export function renderMermaid(pane: HTMLElement): Promise<void> {
  const mine = ++generation
  const run = queue.then(async () => {
    if (mine !== generation || !pane.isConnected) return

    const targets = [...pane.querySelectorAll<HTMLElement>('.mermaid-holder')]
      .filter((holder) => holder.dataset.source !== undefined)
      .map((holder) => ({ holder, source: holder.dataset.source ?? '' }))
    for (const code of pane.querySelectorAll('code')) {
      if (code.closest('.mermaid-holder')) continue
      const source = mermaidSource(code)
      const pre = code.closest('pre')
      if (source === null || !pre) continue
      const holder = document.createElement('div')
      holder.className = 'mermaid-holder'
      holder.dataset.source = source
      pre.replaceWith(holder)
      targets.push({ holder, source })
    }
    if (!targets.length) return

    let mermaid: Mermaid
    try {
      mermaid = await loadMermaid()
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      for (const { holder, source } of targets) show(holder, source, { error })
      return
    }
    if (mine !== generation || !pane.isConnected) return

    try {
      // Read at render time: initialize again to follow the live theme.
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark() ? 'dark' : 'default' })
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      for (const { holder, source } of targets) show(holder, source, { error })
      return
    }

    for (const { holder, source } of targets) {
      if (mine !== generation || !pane.isConnected) return
      show(holder, source, await renderOne(mermaid, source))
    }
  })
  queue = run.catch(() => {})
  return run.catch(() => {})
}
