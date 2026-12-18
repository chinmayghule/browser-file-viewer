import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { insertChildren } from '../../lib/tree';
import { DEFAULT_SETTINGS, useViewerStore } from '../../state/store';
import { Sidebar } from './Sidebar';

function resetStore(loadDirectory: (path: string) => Promise<void>): void {
  localStorage.clear();
  useViewerStore.setState({
    project: {
      name: 'demo',
      mode: 'handle',
      root: {} as FileSystemDirectoryHandle,
      files: new Map(),
      loadedDirectories: new Set(['']),
    },
    tree: {
      name: 'demo',
      path: '',
      kind: 'directory',
      children: [
        {
          name: 'src',
          path: 'src',
          kind: 'directory',
          children: [],
        },
      ],
    },
    tabs: [],
    activePath: null,
    contents: {},
    loading: false,
    error: null,
    settings: DEFAULT_SETTINGS,
    fileZooms: {},
    sidebarOpen: true,
    recentProjects: [],
    loadDirectory,
  });
}

describe('Sidebar search', () => {
  beforeEach(() => localStorage.clear());

  it('loads unloaded directories while searching and shows their files', async () => {
    const user = userEvent.setup();
    const loadDirectory = vi.fn(async (path: string) => {
      useViewerStore.setState((state) => ({
        project: state.project
          ? {
              ...state.project,
              loadedDirectories: new Set([
                ...(state.project.loadedDirectories ?? []),
                path,
              ]),
            }
          : state.project,
        tree: state.tree
          ? insertChildren(state.tree, path, [
              { name: 'main.ts', path: 'src/main.ts', kind: 'file' },
            ])
          : state.tree,
      }));
    });
    resetStore(loadDirectory);
    render(<Sidebar onOpenSettings={vi.fn()} />);

    expect(loadDirectory).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Search files'), 'main');

    await waitFor(() => expect(loadDirectory).toHaveBeenCalledWith('src'));
    expect(await screen.findByText('main.ts')).toBeInTheDocument();
  });

  it('does not duplicate already loaded directories', async () => {
    const user = userEvent.setup();
    const loadDirectory = vi.fn(async () => {});
    resetStore(loadDirectory);
    useViewerStore.setState((state) => ({
      project: state.project
        ? {
            ...state.project,
            loadedDirectories: new Set(['', 'src']),
          }
        : state.project,
      tree: insertChildren(state.tree!, 'src', [
        { name: 'main.ts', path: 'src/main.ts', kind: 'file' },
      ]),
    }));
    render(<Sidebar onOpenSettings={vi.fn()} />);

    await user.type(screen.getByLabelText('Search files'), 'main');

    expect(await screen.findByText('main.ts')).toBeInTheDocument();
    await waitFor(() => expect(loadDirectory).not.toHaveBeenCalled());
  });
});

describe('Sidebar project close', () => {
  beforeEach(() => localStorage.clear());

  it('asks before closing the project', async () => {
    const user = userEvent.setup();
    resetStore(vi.fn(async () => {}));
    render(<Sidebar onOpenSettings={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Close project' }));
    expect(useViewerStore.getState().project).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(useViewerStore.getState().project).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Close project' }));
    const dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Close project' }),
    );
    expect(useViewerStore.getState().project).toBeNull();
  });

  it('explains that snapshot projects are read-only', () => {
    resetStore(vi.fn(async () => {}));
    useViewerStore.setState((state) => ({
      project: state.project
        ? { ...state.project, mode: 'snapshot' as const }
        : state.project,
    }));
    render(<Sidebar onOpenSettings={vi.fn()} />);
    expect(screen.getByText(/cannot write to disk/)).toBeInTheDocument();
  });
});
