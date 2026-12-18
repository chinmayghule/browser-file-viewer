import { X } from 'lucide-react';
import { useViewerStore } from '../state/store';
import './Tabs.css';

export function Tabs() {
  const tabs = useViewerStore((state) => state.tabs);
  const activePath = useViewerStore((state) => state.activePath);
  const setActive = useViewerStore((state) => state.setActive);
  const closeTab = useViewerStore((state) => state.closeTab);

  if (tabs.length === 0) return null;

  return (
    <div className="tabs" role="tablist" aria-label="Open files">
      {tabs.map((tab) => {
        const active = tab.path === activePath;
        return (
          <div
            key={tab.path}
            className={`tab${active ? ' is-active' : ''}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              className="tab-label"
              title={tab.path}
              onClick={() => setActive(tab.path)}
            >
              <span className="tab-name">{tab.name}</span>
            </button>
            <button
              type="button"
              className="tab-close"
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
