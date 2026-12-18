import { useEffect, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { FileSearch } from 'lucide-react';
import { Home } from './components/home/Home';
import { Sidebar } from './components/sidebar/Sidebar';
import { Tabs } from './components/Tabs';
import { StatusBar } from './components/StatusBar';
import { SettingsPanel } from './components/SettingsPanel';
import { Viewer } from './components/viewer/Viewer';
import { useTheme } from './hooks/useTheme';
import { supportsDirectoryPicker } from './lib/fs';
import { matchesShortcut } from './lib/shortcuts';
import {
  APP_ZOOM_STEP,
  effectiveFileZoom,
  FILE_ZOOM_STEP,
  SIDEBAR_RESIZE_STEP,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  useViewerStore,
} from './state/store';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('input, textarea, select, [contenteditable="true"]'),
  );
}

function SidebarResizeHandle() {
  const side = useViewerStore((state) => state.settings.sidebarSide);
  const width = useViewerStore((state) => state.settings.sidebarWidth);
  const updateSettings = useViewerStore((state) => state.updateSettings);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    const direction = side === 'left' ? 1 : -1;
    const move = (moveEvent: PointerEvent) => {
      updateSettings({
        sidebarWidth: startWidth + (moveEvent.clientX - startX) * direction,
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const grow = side === 'left' ? 'ArrowRight' : 'ArrowLeft';
    const shrink = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key === grow) {
      event.preventDefault();
      updateSettings({ sidebarWidth: width + SIDEBAR_RESIZE_STEP });
    } else if (event.key === shrink) {
      event.preventDefault();
      updateSettings({ sidebarWidth: width - SIDEBAR_RESIZE_STEP });
    } else if (event.key === 'Home') {
      event.preventDefault();
      updateSettings({ sidebarWidth: SIDEBAR_WIDTH_MIN });
    } else if (event.key === 'End') {
      event.preventDefault();
      updateSettings({ sidebarWidth: SIDEBAR_WIDTH_MAX });
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={SIDEBAR_WIDTH_MIN}
      aria-valuemax={SIDEBAR_WIDTH_MAX}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="w-1 shrink-0 cursor-col-resize bg-border transition-colors hover:bg-ring focus-visible:bg-ring focus-visible:outline-none"
    />
  );
}


function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
      <FileSearch size={40} aria-hidden="true" />
      <h2 className="mt-2 text-lg font-semibold text-foreground">No file open</h2>
      <p className="text-13">Open a folder, then pick a file from the sidebar.</p>
      <p className="mt-3 flex flex-wrap items-center justify-center gap-1 text-xs">
        <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-2xs">
          Ctrl
        </kbd>
        +<kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-2xs">
          B
        </kbd>{' '}
        sidebar
        <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-2xs">
          Ctrl
        </kbd>
        +<kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-2xs">
          ,
        </kbd>{' '}
        settings
      </p>
    </div>
  );
}

export function App() {
  const settings = useViewerStore((state) => state.settings);
  const project = useViewerStore((state) => state.project);
  const tabs = useViewerStore((state) => state.tabs);
  const activePath = useViewerStore((state) => state.activePath);
  const contents = useViewerStore((state) => state.contents);
  const fileZooms = useViewerStore((state) => state.fileZooms);
  const sidebarOpen = useViewerStore((state) => state.sidebarOpen);
  const toggleMode = useViewerStore((state) => state.toggleMode);
  const toggleSidebar = useViewerStore((state) => state.toggleSidebar);
  const bumpAppZoom = useViewerStore((state) => state.bumpAppZoom);
  const resetAppZoom = useViewerStore((state) => state.resetAppZoom);
  const bumpFileZoom = useViewerStore((state) => state.bumpFileZoom);
  const resetFileZoom = useViewerStore((state) => state.resetFileZoom);
  const setFileZoom = useViewerStore((state) => state.setFileZoom);
  const reloadFile = useViewerStore((state) => state.reloadFile);
  const closeTab = useViewerStore((state) => state.closeTab);
  const openProject = useViewerStore((state) => state.openProject);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useTheme(settings.theme);

  const activeTab = tabs.find((tab) => tab.path === activePath) ?? null;
  const fileZoom = activePath ? effectiveFileZoom({ fileZooms }, activePath) : 1;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const shortcuts = settings.shortcuts;
      if (activePath && !isTypingTarget(event.target)) {
        if (matchesShortcut(event, shortcuts.fileZoomIn)) {
          event.preventDefault();
          bumpFileZoom(activePath, FILE_ZOOM_STEP);
          return;
        }
        if (matchesShortcut(event, shortcuts.fileZoomOut)) {
          event.preventDefault();
          bumpFileZoom(activePath, -FILE_ZOOM_STEP);
          return;
        }
        if (matchesShortcut(event, shortcuts.fileZoomReset)) {
          event.preventDefault();
          resetFileZoom(activePath);
          return;
        }
      }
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
          bumpAppZoom(APP_ZOOM_STEP);
          break;
        case '-':
          event.preventDefault();
          bumpAppZoom(-APP_ZOOM_STEP);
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
    bumpFileZoom,
    closeTab,
    openProject,
    resetAppZoom,
    resetFileZoom,
    settings.shortcuts,
    toggleSidebar,
  ]);

  // Persist the open tabs (and their order) for the current project.
  useEffect(() => {
    let last = '';
    return useViewerStore.subscribe((state) => {
      const key = JSON.stringify([
        state.recentProjectId,
        state.tabs.map((tab) => [tab.path, tab.mode]),
        state.activePath,
      ]);
      if (key === last) return;
      last = key;
      state.saveSession();
    });
  }, []);

  return (
    <div
      className="app flex overflow-hidden bg-background text-foreground"
      style={
        {
          '--app-zoom': settings.appZoom,
          '--font-reading': settings.fontFamily,
        } as CSSProperties
      }
    >
      {project === null ? (
        <Home onOpenSettings={() => setSettingsOpen(true)} />
      ) : (
        <>
          {sidebarOpen && settings.sidebarSide === 'left' && (
            <>
              <Sidebar onOpenSettings={() => setSettingsOpen(true)} />
              <SidebarResizeHandle />
            </>
          )}
          <main className="flex min-w-0 flex-1 flex-col">
            <Tabs />
            <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {activeTab ? (
                <Viewer
                  path={activeTab.path}
                  name={activeTab.name}
                  content={contents[activeTab.path] ?? ''}
                  mode={activeTab.mode}
                  fontSize={settings.fontSize}
                  wordWrap={settings.wordWrap}
                  zoom={fileZoom}
                  onZoomIn={() => bumpFileZoom(activeTab.path, FILE_ZOOM_STEP)}
                  onZoomOut={() => bumpFileZoom(activeTab.path, -FILE_ZOOM_STEP)}
                  onZoomChange={(zoom) => setFileZoom(activeTab.path, zoom)}
                  onToggleMode={() => toggleMode(activeTab.path)}
                  onReloadFile={() => void reloadFile(activeTab.path)}
                />
              ) : (
                <EmptyState />
              )}
            </section>
            <StatusBar />
          </main>
          {sidebarOpen && settings.sidebarSide === 'right' && (
            <>
              <SidebarResizeHandle />
              <Sidebar onOpenSettings={() => setSettingsOpen(true)} />
            </>
          )}
        </>
      )}
      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
