import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { formatShortcut, shortcutFromEvent } from '../lib/shortcuts';
import type { ThemeMode } from '../lib/types';
import {
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  APP_ZOOM_STEP,
  DEFAULT_SETTINGS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEP,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  SIDEBAR_WIDTH_STEP,
  useViewerStore,
} from '../state/store';

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const SIDEBAR_SIDE_OPTIONS: ReadonlyArray<{
  value: 'left' | 'right';
  label: string;
}> = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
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

function ShortcutRecorder({
  label,
  value,
  defaultValue,
  onChange,
}: {
  label: string;
  value: string;
  defaultValue: string;
  onChange: (shortcut: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant={recording ? 'secondary' : 'outline'}
        size="sm"
        className="flex-1 justify-between font-mono text-xs"
        aria-label={`${label} shortcut${recording ? ', press keys' : `, ${formatShortcut(value)}`}`}
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(event) => {
          if (!recording) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'Escape') {
            setRecording(false);
            return;
          }
          const shortcut = shortcutFromEvent(event.nativeEvent);
          if (shortcut) {
            onChange(shortcut);
            setRecording(false);
          }
        }}
      >
        <span className="text-muted-foreground">{label}</span>
        <span>{recording ? 'Press keys...' : formatShortcut(value)}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Reset ${label} shortcut`}
        title="Reset to default"
        disabled={value === defaultValue}
        onClick={() => onChange(defaultValue)}
      >
        <RotateCcw />
      </Button>
    </div>
  );
}


function Field({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {value && (
          <span className="text-xs text-muted-foreground tabular-nums">{value}</span>
        )}
      </div>
      {children}
    </div>
  );
}

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const settings = useViewerStore((state) => state.settings);
  const updateSettings = useViewerStore((state) => state.updateSettings);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        <div className="grid gap-5 py-1">
          <Field label="Theme">
            <Select
              value={settings.theme}
              items={THEME_OPTIONS}
              onValueChange={(value) => {
                if (value) updateSettings({ theme: value as ThemeMode });
              }}
            >
              <SelectTrigger className="w-full" aria-label="Theme">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THEME_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field
            label="App zoom"
            value={`${Math.round(settings.appZoom * 100)}%`}
          >
            <Slider
              aria-label="App zoom"
              value={Math.round(settings.appZoom * 100)}
              min={APP_ZOOM_MIN * 100}
              max={APP_ZOOM_MAX * 100}
              step={APP_ZOOM_STEP * 100}
              onValueChange={(value) => {
                const zoom = Array.isArray(value) ? value[0] : value;
                updateSettings({ appZoom: zoom / 100 });
              }}
            />
          </Field>

          <Field label="Font size" value={`${settings.fontSize}px`}>
            <Slider
              aria-label="Font size"
              value={settings.fontSize}
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              step={FONT_SIZE_STEP}
              onValueChange={(value) => {
                const size = Array.isArray(value) ? value[0] : value;
                updateSettings({ fontSize: size });
              }}
            />
          </Field>

          <Field label="Font family">
            <Select
              value={settings.fontFamily}
              items={FONT_FAMILIES}
              onValueChange={(value) => {
                if (value) updateSettings({ fontFamily: value });
              }}
            >
              <SelectTrigger className="w-full" aria-label="Font family">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FONT_FAMILIES.map((font) => (
                  <SelectItem key={font.label} value={font.value}>
                    {font.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={settings.wordWrap}
              onCheckedChange={(checked) =>
                updateSettings({ wordWrap: checked })
              }
            />
            Word wrap
          </label>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={settings.lspEnabled}
              onCheckedChange={(checked) =>
                updateSettings({ lspEnabled: checked })
              }
            />
            TypeScript intelligence (LSP)
          </label>

          <Field label="Sidebar side">
            <Select
              value={settings.sidebarSide}
              items={SIDEBAR_SIDE_OPTIONS}
              onValueChange={(value) => {
                if (value)
                  updateSettings({ sidebarSide: value as 'left' | 'right' });
              }}
            >
              <SelectTrigger className="w-full" aria-label="Sidebar side">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SIDEBAR_SIDE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Sidebar width" value={`${settings.sidebarWidth}px`}>
            <Slider
              aria-label="Sidebar width"
              value={settings.sidebarWidth}
              min={SIDEBAR_WIDTH_MIN}
              max={SIDEBAR_WIDTH_MAX}
              step={SIDEBAR_WIDTH_STEP}
              onValueChange={(value) => {
                const width = Array.isArray(value) ? value[0] : value;
                updateSettings({ sidebarWidth: width });
              }}
            />
          </Field>

          <div className="grid gap-2">
            <span className="text-sm font-medium">File zoom shortcuts</span>
            <ShortcutRecorder
              label="Zoom in"
              value={settings.shortcuts.fileZoomIn}
              defaultValue={DEFAULT_SETTINGS.shortcuts.fileZoomIn}
              onChange={(shortcut) =>
                updateSettings({
                  shortcuts: { ...settings.shortcuts, fileZoomIn: shortcut },
                })
              }
            />
            <ShortcutRecorder
              label="Zoom out"
              value={settings.shortcuts.fileZoomOut}
              defaultValue={DEFAULT_SETTINGS.shortcuts.fileZoomOut}
              onChange={(shortcut) =>
                updateSettings({
                  shortcuts: { ...settings.shortcuts, fileZoomOut: shortcut },
                })
              }
            />
            <ShortcutRecorder
              label="Reset zoom"
              value={settings.shortcuts.fileZoomReset}
              defaultValue={DEFAULT_SETTINGS.shortcuts.fileZoomReset}
              onChange={(shortcut) =>
                updateSettings({
                  shortcuts: { ...settings.shortcuts, fileZoomReset: shortcut },
                })
              }
            />
            <p className="text-xs text-muted-foreground">
              App zoom stays on Ctrl + / - / 0. Click a field, then press the new keys.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => updateSettings(DEFAULT_SETTINGS)}
          >
            Reset to defaults
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
