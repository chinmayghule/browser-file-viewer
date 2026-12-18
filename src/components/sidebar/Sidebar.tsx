import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { FolderOpen, Search, Settings, X } from 'lucide-react';
import { supportsDirectoryPicker } from '../../lib/fs';
import { filterTree } from '../../lib/tree';
import { useViewerStore } from '../../state/store';
import { FileTree } from './FileTree';
import './Sidebar.css';

export interface SidebarProps {
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenSettings }: SidebarProps) {
  const project = useViewerStore((state) => state.project);
  const tree = useViewerStore((state) => state.tree);
  const error = useViewerStore((state) => state.error);
  const openProject = useViewerStore((state) => state.openProject);
  const openProjectSnapshot = useViewerStore((state) => state.openProjectSnapshot);
  const setError = useViewerStore((state) => state.setError);

  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredTree = useMemo(() => {
    if (!tree) return null;
    if (!query.trim()) return tree;
    return filterTree(tree, query);
  }, [tree, query]);

  // `webkitdirectory` is not part of React's input typings.
  useEffect(() => {
    fileInputRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleOpenFolder = () => {
    if (supportsDirectoryPicker) {
      void openProject();
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) openProjectSnapshot(files);
    event.target.value = '';
  };

  return (
    <aside className="sidebar" aria-label="Project explorer">
      <header className="sidebar-header">
        <span
          className="sidebar-project"
          title={project?.name ?? 'No project'}
        >
          {project?.name ?? 'No project'}
        </span>
        <button
          type="button"
          className="sidebar-icon-button"
          aria-label="Open folder"
          title="Open folder"
          onClick={handleOpenFolder}
        >
          <FolderOpen size={14} aria-hidden="true" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={handleFiles}
        />
      </header>

      <div className="sidebar-search">
        <Search
          className="sidebar-search-icon"
          size={12}
          aria-hidden="true"
        />
        <input
          ref={searchRef}
          type="text"
          aria-label="Search files"
          placeholder="Search files"
          value={query}
          disabled={!tree}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setQuery('');
          }}
        />
        {query && (
          <button
            type="button"
            className="sidebar-search-clear"
            aria-label="Clear search"
            onClick={() => setQuery('')}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {error && (
        <div className="sidebar-error" role="alert">
          <span className="sidebar-error-text">{error}</span>
          <button
            type="button"
            className="sidebar-icon-button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="sidebar-tree">
        {filteredTree ? (
          <FileTree tree={filteredTree} />
        ) : (
          <p className="sidebar-empty">
            {tree ? 'No matching files.' : 'Open a folder to browse files.'}
          </p>
        )}
      </div>

      <footer className="sidebar-footer">
        <button
          type="button"
          className="sidebar-button"
          onClick={onOpenSettings}
        >
          <Settings size={14} aria-hidden="true" />
          <span>Settings</span>
        </button>
      </footer>
    </aside>
  );
}
