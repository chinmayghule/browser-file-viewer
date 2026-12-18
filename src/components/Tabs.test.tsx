import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenTab } from '../lib/types';
import { DEFAULT_SETTINGS, useViewerStore } from '../state/store';
import { Tabs } from './Tabs';

const tabs: OpenTab[] = [
  { path: 'src/app.ts', name: 'app.ts', mode: 'code' },
  { path: 'readme.md', name: 'readme.md', mode: 'preview' },
];

beforeEach(() => {
  localStorage.clear();
  useViewerStore.setState({
    project: null,
    tree: null,
    tabs: [],
    activePath: null,
    contents: {},
    loading: false,
    error: null,
    settings: DEFAULT_SETTINGS,
    fileZooms: {},
    sidebarOpen: true,
  });
});

describe('Tabs', () => {
  it('renders only the sidebar toggle when there are no open tabs', () => {
    render(<Tabs />);
    expect(
      screen.getByRole('button', { name: 'Toggle sidebar' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('toggles the sidebar from the toggle button', async () => {
    const user = userEvent.setup();
    render(<Tabs />);
    await user.click(screen.getByRole('button', { name: 'Toggle sidebar' }));
    expect(useViewerStore.getState().sidebarOpen).toBe(false);
  });

  it('shows open tabs and marks the active one', () => {
    useViewerStore.setState({ tabs, activePath: 'readme.md' });
    render(<Tabs />);

    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: 'readme.md' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'app.ts' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it('activates a tab on click', async () => {
    const user = userEvent.setup();
    useViewerStore.setState({ tabs, activePath: 'readme.md' });
    render(<Tabs />);

    await user.click(screen.getByRole('tab', { name: 'app.ts' }));

    expect(useViewerStore.getState().activePath).toBe('src/app.ts');
    expect(screen.getByRole('tab', { name: 'app.ts' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('shows scroll buttons when the strip overflows', () => {
    const widthSpy = vi
      .spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('tab-strip') ? 800 : 0;
      });
    const clientSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('tab-strip') ? 400 : 0;
      });
    useViewerStore.setState({ tabs, activePath: 'readme.md' });
    render(<Tabs />);

    expect(
      screen.getByRole('button', { name: 'Scroll tabs right' }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: 'Scroll tabs left' }),
    ).toBeDisabled();

    widthSpy.mockRestore();
    clientSpy.mockRestore();
  });

  it('closes a tab from its close button', async () => {
    const user = userEvent.setup();
    useViewerStore.setState({ tabs, activePath: 'readme.md' });
    render(<Tabs />);

    await user.click(screen.getByRole('button', { name: 'Close readme.md' }));

    expect(useViewerStore.getState().tabs.map((tab) => tab.path)).toEqual([
      'src/app.ts',
    ]);
    expect(screen.queryByRole('tab', { name: 'readme.md' })).not.toBeInTheDocument();
    expect(useViewerStore.getState().activePath).toBe('src/app.ts');
  });
});
