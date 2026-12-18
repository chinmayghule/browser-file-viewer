import { getFileStats } from '../lib/fileStats';
import { effectiveFontSize, useViewerStore } from '../state/store';
import './StatusBar.css';

export function StatusBar() {
  const activePath = useViewerStore((state) => state.activePath);
  const tabs = useViewerStore((state) => state.tabs);
  const contents = useViewerStore((state) => state.contents);
  const project = useViewerStore((state) => state.project);
  const settings = useViewerStore((state) => state.settings);
  const fileFontSizes = useViewerStore((state) => state.fileFontSizes);

  const activeTab = tabs.find((tab) => tab.path === activePath);
  const stats = getFileStats(
    activeTab && activePath ? (contents[activePath] ?? '') : '',
  );
  const fontSize = activePath
    ? effectiveFontSize({ fileFontSizes, settings }, activePath)
    : settings.fontSize;
  const fileCount = project?.files.size ?? 0;

  return (
    <footer className="status-bar">
      {activeTab && activePath ? (
        <>
          <span className="status-path" title={activePath}>
            {activePath}
          </span>
          <span className="status-spacer" />
          <span className="status-item">Ln {stats.lines}</span>
          <span className="status-item">{stats.words} words</span>
          <span className="status-item">{stats.chars} chars</span>
          <span className="status-item">
            {activeTab.mode === 'preview' ? 'Preview' : 'Code'}
          </span>
          <span className="status-item">{fontSize}px</span>
        </>
      ) : (
        <>
          <span className="status-item">No file open</span>
          <span className="status-spacer" />
          {project && (
            <span className="status-item">
              {fileCount} file{fileCount === 1 ? '' : 's'}
            </span>
          )}
        </>
      )}
      {project?.mode === 'snapshot' && (
        <span className="status-readonly">Read-only</span>
      )}
    </footer>
  );
}
