import { createEffect, createSignal, Show } from 'solid-js'
import { api } from '../state/store'

/**
 * The one preview path for SVG and raster images: the server streams the
 * bytes from /api/raw, the browser decodes them. An <img> never runs scripts
 * embedded in an SVG, so no sanitizer is needed here.
 */
export function ImagePreview(props: { path: string; zoom: number }) {
  const [failed, setFailed] = createSignal(false)
  const name = () => props.path.slice(props.path.lastIndexOf('/') + 1)

  // The component is reused across tabs: a new path gets a fresh attempt.
  createEffect(
    () => props.path,
    () => {
      setFailed(false)
    },
  )

  return (
    <div class="image-preview" role="region" aria-label={`${name()} preview`}>
      <Show when={!failed()} fallback={<p class="image-error" role="alert">Could not load {name()}.</p>}>
        <img
          src={api.rawURL(props.path)}
          alt={name()}
          style={{ zoom: String(props.zoom) }}
          onError={() => setFailed(true)}
        />
      </Show>
    </div>
  )
}
