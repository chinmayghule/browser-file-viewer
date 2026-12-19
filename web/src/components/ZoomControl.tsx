import { createSignal, Show } from 'solid-js'
import { FILE_ZOOM } from '../lib/constants'

type Props = {
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomChange: (zoom: number) => void
}

const CONTROL =
  'flex size-5 items-center justify-center rounded-sm text-sm leading-none text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40 cursor-pointer'

/** Per-file zoom: [+ ] [ 75% ] [-], percentage editable in place. */
export function ZoomControl(props: Props) {
  const [editing, setEditing] = createSignal(false)
  const [draft, setDraft] = createSignal('')
  const percent = () => Math.round(props.zoom * 100)

  const commit = () => {
    const value = Number.parseInt(draft(), 10)
    if (Number.isFinite(value)) props.onZoomChange(value / 100)
    setEditing(false)
  }

  return (
    <div
      class="flex items-center gap-0.5 rounded-md border border-border bg-muted/40 px-0.5"
      role="group"
      aria-label="File zoom"
    >
      <button
        type="button"
        class={CONTROL}
        aria-label="Zoom in"
        title="Zoom in"
        disabled={props.zoom >= FILE_ZOOM.max}
        onClick={props.onZoomIn}
      >
        +
      </button>
      <Show
        when={editing()}
        fallback={
          <button
            type="button"
            class="h-5 w-11 cursor-pointer rounded-sm text-center font-mono text-[11px] tabular-nums hover:bg-accent"
            aria-label={`Zoom ${percent()}%, click to edit`}
            title={`Zoom ${percent()}% (click to edit, ${Math.round(FILE_ZOOM.min * 100)}-${Math.round(FILE_ZOOM.max * 100)}%)`}
            onClick={() => {
              setDraft(String(percent()))
              setEditing(true)
            }}
          >
            {percent()}%
          </button>
        }
      >
        <input
          class="h-5 w-11 rounded-sm border border-border bg-background px-1 text-center font-mono text-[11px] tabular-nums outline-none focus-visible:border-ring"
          aria-label="Zoom percentage"
          inputmode="numeric"
          value={draft()}
          ref={(el) => {
            el.focus()
            el.select()
          }}
          onInput={(e) => {
            setDraft(e.currentTarget.value)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') commit()
            else if (e.key === 'Escape') setEditing(false)
          }}
        />
      </Show>
      <button
        type="button"
        class={CONTROL}
        aria-label="Zoom out"
        title="Zoom out"
        disabled={props.zoom <= FILE_ZOOM.min}
        onClick={props.onZoomOut}
      >
        &minus;
      </button>
    </div>
  )
}
