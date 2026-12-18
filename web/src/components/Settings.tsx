import { For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { actions, store, type Settings as SettingsType } from '../state/store'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { Slider } from '~/components/ui/slider'

const THEME_OPTIONS: { value: SettingsType['theme']; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

const FONT_FAMILIES: { value: SettingsType['fontFamily']; label: string }[] = [
  { value: 'inter', label: 'Inter' },
  { value: 'system', label: 'System' },
]

const SIDEBAR_SIDES: { value: SettingsType['sidebarSide']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
]

const APP_ZOOM = { min: 50, max: 200, step: 5 }
const FONT_SIZE = { min: 9, max: 24, step: 1 }
const SIDEBAR_WIDTH = { min: 180, max: 480, step: 10 }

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

const first = (value: number | readonly number[]): number => (typeof value === 'number' ? value : value[0])

/** Settings dialog over the store, using Solid UI controls. */
export function Settings() {
  const s = () => store.settings
  return (
    <Dialog open={store.settingsOpen} onOpenChange={(open) => actions.toggleSettings(open)}>
      <DialogContent class="sm:max-w-md">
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

          <Field label="Font family">
            <Select
              value={s().fontFamily}
              items={FONT_FAMILIES}
              onValueChange={(value) => {
                if (value) actions.setSetting('fontFamily', value as SettingsType['fontFamily'])
              }}
            >
              <SelectTrigger class="w-full" aria-label="Font family">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={FONT_FAMILIES}>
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
