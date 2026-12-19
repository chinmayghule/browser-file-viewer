import { store } from '../state/store'

/**
 * True when UI motion should play. The explicit setting wins; "system"
 * follows the OS media query. Non-browser (test) environments allow motion.
 */
export function motionEnabled(): boolean {
  const preference = store.settings.motion
  if (preference === 'reduce') return false
  if (preference === 'full') return true
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
