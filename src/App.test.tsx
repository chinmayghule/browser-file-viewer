import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { DEFAULT_SETTINGS, useViewerStore } from './state/store';

function makeFile(content: string, name: string, relativePath: string): File {
  const file = new File([content], name, { type: 'text/plain' });
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  return file;
}

function resetStore(): void {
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
    recentProjects: [],
    recentProjectId: null,
  });
}

function openProject(): void {
  act(() => {
    useViewerStore.getState().openProjectSnapshot([
      makeFile('# Hello\n\nWorld', 'README.md', 'project/README.md'),
      makeFile('const x = 1;\n', 'index.ts', 'project/src/index.ts'),
    ]);
  });
}

describe('App', () => {
  beforeEach(resetStore);

  it('shows the home page before a project is opened', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Browser File Viewer' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Recent projects')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No file open' })).not.toBeInTheDocument();
  });

  it('closes a project back to the home page', async () => {
    const user = userEvent.setup();
    render(<App />);
    openProject();

    // Closing asks first: the X alone must never drop the project.
    await user.click(screen.getByRole('button', { name: 'Close project' }));
    expect(useViewerStore.getState().project).not.toBeNull();

    const dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Close project' }),
    );

    expect(
      screen.getByRole('heading', { name: 'Browser File Viewer' }),
    ).toBeInTheDocument();
    expect(useViewerStore.getState().project).toBeNull();
  });

  it('opens a file from the tree and renders its markdown preview', async () => {
    const user = userEvent.setup();
    render(<App />);
    openProject();

    await user.click(await screen.findByText('README.md'));

    expect(
      screen.getByRole('heading', { name: 'Hello', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /README\.md/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('World')).toBeInTheDocument();
  });

  it('toggles a markdown file between preview and code', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    openProject();

    await user.click(await screen.findByText('README.md'));
    await user.click(screen.getByRole('button', { name: 'Preview' }));

    expect(container.querySelector('.code-view')).not.toBeNull();
    expect(
      screen.queryByRole('heading', { name: 'Hello', level: 1 }),
    ).not.toBeInTheDocument();
  });

  it('opens non-markdown files directly in code view', async () => {
    const user = userEvent.setup();
    render(<App />);
    openProject();

    await user.click(await screen.findByText('src'));
    await user.click(await screen.findByText('index.ts'));

    expect(screen.getByRole('tab', { name: /index\.ts/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument();
  });
});
