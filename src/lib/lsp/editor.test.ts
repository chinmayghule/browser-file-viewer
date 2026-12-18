import { describe, expect, it, vi } from 'vitest';
import {
  createLspEditor,
  MODEL_URI_AUTHORITY,
  MODEL_URI_SCHEME,
} from './editor';
import type { LspEditorOptions } from './editor';
import type { MonacoApi } from './types';

function createHarness() {
  const model = {
    getValue: vi.fn(() => 'const value = 1;'),
    setValue: vi.fn(),
    dispose: vi.fn(),
  };
  const contentSizeListener = { dispose: vi.fn() };
  const editor = {
    getContentHeight: vi.fn(() => 120),
    onDidContentSizeChange: vi.fn(() => contentSizeListener),
    layout: vi.fn(),
    updateOptions: vi.fn(),
    dispose: vi.fn(),
  };
  const uriFrom = vi.fn(
    (parts: { scheme: string; authority?: string; path: string }) => parts,
  );
  const monaco = {
    Uri: { from: uriFrom },
    editor: {
      getModel: vi.fn(() => null),
      createModel: vi.fn(
        (_value: string, _language?: string, _uri?: unknown) => model,
      ),
      create: vi.fn((_container: HTMLElement, _options?: unknown) => editor),
      setTheme: vi.fn(),
    },
  };
  return {
    monaco: monaco as unknown as MonacoApi,
    raw: monaco,
    model,
    editor,
    contentSizeListener,
  };
}

const OPTIONS: LspEditorOptions = {
  value: 'const value = 1;',
  languageId: 'typescript',
  fallbackFileName: 'untitled.ts',
  path: 'src/app.tsx',
  fontSize: 16,
  wordWrap: true,
  theme: 'dark',
};

describe('createLspEditor', () => {
  it('creates a model for the file path and a read-only editor', () => {
    const harness = createHarness();
    const container = document.createElement('div');

    createLspEditor(harness.monaco, container, OPTIONS);

    expect(harness.raw.Uri.from).toHaveBeenCalledWith({
      scheme: MODEL_URI_SCHEME,
      authority: MODEL_URI_AUTHORITY,
      path: '/src/app.tsx',
    });
    expect(harness.raw.editor.createModel).toHaveBeenCalledWith(
      OPTIONS.value,
      'typescript',
      expect.anything(),
    );
    expect(harness.raw.editor.setTheme).toHaveBeenCalledWith('vs-dark');
    expect(harness.raw.editor.create.mock.calls[0][1]).toMatchObject({
      readOnly: true,
      lineNumbers: 'on',
      fontSize: 16,
      wordWrap: 'on',
    });
    expect(container.style.height).toBe('120px');
  });

  it('falls back to the language file name without a project path', () => {
    const harness = createHarness();

    createLspEditor(harness.monaco, document.createElement('div'), {
      ...OPTIONS,
      path: null,
      theme: 'light',
    });

    expect(harness.raw.Uri.from).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/untitled.ts' }),
    );
    expect(harness.raw.editor.setTheme).toHaveBeenCalledWith('vs');
  });

  it('updates the value only when it differs from the model', () => {
    const harness = createHarness();
    const handle = createLspEditor(harness.monaco, document.createElement('div'), OPTIONS);

    handle.updateValue('const value = 1;');
    expect(harness.model.setValue).not.toHaveBeenCalled();

    handle.updateValue('let next = 2;');
    expect(harness.model.setValue).toHaveBeenCalledWith('let next = 2;');
  });

  it('maps word wrap and font size to editor options', () => {
    const harness = createHarness();
    const handle = createLspEditor(harness.monaco, document.createElement('div'), OPTIONS);

    handle.updateOptions({ fontSize: 12, wordWrap: false });

    expect(harness.editor.updateOptions).toHaveBeenCalledWith({
      fontSize: 12,
      wordWrap: 'off',
    });
  });

  it('switches the Monaco theme', () => {
    const harness = createHarness();
    const handle = createLspEditor(harness.monaco, document.createElement('div'), OPTIONS);

    handle.setTheme('light');

    expect(harness.raw.editor.setTheme).toHaveBeenLastCalledWith('vs');
  });

  it('disposes the height listener, the editor and then the model', () => {
    const harness = createHarness();
    const handle = createLspEditor(harness.monaco, document.createElement('div'), OPTIONS);

    handle.dispose();

    expect(harness.contentSizeListener.dispose).toHaveBeenCalledTimes(1);
    expect(harness.editor.dispose).toHaveBeenCalledTimes(1);
    expect(harness.model.dispose).toHaveBeenCalledTimes(1);
    expect(harness.editor.dispose.mock.invocationCallOrder[0]).toBeLessThan(
      harness.model.dispose.mock.invocationCallOrder[0],
    );
  });
});
