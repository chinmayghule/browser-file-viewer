import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useViewerStore } from '../../state/store';
import { Home } from './Home';

const mocks = vi.hoisted(() => ({
  handle: {} as FileSystemDirectoryHandle,
  removeRecentProject: vi.fn(async () => {}),
}));

vi.mock('../../lib/recentProjects', () => ({
  MAX_RECENT_PROJECTS: 8,
  listRecentProjects: vi.fn(async () => [
    {
      id: '1',
      name: 'my-project',
      handle: mocks.handle,
      openedAt: Date.now(),
      session: {
        tabs: [{ path: 'src/a.ts', mode: 'code' }],
        activePath: 'src/a.ts',
        savedAt: Date.now(),
      },
    },
    {
      id: '2',
      name: 'older-project',
      handle: mocks.handle,
      openedAt: Date.now() - 86_400_000,
    },
  ]),
  readLastProjectId: vi.fn(() => '1'),
  hasProjectPermission: vi.fn(async () => false),
  addRecentProject: vi.fn(async () => {}),
  removeRecentProject: mocks.removeRecentProject,
  requestProjectAccess: vi.fn(async () => true),
}));

describe('Home', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.removeRecentProject.mockClear();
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
      recentProjects: [],
      recentProjectId: null,
    });
  });

  it('offers to resume the last project with its open file count', async () => {
    render(<Home onOpenSettings={vi.fn()} />);

    expect(
      await screen.findByText('Continue where you left off'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 open')).toBeInTheDocument();
  });

  it('lists remembered projects and forgets one', async () => {
    const user = userEvent.setup();
    render(<Home onOpenSettings={vi.fn()} />);

    expect(await screen.findByText('my-project')).toBeInTheDocument();
    expect(screen.getByText('older-project')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Forget my-project' }));

    expect(mocks.removeRecentProject).toHaveBeenCalledWith('1');
    expect(screen.queryByText('my-project')).not.toBeInTheDocument();
  });

  it('opens files from the fallback input', async () => {
    const user = userEvent.setup();
    const { container } = render(<Home onOpenSettings={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Open files' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();

    const input = container.querySelector('input[type=file]');
    expect(input).not.toBeNull();
    await user.upload(input as HTMLInputElement, new File(['x'], 'a.txt'));

    expect(useViewerStore.getState().project).not.toBeNull();
  });
});
