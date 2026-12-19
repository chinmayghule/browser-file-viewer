import { createEffect, onCleanup } from 'solid-js'
import { Compartment, EditorSelection, EditorState, type StateEffect } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { languages } from '@codemirror/language-data'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { autocompletion, completionKeymap } from '@codemirror/autocomplete'
import { lintKeymap } from '@codemirror/lint'
import { FONT_STACKS } from '../lib/constants'
import { effectiveIndent, type Indent } from '../lib/indent'
import { lspExtensionFor } from '../lib/lsp'
import { actions, store } from '../state/store'

type Props = {
  path: string
  doc: string
  openTabs: string[]
  zoom: number
  onChange: (path: string, doc: string) => void
  onSave: (path: string) => void
  onCursor: (line: number, col: number) => void
  onScroll: (path: string, scroll: number) => void
}

/** Offset of a 1-based line/col caret in a doc string, clamped to its bounds. */
function cursorOffset(doc: string, cursor: { line: number; col: number }): number {
  const lines = doc.split('\n')
  const line = Math.min(Math.max(1, cursor.line), lines.length)
  let offset = 0
  for (let i = 0; i < line - 1; i++) offset += lines[i].length + 1
  return offset + Math.min(Math.max(0, cursor.col - 1), lines[line - 1].length)
}

/**
 * Token colors resolve from CSS variables, so a theme flip recolors the text
 * instantly without rebuilding any tab's state.
 */
const syntaxHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: 'var(--syntax-keyword)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.character, tags.attributeValue], color: 'var(--syntax-string)' },
  { tag: [tags.number, tags.integer, tags.float, tags.bool, tags.null, tags.atom, tags.unit], color: 'var(--syntax-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.labelName], color: 'var(--syntax-function)' },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.name)], color: 'var(--syntax-type)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--syntax-property)' },
  { tag: [tags.variableName, tags.self, tags.definition(tags.variableName)], color: 'var(--syntax-variable)' },
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--syntax-keyword)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket, tags.paren, tags.squareBracket, tags.brace, tags.separator], color: 'var(--syntax-punctuation)' },
  { tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6], color: 'var(--syntax-heading)', fontWeight: '600' },
  { tag: tags.strong, fontWeight: '600' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: [tags.link, tags.url], color: 'var(--syntax-link)', textDecoration: 'underline' },
  { tag: tags.monospace, color: 'var(--syntax-string)' },
  { tag: [tags.quote, tags.contentSeparator, tags.processingInstruction, tags.meta], color: 'var(--syntax-comment)' },
  { tag: tags.invalid, color: 'var(--syntax-invalid)' },
])

/** Chrome colors come from the same tokens as the rest of the app. */
const baseTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--background)', color: 'var(--foreground)' },
  '.cm-scroller': { overflow: 'auto', fontSize: 'calc(var(--editor-font) * var(--file-zoom, 1))' },
  '.cm-content': { minHeight: '100%', caretColor: 'var(--highlight)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--highlight)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'var(--background)', color: 'var(--muted-foreground)', borderRight: '1px solid var(--border)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--accent)', color: 'var(--foreground)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in oklab, var(--accent) 50%, transparent)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklab, var(--highlight) 25%, transparent)',
  },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    backgroundColor: 'color-mix(in oklab, var(--highlight) 20%, transparent)',
    outline: '1px solid color-mix(in oklab, var(--highlight) 45%, transparent)',
  },
  '.cm-selectionMatch': { backgroundColor: 'color-mix(in oklab, var(--highlight) 18%, transparent)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in oklab, var(--dir) 25%, transparent)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in oklab, var(--dir) 50%, transparent)' },
  '.cm-panels': { backgroundColor: 'var(--sidebar)', color: 'var(--foreground)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
  '.cm-textfield': { backgroundColor: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' },
})

const isDark = () => document.documentElement.classList.contains('dark')

/** The dark facet is what CodeMirror's own base styles read. */
const themeExtensions = (dark: boolean) => [EditorView.darkTheme.of(dark)]

/** The editor font lives in its own compartment so the setting applies live. */
const fontTheme = (family: keyof typeof FONT_STACKS) =>
  EditorView.theme({ '.cm-scroller': { fontFamily: FONT_STACKS[family] } })

/** Tab insertion, auto-indent and tab rendering all read these two facets. */
const indentExtensions = ({ style, size }: Indent) => [
  indentUnit.of(style === 'tabs' ? '\t' : ' '.repeat(size)),
  EditorState.tabSize.of(size),
]

/**
 * One EditorView for the whole app; each tab keeps its own EditorState
 * (undo history, selection, LSP plugin) in a map keyed by path.
 */
export function Editor(props: Props) {
  let host: HTMLDivElement | undefined
  let view: EditorView | undefined
  const states = new Map<string, EditorState>()
  const langCompartment = new Compartment()
  const themeCompartment = new Compartment()
  const fontCompartment = new Compartment()
  const indentCompartment = new Compartment()
  let shown = ''
  let scrollListening = false

  const makeState = (path: string, doc: string): EditorState => {
    const tab = store.tabs.find((t) => t.path === path)
    return EditorState.create({
      doc,
      // A reopened tab comes back at its saved caret instead of the top.
      selection: EditorSelection.cursor(tab ? cursorOffset(doc, tab.cursor) : 0),
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        indentOnInput(),
        bracketMatching(),
        highlightSelectionMatches(),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...completionKeymap,
          ...lintKeymap,
          indentWithTab,
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              props.onSave(path)
              return true
            },
          },
        ]),
        // Language and LSP load asynchronously and are swapped in here; the
        // state itself is installed synchronously so early keystrokes land.
        langCompartment.of([]),
        // After the compartment, so an LSP completion source (inside it)
        // takes precedence; without LSP this is the only one.
        autocompletion(),
        ...(store.settings.wordWrap ? [EditorView.lineWrapping] : []),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) props.onChange(path, u.state.doc.toString())
          if (u.selectionSet || u.docChanged) {
            const head = u.state.selection.main.head
            const line = u.state.doc.lineAt(head)
            props.onCursor(line.number, head - line.from + 1)
          }
        }),
        syntaxHighlighting(syntaxHighlight),
        themeCompartment.of(themeExtensions(isDark())),
        fontCompartment.of(fontTheme(store.settings.fontFamily)),
        indentCompartment.of(indentExtensions(effectiveIndent(doc, store.settings))),
        baseTheme,
      ],
    })
  }

  /** Reconfigures a compartment on the visible view and every cached tab state. */
  const applyToStates = (effects: StateEffect<unknown>) => {
    if (view && shown) {
      view.dispatch({ effects })
      states.set(shown, view.state)
    }
    for (const [path, state] of states) {
      if (path === shown) continue
      states.set(path, state.update({ effects }).state)
    }
  }

  /** Re-apply the theme facet to every cached tab state, live. */
  const applyTheme = (dark: boolean) => applyToStates(themeCompartment.reconfigure(themeExtensions(dark)))

  // The app toggles `.dark` on <html>; follow it without a rebuild.
  createEffect(
    () => document.documentElement,
    (root) => {
      const observer = new MutationObserver(() => applyTheme(root.classList.contains('dark')))
      observer.observe(root, { attributes: true, attributeFilter: ['class'] })
      onCleanup(() => observer.disconnect())
    },
  )

  // The font is a compartment, so a settings change retypes every cached tab
  // (and the visible one) without rebuilding any editor state.
  createEffect(
    () => store.settings.fontFamily,
    (family) => applyToStates(fontCompartment.reconfigure(fontTheme(family))),
  )

  // Indentation is inferred per file, so each cached tab gets its own effect:
  // the settings override only what was chosen explicitly.
  const applyIndent = () => {
    const docOf = (path: string) =>
      path === shown && view ? view.state.doc.toString() : (store.tabs.find((t) => t.path === path)?.doc ?? '')
    const reconfigure = (path: string) =>
      indentCompartment.reconfigure(indentExtensions(effectiveIndent(docOf(path), store.settings)))
    if (view && shown) {
      view.dispatch({ effects: reconfigure(shown) })
      states.set(shown, view.state)
    }
    for (const [path, state] of states) {
      if (path === shown) continue
      states.set(path, state.update({ effects: reconfigure(path) }).state)
    }
  }
  createEffect(
    () => [store.settings.indentStyle, store.settings.indentSize] as const,
    () => applyIndent(),
  )

  const loadLanguage = async (path: string, state: EditorState): Promise<void> => {
    const desc = LanguageDescription.matchFilename(languages, path)
    const [language, lsp] = await Promise.all([desc ? desc.load() : [], lspExtensionFor(path)])
    if (states.get(path) !== state) return // a newer state for this tab won
    const effects = langCompartment.reconfigure([language, lsp])
    states.set(path, state.update({ effects }).state)
    if (view && shown === path && view.state === state) view.dispatch({ effects })
  }

  /** Keeps the store's per-tab scroll offset current for the session. */
  const onScroll = () => {
    if (view && shown) props.onScroll(shown, view.scrollDOM.scrollTop)
  }

  const show = (path: string, doc: string): void => {
    if (!host) return
    view ??= new EditorView({ parent: host })
    const current = view
    if (!scrollListening) {
      scrollListening = true
      current.scrollDOM.addEventListener('scroll', onScroll, { passive: true })
    }
    if (shown && shown !== path) states.set(shown, current.state)
    shown = path
    for (const p of [...states.keys()]) {
      if (!props.openTabs.includes(p)) states.delete(p)
    }
    const state = states.get(path) ?? makeState(path, doc)
    states.set(path, state)
    current.setState(state)
    current.focus()
    // A reopened tab returns to its saved scroll offset.
    current.scrollDOM.scrollTop = store.tabs.find((t) => t.path === path)?.scroll ?? 0
    const head = state.selection.main.head
    const line = state.doc.lineAt(head)
    props.onCursor(line.number, head - line.from + 1)
    void loadLanguage(path, state)
  }

  createEffect(
    () => props.path,
    (path) => {
      show(path, props.doc)
    },
  )

  // External doc changes (reload from disk, watcher refresh of a clean tab)
  // rebuild the tab's state; local edits update the store from the same view,
  // so they always match and never get here.
  createEffect(
    () => [props.path, props.doc] as const,
    ([path, doc]) => {
      if (!view || !shown || shown !== path) return
      if (doc === view.state.doc.toString()) return
      states.delete(path)
      show(path, doc)
    },
  )

  // LSP and word wrap are baked into a tab's state at creation; when either
  // is toggled, drop the cached states and rebuild the visible one. The first
  // run is the initial value, not a change.
  let flagsApplied = false
  createEffect(
    () => [store.lspEnabled, store.settings.wordWrap] as const,
    () => {
      if (!flagsApplied) {
        flagsApplied = true
        return
      }
      states.clear()
      if (shown) show(shown, props.doc)
    },
  )

  // A search hit asks for its line once the tab is shown; the request is
  // consumed so it never jumps again later.
  createEffect(
    () => store.pendingReveal,
    (reveal) => {
      if (!reveal || !view || shown !== reveal.path) return
      const doc = view.state.doc
      const line = doc.line(Math.min(Math.max(1, reveal.line), doc.lines))
      view.dispatch({
        selection: { anchor: line.from },
        effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
      })
      view.focus()
      actions.consumeReveal()
    },
  )

  // Per-file zoom is a CSS variable on the host, so it never rebuilds a state.
  createEffect(
    () => props.zoom,
    (zoom) => {
      host?.style.setProperty('--file-zoom', String(zoom))
    },
  )

  onCleanup(() => {
    view?.scrollDOM.removeEventListener('scroll', onScroll)
    view?.destroy()
  })

  return <div class="min-h-0 min-w-0 flex-1" ref={host} />
}
