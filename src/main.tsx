import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { useViewerStore } from './state/store';

// Dev-only handle so browser checks can drive the real store instance.
if (import.meta.env.DEV) {
  (window as typeof window & { viewerStore?: typeof useViewerStore }).viewerStore =
    useViewerStore;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
