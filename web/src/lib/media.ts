// The narrow-window breakpoint, shared with Tailwind's md (48rem = 768px).
// The layout itself adapts in CSS; this signal only routes interactions
// (the sidebar becomes a drawer under md), so no resize math lives here.
import { createSignal } from 'solid-js'

export const NARROW_QUERY = '(max-width: 767.98px)'

const media =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(NARROW_QUERY)
    : undefined

const [narrow, setNarrow] = createSignal(media?.matches ?? false)

media?.addEventListener('change', (event) => setNarrow(event.matches))

/** True while the viewport is narrower than the md breakpoint. */
export { narrow }
