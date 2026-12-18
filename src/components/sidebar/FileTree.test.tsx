import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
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
    fileFontSizes: {},
    sidebarOpen: true,
  });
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
});
