import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { FolderOpen, RefreshCw, Search, Settings, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { supportsDirectoryPicker } from '../../lib/fs';
import { firstUnloadedDirectory } from '../../lib/tree';
import { useViewerStore } from '../../state/store';
import { FileTree } from './FileTree';

/** Background search indexing stops after this many directories per query. */
const SEARCH_INDEX_DIRECTORY_LIMIT = 200;

export interface SidebarProps {
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenSettings }: SidebarProps) {
  const project = useViewerStore((state) => state.project);
  const tree = useViewerStore((state) => state.tree);
  const error = useViewerStore((state) => state.error);
  const sidebarWidth = useViewerStore((state) => state.settings.sidebarWidth);
  const openProject = useViewerStore((state) => state.openProject);
  const openProjectSnapshot = useViewerStore((state) => state.openProjectSnapshot);
  const closeProject = useViewerStore((state) => state.closeProject);
  const reloadProject = useViewerStore((state) => state.reloadProject);
  const setError = useViewerStore((state) => state.setError);

  const [query, setQuery] = useState('');
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Searching must see unloaded folders too: walk the project lazily while
  // a query is active, cancelling when the query changes or clears.
  useEffect(() => {
    if (!query.trim()) return;
    let cancelled = false;
    const run = async () => {
      const attempted = new Set<string>();
      for (;;) {
        if (cancelled) return;
        const state = useViewerStore.getState();
        if (!state.tree || state.project?.mode !== 'handle') return;
        if (attempted.size >= SEARCH_INDEX_DIRECTORY_LIMIT) return;
        const next = firstUnloadedDirectory(
          state.tree,
          state.project.loadedDirectories,
        );
        if (next === null || attempted.has(next)) return;
        attempted.add(next);
        await state.loadDirectory(next);
        // Yield between directories so a huge project never freezes the UI.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [query]);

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
      className="flex shrink-0 flex-col bg-sidebar text-sidebar-foreground"
      style={{ width: sidebarWidth }}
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
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Reload project"
          title="Reload project"
          onClick={() => void reloadProject}
          disabled={!project}
        >
          <RefreshCw />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Close project"
          title="Close project"
          onClick={() => setConfirmCloseOpen(true)}
          disabled={!project}
        >
          <X />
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

      <div className="min-h-0 flex-1 overflow-hidden">
        {tree ? (
          <FileTree tree={tree} searchQuery={query} />
        ) : (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {query.trim()
              ? 'No matching files.'
              : tree
                ? 'No files in this project.'
                : 'Open a folder to browse files.'}
          </p>
        )}
      </div>

      {project?.mode === 'snapshot' && (
        <p className="border-t px-2 py-1.5 text-2xs text-muted-foreground">
          Read-only folder: this browser cannot write to disk, so renaming
          and moving are unavailable. Open it in Chrome or Edge for that.
        </p>
      )}

      <footer className="flex h-9 items-center border-t px-1.5">
        <Button variant="ghost" size="sm" onClick={onOpenSettings}>
          <Settings />
          Settings
        </Button>
      </footer>

      <Dialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Close project?</DialogTitle>
            <DialogDescription>
              {project?.name ?? 'This project'} closes; its open tabs are
              remembered and come back when you reopen it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmCloseOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setConfirmCloseOpen(false);
                closeProject();
              }}
            >
              Close project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
