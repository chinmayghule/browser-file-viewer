import { getFileStats } from '../lib/fileStats';
import { effectiveFileZoom, useViewerStore } from '../state/store';

export function StatusBar() {
  const activePath = useViewerStore((state) => state.activePath);
  const tabs = useViewerStore((state) => state.tabs);
  const contents = useViewerStore((state) => state.contents);
  const project = useViewerStore((state) => state.project);
  const settings = useViewerStore((state) => state.settings);
  const fileZooms = useViewerStore((state) => state.fileZooms);

  const activeTab = tabs.find((tab) => tab.path === activePath);
  const stats = getFileStats(
    activeTab && activePath ? (contents[activePath] ?? '') : '',
  );
  const zoom = activePath ? effectiveFileZoom({ fileZooms }, activePath) : 1;
  const fileCount = project?.files.size ?? 0;

  return (
    <footer className="flex h-6 flex-none items-center gap-2.5 overflow-hidden border-t bg-muted/40 px-2 text-xs whitespace-nowrap text-muted-foreground">
      {activeTab && activePath ? (
        <>
          <span
            className="min-w-0 truncate font-mono text-foreground"
            title={activePath}
          >
            {activePath}
          </span>
          <span className="flex-1" />
          <span className="flex-none">Ln {stats.lines}</span>
          <span className="flex-none">{stats.words} words</span>
          <span className="flex-none">{stats.chars} chars</span>
          <span className="flex-none">
            {activeTab.mode === 'preview' ? 'Preview' : 'Code'}
          </span>
          <span className="flex-none" title="File zoom">
            {Math.round(zoom * 100)}%
          </span>
        </>
      ) : (
        <>
          <span className="flex-none">No file open</span>
          <span className="flex-1" />
          {project && (
            <span className="flex-none">
              {fileCount} file{fileCount === 1 ? '' : 's'}
            </span>
          )}
        </>
      )}
      <span className="flex-none" title="App zoom (Ctrl +/-)">
        {Math.round(settings.appZoom * 100)}%
      </span>
      {project?.mode === 'snapshot' && (
        <span className="flex-none rounded-sm bg-primary px-1.5 leading-4.5 text-primary-foreground">
          Read-only
        </span>
      )}
    </footer>
  );
}
