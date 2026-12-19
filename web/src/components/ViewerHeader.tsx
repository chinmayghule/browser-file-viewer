import { Show } from 'solid-js'
import { actions, hasCodeView, isDirty, isMarkdown, isRasterImage, type Tab } from '../state/store'
import { FILE_ZOOM } from '../lib/constants'
import { ZoomControl } from './ZoomControl'

const MODE_BUTTON =
  'cursor-pointer px-1.5 py-0.5 text-[11px] leading-4 text-muted-foreground hover:text-foreground'

/** File chrome above the viewer: path, per-file zoom, reload and raw/preview. */
export function ViewerHeader(props: { tab: Tab }) {
  const preview = () => props.tab.mode === 'preview'

  const reload = () => {
    if (isDirty(props.tab) && !window.confirm(`Discard unsaved changes to ${props.tab.path}?`)) return
    void actions.reloadTab(props.tab.path)
  }

  return (
    <header class="flex items-center gap-2 border-b border-border bg-sidebar px-3 py-1">
      <span class="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" title={props.tab.path}>
        {props.tab.path}
      </span>
      <ZoomControl
        zoom={props.tab.zoom}
        onZoomIn={() => actions.zoomTab(props.tab.path, FILE_ZOOM.step)}
        onZoomOut={() => actions.zoomTab(props.tab.path, -FILE_ZOOM.step)}
        onZoomChange={(zoom) => actions.setTabZoom(props.tab.path, zoom)}
      />
      <Show when={!isRasterImage(props.tab.path)}>
        <button
          type="button"
          class="flex size-6 cursor-pointer items-center justify-center rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Reload file from disk"
          title="Reload file from disk"
          onClick={reload}
        >
          &#x27F3;
        </button>
      </Show>
      <Show when={hasCodeView(props.tab.path)}>
        <div
          class="flex rounded-md border border-border"
          role="group"
          aria-label={isMarkdown(props.tab.path) ? 'Markdown view' : 'Image view'}
        >
          <button
            type="button"
            class={`${MODE_BUTTON} rounded-l-[5px] ${preview() ? 'bg-accent text-foreground' : ''}`}
            aria-pressed={preview() ? 'true' : 'false'}
            onClick={() => {
              if (!preview()) actions.toggleMode(props.tab.path)
            }}
          >
            Preview
          </button>
          <button
            type="button"
            class={`${MODE_BUTTON} rounded-r-[5px] border-l border-border ${preview() ? '' : 'bg-accent text-foreground'}`}
            aria-pressed={preview() ? 'false' : 'true'}
            onClick={() => {
              if (preview()) actions.toggleMode(props.tab.path)
            }}
          >
            Raw
          </button>
        </div>
      </Show>
    </header>
  )
}
