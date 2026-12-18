import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OpenTab, ProjectFile, ProjectMode, ProjectSource } from '../lib/types';
import { DEFAULT_SETTINGS, useViewerStore } from '../state/store';
import { StatusBar } from './StatusBar';

function makeProject(mode: ProjectMode = 'snapshot', fileCount = 2): ProjectSource {
  const files = new Map<string, ProjectFile>();
  for (let index = 0; index < fileCount; index += 1) {
    files.set(`file-${index}.ts`, {
      path: `file-${index}.ts`,
      name: `file-${index}.ts`,
    });
  }
  return { name: 'demo', mode, root: null, files };
}

const tab: OpenTab = { path: 'notes.md', name: 'notes.md', mode: 'preview' };

beforeEach(() => {
  localStorage.clear();
  useViewerStore.setState({
    project: makeProject(),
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

describe('StatusBar', () => {
  it('shows stats for the active file', () => {
    useViewerStore.setState({
      tabs: [tab],
      activePath: 'notes.md',
      contents: { 'notes.md': 'hello world\nsecond line' },
    });
    render(<StatusBar />);

    expect(screen.getByText('notes.md')).toHaveAttribute('title', 'notes.md');
    expect(screen.getByText('Ln 2')).toBeInTheDocument();
    expect(screen.getByText('4 words')).toBeInTheDocument();
    expect(screen.getByText('23 chars')).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByTitle('File zoom')).toHaveTextContent('100%');
  });

  it('uses the per-file zoom override', () => {
    useViewerStore.setState({
      tabs: [tab],
      activePath: 'notes.md',
      contents: { 'notes.md': 'hi' },
      fileZooms: { 'notes.md': 1.5 },
    });
    render(<StatusBar />);

    expect(screen.getByTitle('File zoom')).toHaveTextContent('150%');
  });

  it('shows "No file open" and the project file count otherwise', () => {
    render(<StatusBar />);

    expect(screen.getByText('No file open')).toBeInTheDocument();
    expect(screen.getByText('2 files')).toBeInTheDocument();
  });

  it('shows the read-only hint only for snapshot projects', () => {
    const { rerender } = render(<StatusBar />);
    expect(screen.getByText('Read-only')).toBeInTheDocument();

    useViewerStore.setState({ project: makeProject('handle') });
    rerender(<StatusBar />);
    expect(screen.queryByText('Read-only')).not.toBeInTheDocument();
  });
});
