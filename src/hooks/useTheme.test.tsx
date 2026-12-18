import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThemeMode } from '../lib/types';
import { useTheme } from './useTheme';

let mediaMatches = false;
let changeListener: EventListenerOrEventListenerObject | null = null;

function installMatchMedia() {
  const query = {
    get matches() {
      return mediaMatches;
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: vi.fn(
      (type: string, listener: EventListenerOrEventListenerObject) => {
        if (type === 'change') changeListener = listener;
      },
    ),
    removeEventListener: vi.fn(
      (type: string, listener: EventListenerOrEventListenerObject) => {
        if (type === 'change' && listener === changeListener) {
          changeListener = null;
        }
      },
    ),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => query));
  return query;
}

describe('useTheme', () => {
  beforeEach(() => {
    mediaMatches = false;
    changeListener = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-theme');
  });

  it('sets data-theme for explicit light and dark themes', () => {
    installMatchMedia();
    const { rerender } = renderHook(
      ({ theme }: { theme: ThemeMode }) => useTheme(theme),
      { initialProps: { theme: 'light' } },
    );

    expect(document.documentElement.dataset.theme).toBe('light');

    rerender({ theme: 'dark' });
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('resolves system from matchMedia', () => {
    mediaMatches = true;
    installMatchMedia();

    const { result } = renderHook(() => useTheme('system'));

    expect(result.current).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('reacts to system changes and unsubscribes on unmount', () => {
    installMatchMedia();
    const { result, unmount } = renderHook(() => useTheme('system'));

    expect(result.current).toBe('light');
    expect(changeListener).not.toBeNull();

    act(() => {
      mediaMatches = true;
      if (typeof changeListener === 'function') {
        changeListener(Object.assign(new Event('change'), { matches: true }));
      }
    });

    expect(result.current).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    unmount();
    expect(changeListener).toBeNull();
  });
});
