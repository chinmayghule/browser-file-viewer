import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ViewerProps } from '../../lib/types';
import { Viewer } from './Viewer';

function props(overrides: Partial<ViewerProps> = {}): ViewerProps {
  return {
    path: 'docs/readme.md',
    name: 'readme.md',
    content: '# Hello',
    mode: 'preview',
    fontSize: 14,
    wordWrap: false,
    onToggleMode: vi.fn(),
    ...overrides,
  };
}

describe('Viewer', () => {
  it('renders the markdown preview and toggles mode', async () => {
    const user = userEvent.setup();
    const onToggleMode = vi.fn();
    render(<Viewer {...props({ onToggleMode })} />);

    expect(screen.getByRole('heading', { name: 'Hello' })).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Preview' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(toggle);
    expect(onToggleMode).toHaveBeenCalledTimes(1);
  });

  it('shows the code view for markdown in code mode', () => {
    const { container } = render(<Viewer {...props({ mode: 'code' })} />);

    expect(screen.queryByRole('heading', { name: 'Hello' })).not.toBeInTheDocument();
    expect(container.querySelector('.code-view')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Preview' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('shows the full path with a title attribute', () => {
    render(
      <Viewer
        {...props({ path: 'src/lib/app.ts', name: 'app.ts', content: 'const x = 1;', mode: 'code' })}
      />,
    );

    expect(screen.getByText('src/lib/app.ts')).toHaveAttribute('title', 'src/lib/app.ts');
  });

  it('hides the mode toggle for non-markdown files', () => {
    render(
      <Viewer
        {...props({ path: 'src/app.ts', name: 'app.ts', content: 'const x = 1;', mode: 'code' })}
      />,
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows a placeholder for binary files', () => {
    render(
      <Viewer {...props({ path: 'assets/logo.png', name: 'logo.png', content: '', mode: 'code' })} />,
    );

    expect(screen.getByText('Binary file - preview not available.')).toBeInTheDocument();
  });

  it('reports font size changes from the toolbar', async () => {
    const user = userEvent.setup();
    const onFontSizeDelta = vi.fn();
    render(<Viewer {...props({ onFontSizeDelta })} />);

    await user.click(screen.getByRole('button', { name: 'Increase font size' }));
    await user.click(screen.getByRole('button', { name: 'Decrease font size' }));

    expect(onFontSizeDelta).toHaveBeenNthCalledWith(1, 1);
    expect(onFontSizeDelta).toHaveBeenNthCalledWith(2, -1);
  });

  it('renders line numbers and applies word wrap in the code view', () => {
    const { container } = render(
      <Viewer
        {...props({
          path: 'src/app.ts',
          name: 'app.ts',
          content: 'a\nb\nc',
          mode: 'code',
          wordWrap: true,
        })}
      />,
    );

    expect(container.querySelector('.code-view-gutter')?.textContent).toBe('1\n2\n3');
    expect(container.querySelector('.code-view--wrap')).not.toBeNull();
  });
});
