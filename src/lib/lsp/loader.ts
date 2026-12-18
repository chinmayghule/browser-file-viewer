import type { MonacoBundle } from './types';

/**
 * Monaco needs Web Workers. Feature-detect instead of assuming: without a
 * Worker constructor the static highlighter stays in charge.
 */
export function canUseLsp(): boolean {
  return typeof Worker !== 'undefined';
}

let bundlePromise: Promise<MonacoBundle | null> | undefined;

/**
 * Load Monaco once per session, on demand. A failed load resolves to null so
 * the caller falls back to the static highlighter, and the failure is cached
 * so a broken chunk is not retried on every render.
 */
export function loadMonaco(): Promise<MonacoBundle | null> {
  if (!canUseLsp()) return Promise.resolve(null);
  bundlePromise ??= import('./monaco')
    .then((module) => module.createMonacoBundle())
    .catch((error: unknown) => {
      console.error('Could not load the TypeScript editor; using plain highlighting.', error);
      return null;
    });
  return bundlePromise;
}

/** Test hook: forget the cached load result. */
export function resetMonacoLoader(): void {
  bundlePromise = undefined;
}
