import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lspLanguageFor } from '../../lib/lsp/languages';
import type { LspEditorProps, MonacoApi, MonacoBundle } from '../../lib/lsp/types';

const loadMonaco = vi.hoisted(() => vi.fn());

vi.mock('../../lib/lsp/loader', () => ({ loadMonaco }));

import { LspCodeEditor } from './LspCodeEditor';

function makeModel() {
  return { getValue: vi.fn(() => ''), setValue: vi.fn(), dispose: vi.fn() };
}

function makeEditor() {
  return {
    getContentHeight: vi.fn(() => 100),
    onDidContentSizeChange: vi.fn(() => ({ dispose: vi.fn() })),
    layout: vi.fn(),
    updateOptions: vi.fn(),
    dispose: vi.fn(),
  };
}

function fakeBundle() {
  const models: Array<ReturnType<typeof makeModel>> = [];
  const editors: Array<ReturnType<typeof makeEditor>> = [];
  const createModel = vi.fn(() => {
    const model = makeModel();
    models.push(model);
    return model;
  });
  const create = vi.fn(() => {
    const editor = makeEditor();
    editors.push(editor);
    return editor;
  });
  const monaco = {
    Uri: { from: vi.fn((parts: unknown) => parts) },
    editor: { getModel: vi.fn(() => null), createModel, create, setTheme: vi.fn() },
  };
  return {
    bundle: { monaco: monaco as unknown as MonacoApi } as MonacoBundle,
    models,
    editors,
    createModel,
  };
}

function props(overrides: Partial<LspEditorProps> = {}): LspEditorProps {
  return {
    code: 'const x = 1;',
    language: lspLanguageFor('typescript')!,
    path: 'src/app.ts',
    fontSize: 14,
    wordWrap: false,
    fallback: <span>static fallback</span>,
    ...overrides,
  };
}

beforeEach(() => {
  loadMonaco.mockReset();
});

afterEach(() => {
  document.documentElement.classList.remove('dark');
});

describe('LspCodeEditor', () => {
  it('shows the static fallback while Monaco loads', () => {
    loadMonaco.mockReturnValue(new Promise(() => {}));
    render(<LspCodeEditor {...props()} />);

    expect(screen.getByText('static fallback')).toBeInTheDocument();
    expect(screen.queryByTestId('lsp-code-editor')).not.toBeInTheDocument();
  });

  it('keeps the fallback when Monaco cannot load', async () => {
    loadMonaco.mockResolvedValue(null);
    render(<LspCodeEditor {...props()} />);

    await waitFor(() => expect(loadMonaco).toHaveBeenCalledTimes(1));
    expect(screen.getByText('static fallback')).toBeInTheDocument();
    expect(screen.queryByTestId('lsp-code-editor')).not.toBeInTheDocument();
  });

  it('creates the editor and disposes it on unmount', async () => {
    const harness = fakeBundle();
    loadMonaco.mockResolvedValue(harness.bundle);
    const { unmount } = render(<LspCodeEditor {...props()} />);

    await waitFor(() => expect(screen.getByTestId('lsp-code-editor')).toBeInTheDocument());
    expect(screen.queryByText('static fallback')).not.toBeInTheDocument();

    unmount();

    expect(harness.editors[0].dispose).toHaveBeenCalledTimes(1);
    expect(harness.models[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('follows the document theme', async () => {
    const harness = fakeBundle();
    loadMonaco.mockResolvedValue(harness.bundle);
    render(<LspCodeEditor {...props()} />);

    await waitFor(() => expect(screen.getByTestId('lsp-code-editor')).toBeInTheDocument());

    act(() => document.documentElement.classList.add('dark'));

    await waitFor(() =>
      expect(harness.bundle.monaco.editor.setTheme).toHaveBeenLastCalledWith('vs-dark'),
    );
  });

  it('disposes the old model and creates one for the next file', async () => {
    const harness = fakeBundle();
    loadMonaco.mockResolvedValue(harness.bundle);
    const { rerender } = render(<LspCodeEditor {...props()} />);

    await waitFor(() => expect(screen.getByTestId('lsp-code-editor')).toBeInTheDocument());
    rerender(<LspCodeEditor {...props({ path: 'src/other.ts' })} />);

    await waitFor(() => expect(harness.createModel).toHaveBeenCalledTimes(2));
    expect(harness.models[0].dispose).toHaveBeenCalledTimes(1);
    expect(harness.models[1].dispose).not.toHaveBeenCalled();
  });
});
