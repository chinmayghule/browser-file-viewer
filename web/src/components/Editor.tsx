import { createEffect, onCleanup } from 'solid-js'
import { Compartment, EditorState } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput, LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { autocompletion, completionKeymap } from '@codemirror/autocomplete'
import { lintKeymap } from '@codemirror/lint'
import { lspExtensionFor } from '../lib/lsp'
import { store } from '../state/store'

type Props = {
  path: string
  doc: string
  openTabs: string[]
  zoom: number
  onChange: (path: string, doc: string) => void
  onSave: (path: string) => void
  onCursor: (line: number, col: number) => void
}

/**
 * One EditorView for the whole app; each tab keeps its own EditorState
 * (undo history, selection, LSP plugin) in a map keyed by path.
 */
export function Editor(props: Props) {
  let host: HTMLDivElement | undefined
  let view: EditorView | undefined
  const states = new Map<string, EditorState>()
  const langCompartment = new Compartment()
  let shown = ''

  const theme = EditorView.theme({
    '&': { height: '100%' },
    '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--mono)', fontSize: 'calc(var(--editor-font) * var(--file-zoom, 1))' },
    '.cm-content': { minHeight: '100%' },
  })

  const makeState = (path: string, doc: string): EditorState => {
    return EditorState.create({
      doc,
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
        theme,
      ],
    })
  }

  const loadLanguage = async (path: string, state: EditorState): Promise<void> => {
    const desc = LanguageDescription.matchFilename(languages, path)
    const [language, lsp] = await Promise.all([desc ? desc.load() : [], lspExtensionFor(path)])
    if (states.get(path) !== state) return // a newer state for this tab won
    const effects = langCompartment.reconfigure([language, lsp])
    states.set(path, state.update({ effects }).state)
    if (view && shown === path && view.state === state) view.dispatch({ effects })
  }

  const show = (path: string, doc: string): void => {
    if (!host) return
    view ??= new EditorView({ parent: host })
    const current = view
    if (shown && shown !== path) states.set(shown, current.state)
    shown = path
    for (const p of [...states.keys()]) {
      if (!props.openTabs.includes(p)) states.delete(p)
    }
    const state = states.get(path) ?? makeState(path, doc)
    states.set(path, state)
    current.setState(state)
    current.focus()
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

  // Per-file zoom is a CSS variable on the host, so it never rebuilds a state.
  createEffect(
    () => props.zoom,
    (zoom) => {
      host?.style.setProperty('--file-zoom', String(zoom))
    },
  )

  onCleanup(() => view?.destroy())

  return <div class="min-h-0 min-w-0 flex-1" ref={host} />
}
