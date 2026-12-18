import { X } from 'lucide-react';
import { useViewerStore } from '../state/store';

export function Tabs() {
  const tabs = useViewerStore((state) => state.tabs);
  const activePath = useViewerStore((state) => state.activePath);
  const setActive = useViewerStore((state) => state.setActive);
  const closeTab = useViewerStore((state) => state.closeTab);

  if (tabs.length === 0) return null;

  return (
    <div
      className="flex items-stretch overflow-x-auto overflow-y-hidden border-b bg-muted/40 text-xs"
      role="tablist"
      aria-label="Open files"
    >
      {tabs.map((tab) => {
        const active = tab.path === activePath;
        return (
          <div
            key={tab.path}
            className={`flex max-w-[200px] flex-none items-center border-r ${
              active
                ? 'bg-background text-foreground shadow-[inset_0_-2px_0_var(--primary)]'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              className="flex h-8 min-w-0 items-center rounded-none px-2.5 text-left text-inherit focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              title={tab.path}
              onClick={() => setActive(tab.path)}
            >
              <span className="truncate">{tab.name}</span>
            </button>
            <button
              type="button"
              className="mr-1.5 grid size-[18px] flex-none place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label={`Close ${tab.name}`}
              onClick={(event) => {
                event.stopPropagation();
                closeTab(tab.path);
              }}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
