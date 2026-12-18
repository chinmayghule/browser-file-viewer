import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { FileSearch } from 'lucide-react';
import { Sidebar } from './components/sidebar/Sidebar';
import { Tabs } from './components/Tabs';
import { StatusBar } from './components/StatusBar';
import { SettingsPanel } from './components/SettingsPanel';
import { Viewer } from './components/viewer/Viewer';
import { useTheme } from './hooks/useTheme';
import { supportsDirectoryPicker } from './lib/fs';
import { effectiveFontSize, useViewerStore } from './state/store';
import './App.css';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('input, textarea, select, [contenteditable="true"]'),
  );
}

function EmptyState() {
  return (
    <div className="empty-state">
      <FileSearch size={40} aria-hidden="true" />
      <h2>No file open</h2>
      <p>Open a folder, then pick a file from the sidebar.</p>
      <p className="empty-hints">
        <kbd>Ctrl</kbd>+<kbd>B</kbd> sidebar <kbd>Ctrl</kbd>+<kbd>,</kbd>{' '}
        settings
      </p>
    </div>
  );
}

export function App() {
  const settings = useViewerStore((state) => state.settings);
  const tabs = useViewerStore((state) => state.tabs);
  const activePath = useViewerStore((state) => state.activePath);
  const contents = useViewerStore((state) => state.contents);
  const fileFontSizes = useViewerStore((state) => state.fileFontSizes);
  const sidebarOpen = useViewerStore((state) => state.sidebarOpen);
  const toggleMode = useViewerStore((state) => state.toggleMode);
  const toggleSidebar = useViewerStore((state) => state.toggleSidebar);
  const bumpAppZoom = useViewerStore((state) => state.bumpAppZoom);
  const resetAppZoom = useViewerStore((state) => state.resetAppZoom);
  const bumpFileFontSize = useViewerStore((state) => state.bumpFileFontSize);
  const closeTab = useViewerStore((state) => state.closeTab);
  const openProject = useViewerStore((state) => state.openProject);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useTheme(settings.theme);

  const activeTab = tabs.find((tab) => tab.path === activePath) ?? null;
  const fontSize = activePath
    ? effectiveFontSize({ settings, fileFontSizes }, activePath)
    : settings.fontSize;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) {
        if (event.altKey && event.key.toLowerCase() === 'w' && activePath) {
          event.preventDefault();
          closeTab(activePath);
        }
        return;
      }
      switch (event.key) {
        case '=':
        case '+':
          event.preventDefault();
          if (event.shiftKey && activePath) {
            bumpFileFontSize(activePath, 1);
          } else {
            bumpAppZoom(0.05);
          }
          break;
        case '-':
          event.preventDefault();
          if (event.shiftKey && activePath) {
            bumpFileFontSize(activePath, -1);
          } else {
            bumpAppZoom(-0.05);
          }
          break;
        case '0':
          event.preventDefault();
          resetAppZoom();
          break;
        case ',':
          event.preventDefault();
          setSettingsOpen((open) => !open);
          break;
        case 'b':
          if (isTypingTarget(event.target)) return;
          event.preventDefault();
          toggleSidebar();
          break;
        case 'o':
          if (!supportsDirectoryPicker || isTypingTarget(event.target)) return;
          event.preventDefault();
          void openProject();
          break;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePath,
    bumpAppZoom,
    bumpFileFontSize,
    closeTab,
    openProject,
    resetAppZoom,
    toggleSidebar,
  ]);

  return (
    <div
      className="app"
      style={
        {
          '--app-zoom': settings.appZoom,
          '--font-reading': settings.fontFamily,
        } as CSSProperties
      }
    >
      {sidebarOpen && (
        <Sidebar onOpenSettings={() => setSettingsOpen(true)} />
      )}
      <main className="main">
        <Tabs />
        <section className="viewer-region">
          {activeTab ? (
            <Viewer
              path={activeTab.path}
              name={activeTab.name}
              content={contents[activeTab.path] ?? ''}
              mode={activeTab.mode}
              fontSize={fontSize}
              wordWrap={settings.wordWrap}
              onToggleMode={() => toggleMode(activeTab.path)}
              onFontSizeDelta={(delta) =>
                bumpFileFontSize(activeTab.path, delta)
              }
            />
          ) : (
            <EmptyState />
          )}
        </section>
        <StatusBar />
      </main>
      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
