import { createEffect, createSignal, For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { actions, store, type Settings as SettingsType } from '../state/store'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { Slider } from '~/components/ui/slider'
import { APP_ZOOM, FONT_SIZE, INDENT_SIZES, READING_FONT_STACKS, SIDEBAR_WIDTH } from '../lib/constants'
import { DEFAULT_SHORTCUTS, formatShortcut, shortcutFromEvent, type ShortcutAction } from '../lib/shortcuts'

const THEME_OPTIONS: { value: SettingsType['theme']; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

const FONT_FAMILIES: { value: SettingsType['fontFamily']; label: string }[] = [
  { value: 'cascadia', label: 'Cascadia Code' },
  { value: 'inter', label: 'Inter' },
  { value: 'system', label: 'System' },
]

const INDENT_STYLES: { value: SettingsType['indentStyle']; label: string }[] = [
  { value: 'auto', label: 'Auto (from file)' },
  { value: 'spaces', label: 'Spaces' },
  { value: 'tabs', label: 'Tabs' },
]

const INDENT_SIZE_OPTIONS: { value: string; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  ...INDENT_SIZES.map((size) => ({ value: String(size), label: String(size) })),
]

const READING_FONTS: { value: SettingsType['readingFont']; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'serif', label: 'Serif' },
  { value: 'monospace', label: 'Monospace' },
]

const SIDEBAR_SIDES: { value: SettingsType['sidebarSide']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
]

const MOTION_OPTIONS: { value: SettingsType['motion']; label: string }[] = [
  { value: 'system', label: 'Follow system' },
  { value: 'reduce', label: 'Reduce motion' },
  { value: 'full', label: 'Full motion' },
]

const SHORTCUT_GROUPS: { title: string; items: { action: ShortcutAction; label: string }[] }[] = [
  {
    title: 'Files',
    items: [
      { action: 'quickOpen', label: 'Quick open' },
      { action: 'search', label: 'Search in files' },
      { action: 'newFile', label: 'New file' },
      { action: 'save', label: 'Save file' },
      { action: 'closeTab', label: 'Close tab' },
      { action: 'reopenTab', label: 'Reopen closed tab' },
    ],
  },
  {
    title: 'File zoom',
    items: [
      { action: 'fileZoomIn', label: 'Zoom in' },
      { action: 'fileZoomOut', label: 'Zoom out' },
      { action: 'fileZoomReset', label: 'Reset zoom' },
    ],
  },
  {
    title: 'App',
    items: [
      { action: 'appZoomIn', label: 'Zoom in' },
      { action: 'appZoomOut', label: 'Zoom out' },
      { action: 'appZoomReset', label: 'Reset zoom' },
      { action: 'sidebar', label: 'Toggle sidebar' },
      { action: 'settings', label: 'Settings' },
      { action: 'spotlight', label: 'Spotlight' },
    ],
  },
]

/** Label above a control, with an optional current value on the right. */
function Field(props: { label: string; value?: string; children: JSX.Element }) {
  return (
    <div class="grid gap-2">
      <div class="flex items-center justify-between text-sm">
        <span>{props.label}</span>
        {props.value && <span class="text-muted-foreground">{props.value}</span>}
      </div>
      {props.children}
    </div>
  )
}

/**
 * Click to record: the next key press becomes the binding. Escape cancels,
 * and the reset button puts the default back.
 */
function ShortcutRecorder(props: { label: string; action: ShortcutAction }) {
  const [recording, setRecording] = createSignal(false)
  const value = () => store.settings.shortcuts[props.action]
  const defaultValue = DEFAULT_SHORTCUTS[props.action]

  return (
    <div class="flex items-center gap-1.5">
      <Button
        variant={recording() ? 'secondary' : 'outline'}
        size="sm"
        class="flex-1 justify-between font-mono text-xs"
        aria-label={`${props.label} shortcut${recording() ? ', press keys' : `, ${formatShortcut(value())}`}`}
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(event) => {
          if (!recording()) return
          event.preventDefault()
          event.stopPropagation()
          if (event.key === 'Escape') {
            setRecording(false)
            return
          }
          const shortcut = shortcutFromEvent(event)
          if (shortcut) {
            actions.setShortcut(props.action, shortcut)
            setRecording(false)
          }
        }}
      >
        <span class="text-muted-foreground">{props.label}</span>
        <span>{recording() ? 'Press keys…' : formatShortcut(value())}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Reset ${props.label} shortcut`}
        title="Reset to default"
        disabled={value() === defaultValue}
        onClick={() => actions.resetShortcut(props.action)}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      </Button>
    </div>
  )
}

const first = (value: number | readonly number[]): number => (typeof value === 'number' ? value : value[0])

/** Settings dialog over the store, using Solid UI controls. */
export function Settings() {
  const s = () => store.settings

  // .md-preview reads --font-reading; the panel is always mounted, so the
  // token follows the setting from boot on.
  createEffect(
    () => s().readingFont,
    (readingFont) => {
      document.documentElement.style.setProperty('--font-reading', READING_FONT_STACKS[readingFont])
    },
  )

  return (
    <Dialog open={store.settingsOpen} onOpenChange={(open) => actions.toggleSettings(open)}>
      <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        <div class="grid gap-5 py-1">
          <Field label="Theme">
            <Select
              value={s().theme}
              items={THEME_OPTIONS}
              onValueChange={(value) => {
                if (value) actions.setSetting('theme', value as SettingsType['theme'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Theme">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={THEME_OPTIONS}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Motion">
            <Select
              value={s().motion}
              items={MOTION_OPTIONS}
              onValueChange={(value) => {
                if (value) actions.setSetting('motion', value as SettingsType['motion'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Motion">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={MOTION_OPTIONS}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <Field label="App zoom" value={`${Math.round(s().zoom * 100)}%`}>
            <Slider
              aria-label="App zoom"
              value={[Math.round(s().zoom * 100)]}
              min={APP_ZOOM.min}
              max={APP_ZOOM.max}
              step={APP_ZOOM.step}
              onValueChange={(value) => actions.setSetting('zoom', first(value) / 100)}
            />
          </Field>

          <Field label="Font size" value={`${s().fontSize}px`}>
            <Slider
              aria-label="Font size"
              value={[s().fontSize]}
              min={FONT_SIZE.min}
              max={FONT_SIZE.max}
              step={FONT_SIZE.step}
              onValueChange={(value) => actions.setSetting('fontSize', first(value))}
            />
          </Field>

          <Field label="Editor font">
            <Select
              value={s().fontFamily}
              items={FONT_FAMILIES}
              onValueChange={(value) => {
                if (value) actions.setSetting('fontFamily', value as SettingsType['fontFamily'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Editor font">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={FONT_FAMILIES}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Indent with">
            <Select
              value={s().indentStyle}
              items={INDENT_STYLES}
              onValueChange={(value) => {
                if (value) actions.setSetting('indentStyle', value as SettingsType['indentStyle'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Indent with">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={INDENT_STYLES}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Indent size">
            <Select
              value={String(s().indentSize)}
              items={INDENT_SIZE_OPTIONS}
              onValueChange={(value) => {
                if (!value) return
                actions.setSetting('indentSize', value === 'auto' ? 'auto' : (Number(value) as SettingsType['indentSize']))
              }}
            >
              <SelectTrigger class="w-full" aria-label="Indent size">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={INDENT_SIZE_OPTIONS}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Reading font">
            <Select
              value={s().readingFont}
              items={READING_FONTS}
              onValueChange={(value) => {
                if (value) actions.setSetting('readingFont', value as SettingsType['readingFont'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Reading font">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={READING_FONTS}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <label class="flex items-center gap-2 text-sm">
            <Checkbox checked={s().wordWrap} onCheckedChange={(checked) => actions.setSetting('wordWrap', checked === true)} />
            Word wrap
          </label>

          <label class="flex items-center gap-2 text-sm">
            <Checkbox checked={store.lspEnabled} onCheckedChange={(checked) => actions.setLspEnabled(checked === true)} />
            Language intelligence (LSP)
          </label>

          <Field label="Sidebar side">
            <Select
              value={s().sidebarSide}
              items={SIDEBAR_SIDES}
              onValueChange={(value) => {
                if (value) actions.setSetting('sidebarSide', value as SettingsType['sidebarSide'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Sidebar side">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={SIDEBAR_SIDES}>
                  {(option) => <SelectItem value={option.value}>{option.label}</SelectItem>}
                </For>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Sidebar width" value={`${s().sidebarWidth}px`}>
            <Slider
              aria-label="Sidebar width"
              value={[s().sidebarWidth]}
              min={SIDEBAR_WIDTH.min}
              max={SIDEBAR_WIDTH.max}
              step={SIDEBAR_WIDTH.step}
              onValueChange={(value) => actions.setSetting('sidebarWidth', first(value))}
            />
          </Field>

          <div class="grid gap-2">
            <span class="text-sm font-medium">Keyboard shortcuts</span>
            <For each={SHORTCUT_GROUPS}>
              {(group) => (
                <div class="grid gap-1.5">
                  <span class="text-xs text-muted-foreground">{group.title}</span>
                  <For each={group.items}>
                    {(item) => <ShortcutRecorder label={item.label} action={item.action} />}
                  </For>
                </div>
              )}
            </For>
            <p class="text-xs text-muted-foreground">
              Click a shortcut, then press the new keys. Escape cancels. Ctrl + S always saves.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => actions.resetSettings()}>
            Reset to defaults
          </Button>
          <Button onClick={() => actions.toggleSettings(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
