import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonacoBundle } from './types';

const createMonacoBundle = vi.hoisted(() => vi.fn());

vi.mock('./monaco', () => ({ createMonacoBundle }));

import { canUseLsp, loadMonaco, resetMonacoLoader } from './loader';

const FAKE_BUNDLE = { monaco: {} } as unknown as MonacoBundle;

beforeEach(() => {
  resetMonacoLoader();
  createMonacoBundle.mockReset();
  vi.stubGlobal('Worker', class Worker {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('canUseLsp', () => {
  it('is false when the environment has no Web Workers', () => {
    vi.unstubAllGlobals();
    expect(canUseLsp()).toBe(false);
  });

  it('is true when Web Workers exist', () => {
    expect(canUseLsp()).toBe(true);
  });
});

describe('loadMonaco', () => {
  it('never imports Monaco without Web Workers', async () => {
    vi.unstubAllGlobals();
    await expect(loadMonaco()).resolves.toBeNull();
    expect(createMonacoBundle).not.toHaveBeenCalled();
  });

  it('imports the bundle once and reuses the promise', async () => {
    createMonacoBundle.mockReturnValue(FAKE_BUNDLE);

    const [first, second] = await Promise.all([loadMonaco(), loadMonaco()]);

    expect(first).toBe(FAKE_BUNDLE);
    expect(second).toBe(FAKE_BUNDLE);
    expect(createMonacoBundle).toHaveBeenCalledTimes(1);
  });

  it('falls back to null and caches the failure', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    createMonacoBundle.mockRejectedValue(new Error('chunk failed'));

    await expect(loadMonaco()).resolves.toBeNull();
    await expect(loadMonaco()).resolves.toBeNull();

    expect(createMonacoBundle).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
