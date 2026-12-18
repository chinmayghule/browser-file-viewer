import { useEffect, useMemo, useRef } from 'react';
import type { ChangeEvent } from 'react';
import {
  ChevronRight,
  Clock,
  FileSearch,
  FolderOpen,
  PlayCircle,
  Settings,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supportsDirectoryPicker } from '../../lib/fs';
import {
  hasProjectPermission,
  readLastProjectId,
} from '../../lib/recentProjects';
import { useViewerStore } from '../../state/store';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Auto-resume only once per page load, never right after closing a project. */
let autoResumeChecked = false;

/** "just now", "12 min ago", "3 h ago", "2 d ago", then a date. */
function timeAgo(timestamp: number): string {
  const elapsed = Date.now() - timestamp;
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  if (elapsed < 7 * DAY) return `${Math.floor(elapsed / DAY)} d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export interface HomeProps {
  onOpenSettings: () => void;
}

export function Home({ onOpenSettings }: HomeProps) {
  const recentProjects = useViewerStore((state) => state.recentProjects);
  const loadRecentProjects = useViewerStore((state) => state.loadRecentProjects);
  const openRecentProject = useViewerStore((state) => state.openRecentProject);
  const forgetRecentProject = useViewerStore((state) => state.forgetRecentProject);
  const openProject = useViewerStore((state) => state.openProject);
  const openProjectSnapshot = useViewerStore((state) => state.openProjectSnapshot);
  const prepareSnapshotRestore = useViewerStore(
    (state) => state.prepareSnapshotRestore,
  );
  const loading = useViewerStore((state) => state.loading);
  const error = useViewerStore((state) => state.error);
  const setError = useViewerStore((state) => state.setError);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resumeTarget = useMemo(() => {
    const lastId = readLastProjectId();
    return recentProjects.find((entry) => entry.id === lastId) ?? recentProjects[0];
  }, [recentProjects]);

  useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

  useEffect(() => {
    if (autoResumeChecked || !resumeTarget) return;
    autoResumeChecked = true;
    void (async () => {
      if (await hasProjectPermission(resumeTarget.handle)) {
        await openRecentProject(resumeTarget.id);
      }
    })();
  }, [resumeTarget, openRecentProject]);

  // `webkitdirectory` is not part of React's input typings.
  useEffect(() => {
    fileInputRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) void openProjectSnapshot(files);
    event.target.value = '';
  };

  /**
   * Handle-backed projects reopen directly; snapshot projects (Firefox,
   * Safari) need the folder picked again, then their session is restored.
   */
  const openRecent = (entry: { id: string; handle?: FileSystemDirectoryHandle }) => {
    if (entry.handle) {
      void openRecentProject(entry.id);
    } else {
      prepareSnapshotRestore(entry.id);
      fileInputRef.current?.click();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-10">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">
            Browser File Viewer
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Open a local project and read it here. Nothing is uploaded.
          </p>
        </header>

        {resumeTarget && (
          <button
            type="button"
            className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            disabled={loading}
            onClick={() => openRecent(resumeTarget)}
          >
            <PlayCircle
              className="size-5 shrink-0 text-icon-folder"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">
                Continue where you left off
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {resumeTarget.name}
                {resumeTarget.session && resumeTarget.session.tabs.length > 0
                  ? ` - ${resumeTarget.session.tabs.length} file${
                      resumeTarget.session.tabs.length === 1 ? '' : 's'
                    } open`
                  : ''}
              </span>
            </span>
            <ChevronRight
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </button>
        )}

        <div className="flex flex-wrap gap-2">
          {supportsDirectoryPicker ? (
            <Button onClick={() => void openProject()} disabled={loading}>
              <FolderOpen />
              Open folder
            </Button>
          ) : (
            <Button onClick={() => fileInputRef.current?.click()}>
              <FolderOpen />
              Open files
            </Button>
          )}
          <Button variant="outline" onClick={onOpenSettings}>
            <Settings />
            Settings
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            onChange={handleFiles}
            aria-label="Open files"
          />
        </div>

        {error && (
          <div
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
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

        <section aria-labelledby="recent-heading">
          <h2
            id="recent-heading"
            className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            <Clock className="size-3.5" aria-hidden="true" />
            Recent projects
          </h2>
          {recentProjects.length === 0 ? (
            <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
              Nothing yet. Open a folder and it will show up here next time.
            </p>
          ) : (
            <ul className="grid gap-1">
              {recentProjects.map((entry) => (
                <li key={entry.id} className="group flex items-center">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    title={`Reopen ${entry.name}`}
                    disabled={loading}
                    onClick={() => openRecent(entry)}
                  >
                    <FolderOpen className="size-4 shrink-0 text-icon-folder" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {entry.name}
                    </span>
                    {entry.session && entry.session.tabs.length > 0 && (
                      <span className="shrink-0 rounded-sm bg-muted px-1.5 text-[11px] text-muted-foreground">
                        {entry.session.tabs.length} open
                      </span>
                    )}
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {timeAgo(entry.openedAt)}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="ml-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={`Forget ${entry.name}`}
                    title="Remove from recents"
                    onClick={() => void forgetRecentProject(entry.id)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Remembered projects reopen with a click and a browser permission
            prompt. The file-input fallback is read-only and lasts this session.
          </p>
        </section>

        <footer className="flex items-center gap-2 border-t pt-4 text-xs text-muted-foreground">
          <FileSearch className="size-3.5" aria-hidden="true" />
          Files never leave this machine - no backend, no uploads.
        </footer>
      </div>
    </div>
  );
}
