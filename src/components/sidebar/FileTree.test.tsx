import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileNode, ProjectMode, ProjectSource } from '../../lib/types';
import { DEFAULT_SETTINGS, useViewerStore } from '../../state/store';
import { FileTree } from './FileTree';

const tree: FileNode = {
  name: 'demo',
  path: '',
  kind: 'directory',
  children: [
    {
      name: 'src',
      path: 'src',
      kind: 'directory',
      children: [
        { name: 'app.ts', path: 'src/app.ts', kind: 'file' },
        { name: 'util.ts', path: 'src/util.ts', kind: 'file' },
      ],
    },
    { name: 'readme.md', path: 'readme.md', kind: 'file' },
  ],
};

function makeProject(mode: ProjectMode = 'snapshot'): ProjectSource {
  return { name: 'demo', mode, root: null, files: new Map() };
}

function makeLargeTree(count: number): FileNode {
  return {
    name: 'large',
    path: '',
    kind: 'directory',
    children: Array.from({ length: count }, (_, index) => ({
      name: `file-${index}.txt`,
      path: `file-${index}.txt`,
      kind: 'file' as const,
    })),
  };
}

const originalActions = {
  loadDirectory: useViewerStore.getState().loadDirectory,
  moveEntry: useViewerStore.getState().moveEntry,
};

beforeEach(() => {
  localStorage.clear();
  useViewerStore.setState({
    project: makeProject(),
    tree,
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

afterEach(() => {
  useViewerStore.setState(originalActions);
});

describe('FileTree', () => {
  it('renders the root children and expands directories on click and keyboard', async () => {
    const user = userEvent.setup();
    render(<FileTree tree={tree} />);

    expect(screen.getByRole('treeitem', { name: 'src' })).toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: 'readme.md' })).toBeInTheDocument();
    expect(screen.queryByRole('treeitem', { name: 'app.ts' })).not.toBeInTheDocument();

    await user.click(screen.getByText('src'));
    expect(screen.getByRole('treeitem', { name: 'app.ts' })).toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: 'app.ts' })).toHaveAttribute(
      'aria-level',
      '2',
    );
    expect(screen.getByRole('treeitem', { name: 'src' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    screen.getByRole('treeitem', { name: 'src' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.queryByRole('treeitem', { name: 'app.ts' })).not.toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: 'src' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('opens a file in a tab when a file row is clicked', async () => {
    const user = userEvent.setup();
    useViewerStore.setState({
      tabs: [{ path: 'readme.md', name: 'readme.md', mode: 'preview' }],
    });
    render(<FileTree tree={tree} />);

    await user.click(screen.getByText('readme.md'));

    expect(useViewerStore.getState().activePath).toBe('readme.md');
    expect(screen.getByRole('treeitem', { name: 'readme.md' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows rename only in handle mode and cancels on Escape', async () => {
    const user = userEvent.setup();
    render(<FileTree tree={tree} />);

    expect(
      screen.queryByRole('button', { name: 'Rename readme.md' }),
    ).not.toBeInTheDocument();

    act(() => {
      useViewerStore.setState({ project: makeProject('handle') });
    });

    await user.click(screen.getByRole('button', { name: 'Rename readme.md' }));
    const input = screen.getByRole('textbox', { name: 'Rename readme.md' });
    expect(input).toHaveValue('readme.md');

    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('textbox', { name: 'Rename readme.md' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Rename readme.md' }),
    ).toBeInTheDocument();
  });

  it('commits a rename on Enter', async () => {
    const user = userEvent.setup();
    const moveEntry = vi.fn(async () => {});
    useViewerStore.setState({ project: makeProject('handle'), moveEntry });
    render(<FileTree tree={tree} />);

    await user.click(screen.getByRole('button', { name: 'Rename readme.md' }));
    const input = screen.getByRole('textbox', { name: 'Rename readme.md' });
    await user.clear(input);
    await user.type(input, 'notes.md{Enter}');

    expect(moveEntry).toHaveBeenCalledWith('readme.md', '', 'notes.md');
  });

  it('asks before renaming a folder, then moves it', async () => {
    const user = userEvent.setup();
    const moveEntry = vi.fn(async () => {});
    useViewerStore.setState({ project: makeProject('handle'), moveEntry });
    render(<FileTree tree={tree} />);

    await user.click(screen.getByRole('button', { name: 'Rename src' }));
    const input = screen.getByRole('textbox', { name: 'Rename src' });
    await user.clear(input);
    await user.type(input, 'app{Enter}');

    expect(moveEntry).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rename' }));
    expect(moveEntry).toHaveBeenCalledWith('src', '', 'app');
  });

  it('force-expands matching branches while searching', () => {
    render(<FileTree tree={tree} searching />);

    expect(screen.getByRole('treeitem', { name: 'app.ts' })).toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: 'src' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('loads a directory once when it expands', async () => {
    const user = userEvent.setup();
    const loadDirectory = vi.fn(async () => {});
    const lazyTree: FileNode = {
      name: 'demo',
      path: '',
      kind: 'directory',
      children: [{ name: 'src', path: 'src', kind: 'directory', children: [] }],
    };
    useViewerStore.setState({ loadDirectory });
    render(<FileTree tree={lazyTree} />);

    await user.click(screen.getByText('src'));
    expect(loadDirectory).toHaveBeenCalledTimes(1);
    expect(loadDirectory).toHaveBeenCalledWith('src');

    await user.click(screen.getByText('src'));
    await user.click(screen.getByText('src'));
    expect(loadDirectory).toHaveBeenCalledTimes(1);
  });

  it('scrolls the window to a row focused by the keyboard', async () => {
    const user = userEvent.setup();
    render(<FileTree tree={makeLargeTree(3000)} />);

    screen.getByRole('treeitem', { name: 'file-0.txt' }).focus();
    await user.keyboard('{End}');

    expect(screen.getByText('file-2999.txt')).toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: 'file-2999.txt' })).toHaveFocus();
  });

  it('windows a 3000-file tree to a small slice and follows scrolling', () => {
    render(<FileTree tree={makeLargeTree(3000)} />);

    const mounted = screen.getAllByRole('treeitem');
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThan(100);
    expect(screen.queryByText('file-2999.txt')).not.toBeInTheDocument();

    const scroller = screen.getByRole('tree').parentElement;
    if (!scroller) throw new Error('tree has no scroll container');
    fireEvent.scroll(scroller, { target: { scrollTop: 2400 } });

    expect(screen.getAllByRole('treeitem').length).toBeLessThan(100);
    expect(screen.queryByText('file-0.txt')).not.toBeInTheDocument();
    expect(screen.getByText('file-100.txt')).toBeInTheDocument();
  });
});
