import { useEffect, useRef } from 'react';
import type { ThemeMode } from '../lib/types';
import {
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  DEFAULT_SETTINGS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  useViewerStore,
} from '../state/store';
import './SettingsPanel.css';

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const FONT_FAMILIES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'ui-sans-serif, system-ui, sans-serif', label: 'System' },
  { value: "Georgia, 'Times New Roman', serif", label: 'Serif' },
  { value: 'ui-monospace, SFMono-Regular, Menlo, monospace', label: 'Monospace' },
];

export interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const settings = useViewerStore((state) => state.settings);
  const updateSettings = useViewerStore((state) => state.updateSettings);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="settings-panel"
      aria-labelledby="settings-title"
      onClose={onClose}
    >
      <header className="settings-panel__header">
        <h1 id="settings-title" className="settings-panel__title">
          Settings
        </h1>
        <button
          type="button"
          className="settings-panel__close"
          aria-label="Close settings"
          onClick={onClose}
        >
          &times;
        </button>
      </header>

      <div className="settings-panel__body">
        <fieldset className="settings-field settings-field--group">
          <legend className="settings-field__label">Theme</legend>
          <div className="settings-segmented">
            {THEME_OPTIONS.map((option) => (
              <label key={option.value} className="settings-segmented__option">
                <input
                  type="radio"
                  name="theme"
                  value={option.value}
                  checked={settings.theme === option.value}
                  onChange={() => updateSettings({ theme: option.value })}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="settings-field" htmlFor="settings-zoom">
          <span className="settings-field__label">
            App zoom <output>{Math.round(settings.appZoom * 100)}%</output>
          </span>
          <input
            id="settings-zoom"
            type="range"
            min={APP_ZOOM_MIN * 100}
            max={APP_ZOOM_MAX * 100}
            step={5}
            value={Math.round(settings.appZoom * 100)}
            onChange={(event) =>
              updateSettings({ appZoom: Number(event.target.value) / 100 })
            }
          />
        </label>

        <label className="settings-field" htmlFor="settings-font-size">
          <span className="settings-field__label">
            Font size <output>{settings.fontSize}px</output>
          </span>
          <input
            id="settings-font-size"
            type="range"
            min={FONT_SIZE_MIN}
            max={FONT_SIZE_MAX}
            step={1}
            value={settings.fontSize}
            onChange={(event) =>
              updateSettings({ fontSize: Number(event.target.value) })
            }
          />
        </label>

        <label className="settings-field" htmlFor="settings-font-family">
          <span className="settings-field__label">Font family</span>
          <select
            id="settings-font-family"
            value={settings.fontFamily}
            onChange={(event) =>
              updateSettings({ fontFamily: event.target.value })
            }
          >
            {FONT_FAMILIES.map((font) => (
              <option key={font.label} value={font.value}>
                {font.label}
              </option>
            ))}
          </select>
        </label>

        <label className="settings-checkbox" htmlFor="settings-word-wrap">
          <input
            id="settings-word-wrap"
            type="checkbox"
            checked={settings.wordWrap}
            onChange={(event) =>
              updateSettings({ wordWrap: event.target.checked })
            }
          />
          Word wrap
        </label>
      </div>

      <footer className="settings-panel__footer">
        <button
          type="button"
          className="settings-panel__reset"
          onClick={() => updateSettings(DEFAULT_SETTINGS)}
        >
          Reset to defaults
        </button>
      </footer>
    </dialog>
  );
}
