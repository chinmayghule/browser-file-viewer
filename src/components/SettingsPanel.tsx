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
import type { ThemeMode } from '../lib/types';
import {
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  DEFAULT_SETTINGS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  useViewerStore,
} from '../state/store';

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
              step={5}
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
              step={1}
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
