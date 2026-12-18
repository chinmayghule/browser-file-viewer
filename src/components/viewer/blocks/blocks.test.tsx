import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseMarkdownBlocks, sanitizeSvg } from '../../../lib/markdown';
import { CodeBlock } from './CodeBlock';
import { MermaidBlock } from './MermaidBlock';
import { SvgBlock } from './SvgBlock';
import { TableBlock } from './TableBlock';

const mermaidMock = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
}));

vi.mock('mermaid', () => ({ default: mermaidMock }));

const HEADER = [
  { html: '<strong>Name</strong>', align: 'left' as const },
  { html: 'Count', align: 'right' as const },
];
const ROWS = [
  [
    { html: 'alpha', align: 'left' as const },
    { html: '1', align: 'right' as const },
  ],
];

describe('TableBlock', () => {
  it('renders a real table with header, body and alignment', () => {
    render(<TableBlock header={HEADER} rows={ROWS} />);

    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: '1' })).toHaveStyle({ textAlign: 'right' });
    expect(within(table).getByRole('cell', { name: 'alpha' })).toHaveClass('border');
  });

  it('shows top and bottom scrollbar strips when content overflows', () => {
    const originalScrollWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'scrollWidth',
    );
    const originalClientWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'clientWidth',
    );
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get: () => 640,
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 320,
    });

    try {
      render(<TableBlock header={HEADER} rows={ROWS} />);
      expect(
        screen.getByRole('group', { name: 'Table horizontal scrollbar (top)' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('group', { name: 'Table horizontal scrollbar (bottom)' }),
      ).toBeInTheDocument();
    } finally {
      if (originalScrollWidth) {
        Object.defineProperty(HTMLElement.prototype, 'scrollWidth', originalScrollWidth);
      } else {
        delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;
      }
      if (originalClientWidth) {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
      } else {
        delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
      }
    }
  });
});

describe('CodeBlock', () => {
  it('toggles word wrap', async () => {
    const user = userEvent.setup();
    const { container } = render(<CodeBlock code="const value = 1;" language="ts" />);

    const toggle = screen.getByRole('button', { name: 'Wrap lines' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('pre')).toHaveClass('whitespace-pre');

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('pre')).toHaveClass('whitespace-pre-wrap');
  });

  it('opens the code block in a fullscreen dialog', async () => {
    const user = userEvent.setup();
    render(<CodeBlock code="const value = 1;" language="ts" />);

    await user.click(screen.getByRole('button', { name: 'Open fullscreen: Code · ts' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Code · ts')).toBeInTheDocument();
    expect(dialog.querySelector('pre')?.textContent).toContain('const value = 1;');
  });
});

describe('MermaidBlock', () => {
  beforeEach(() => {
    mermaidMock.initialize.mockClear();
    mermaidMock.render.mockReset();
  });

  it('renders a diagram after lazy-loading mermaid', async () => {
    mermaidMock.render.mockResolvedValue({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>flow</text></svg>',
    });

    render(<MermaidBlock code="graph TD; A-->B" />);

    expect(await screen.findByText('flow')).toBeInTheDocument();
    expect(mermaidMock.initialize).toHaveBeenCalledTimes(1);
    expect(mermaidMock.render).toHaveBeenCalledWith(expect.stringMatching(/^mermaid-/), 'graph TD; A-->B');
  });

  it('does not touch mermaid for a plain code block', () => {
    render(<CodeBlock code="graph TD" language="text" />);
    expect(mermaidMock.render).not.toHaveBeenCalled();
    expect(mermaidMock.initialize).not.toHaveBeenCalled();
  });

  it('shows the code and a note when rendering fails', async () => {
    mermaidMock.render.mockRejectedValue(new Error('Parse error'));

    render(<MermaidBlock code="not a diagram" />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be rendered/i);
    expect(screen.getByText('not a diagram')).toBeInTheDocument();
  });
});

describe('SvgBlock', () => {
  it('renders sanitized SVG without scripts or event handlers', () => {
    const [block] = parseMarkdownBlocks(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle r="4"/></svg>',
    );
    if (block?.kind !== 'svg') throw new Error('expected svg block');

    const { container } = render(<SvgBlock svg={block.svg} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('svg')?.getAttribute('onload')).toBeNull();
    expect(container.querySelector('circle')).not.toBeNull();
  });

  it('offers zoom and pan controls in the fullscreen overlay', async () => {
    const user = userEvent.setup();
    const svg = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    );
    render(<SvgBlock svg={svg} />);

    await user.click(screen.getByRole('button', { name: 'Open fullscreen: SVG' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByRole('toolbar', { name: 'SVG Zoom and pan' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Pan left' })).toBeInTheDocument();
  });
});
