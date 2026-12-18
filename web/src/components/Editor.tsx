import { createEffect, onCleanup } from 'solid-js'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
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

type Props = {
  path: string
  doc: string
  onChange: (path: string, doc: string) => void
  onSave: (path: string) => void
}

/**
 * One EditorView for the whole app; each tab keeps its own EditorState
 * (undo history, selection, scroll) in a map keyed by path.
 */
export function Editor(props: Props) {
  let host: HTMLDivElement | undefined
  let view: EditorView | undefined
  const states = new Map<string, EditorState>()
  const language = new Compartment()
  let shown = ''
  let seq = 0

  const theme = EditorView.theme({
    '&': { height: '100%' },
    '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--mono)', fontSize: '13px' },
    '.cm-content': { minHeight: '100%' },
  })

  const makeState = (path: string, doc: string): EditorState =>
    EditorState.create({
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
        autocompletion(),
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
        language.of([]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) props.onChange(path, u.state.doc.toString())
        }),
        theme,
      ],
    })

  const show = async (path: string, doc: string): Promise<void> => {
    if (!host) return
    view ??= new EditorView({ parent: host })
    const current = view
    const my = ++seq
    if (shown && shown !== path) states.set(shown, current.state)
    shown = path
    let state = states.get(path) ?? makeState(path, doc)
    const desc = LanguageDescription.matchFilename(languages, path)
    const lang: Extension = desc ? await desc.load() : []
    if (my !== seq) return // a newer tab switch won the race
    state = state.update({ effects: language.reconfigure(lang) }).state
    current.setState(state)
    current.focus()
  }

  createEffect(
    () => props.path,
    (path) => {
      void show(path, props.doc)
    },
  )

  onCleanup(() => view?.destroy())

  return <div class="editor-host" ref={host} />
}
