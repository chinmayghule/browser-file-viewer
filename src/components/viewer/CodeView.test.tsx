import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LspEditorProps } from '../../lib/lsp/types';
import { useViewerStore } from '../../state/store';

const LspCodeEditor = vi.hoisted(() => vi.fn((_props: unknown) => null as unknown));

vi.mock('./LspCodeEditor', () => ({ LspCodeEditor }));

import { CodeView } from './CodeView';

beforeEach(() => {
  LspCodeEditor.mockReset();
  LspCodeEditor.mockImplementation(() => null);
  useViewerStore.setState({ activePath: null });
});

describe('CodeView', () => {
  it('keeps the static highlighter for non-TS languages', () => {
    const { container } = render(
      <CodeView code={'print(1)\nprint(2)'} language="python" fontSize={13} wordWrap={false} />,
    );

    expect(LspCodeEditor).not.toHaveBeenCalled();
    expect(container.querySelector('.code-view-gutter')?.textContent).toBe('1\n2');
    expect(container.querySelector('.code-view--wrap')).toBeNull();
  });

  it('keeps word wrap in the static view', () => {
    const { container } = render(
      <CodeView code={'a\nb'} language="python" fontSize={13} wordWrap />,
    );

    expect(container.querySelector('.code-view--wrap')).not.toBeNull();
  });

  it('hands TS files to the Monaco editor with the project path', () => {
    useViewerStore.setState({ activePath: 'src/app.tsx' });
    LspCodeEditor.mockImplementation((props: unknown) => {
      const { fallback } = props as LspEditorProps;
      return fallback;
    });

    render(<CodeView code="const x = 1" language="typescript" fontSize={18} wordWrap />);

    expect(LspCodeEditor).toHaveBeenCalledTimes(1);
    const passed = LspCodeEditor.mock.calls[0][0] as LspEditorProps;
    expect(passed.language).toEqual({
      monacoLanguageId: 'typescript',
      fallbackFileName: 'untitled.ts',
    });
    expect(passed.path).toBe('src/app.tsx');
    expect(passed.fontSize).toBe(18);
    expect(passed.wordWrap).toBe(true);
  });

  it('maps JavaScript to the JavaScript language service', () => {
    render(<CodeView code="const x = 1" language="javascript" fontSize={14} wordWrap={false} />);

    const passed = LspCodeEditor.mock.calls[0][0] as LspEditorProps;
    expect(passed.language.monacoLanguageId).toBe('javascript');
  });
});
