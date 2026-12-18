import { useEffect, useState } from 'react';
import type { ThemeMode } from '../lib/types';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function getDarkQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  return window.matchMedia(DARK_QUERY);
}

/**
 * Resolve a theme preference to a concrete theme and apply it to the document.
 * `system` follows `prefers-color-scheme` live; the listener only exists while
 * that mode is selected.
 */
export function useTheme(theme: ThemeMode): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState(() => getDarkQuery()?.matches ?? false);

  useEffect(() => {
    if (theme !== 'system') return;
    const query = getDarkQuery();
    if (!query) return;

    setSystemDark(query.matches);
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [theme]);

  const resolved: 'light' | 'dark' =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  return resolved;
}
