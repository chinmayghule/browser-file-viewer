import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { FolderOpen, Search, Settings, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supportsDirectoryPicker } from '../../lib/fs';
import { filterTree } from '../../lib/tree';
import { useViewerStore } from '../../state/store';
import { FileTree } from './FileTree';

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
    <aside
      className="flex w-[260px] shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground"
      aria-label="Project explorer"
    >
      <header className="flex h-9 items-center gap-1 border-b pr-1.5 pl-3">
        <span
          className="min-w-0 flex-1 truncate text-xs font-semibold"
          title={project?.name ?? 'No project'}
        >
          {project?.name ?? 'No project'}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Open folder"
          title="Open folder"
          onClick={handleOpenFolder}
        >
          <FolderOpen />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={handleFiles}
        />
      </header>

      <div className="relative p-2">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-3 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={searchRef}
          type="text"
          className="h-7 pr-7 pl-7 text-xs"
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
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute top-1/2 right-3 -translate-y-1/2"
            aria-label="Clear search"
            onClick={() => setQuery('')}
          >
            <X />
          </Button>
        )}
      </div>

      {error && (
        <div
          className="mx-2 mb-2 flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-xs text-destructive"
          role="alert"
        >
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
          >
            <X />
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        {filteredTree ? (
          <FileTree tree={filteredTree} />
        ) : (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {tree ? 'No matching files.' : 'Open a folder to browse files.'}
          </p>
        )}
      </div>

      <footer className="flex h-9 items-center border-t px-1.5">
        <Button variant="ghost" size="sm" onClick={onOpenSettings}>
          <Settings />
          Settings
        </Button>
      </footer>
    </aside>
  );
}
