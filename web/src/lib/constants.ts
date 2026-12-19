/** Design limits shared by the store, the settings panel and the chrome. */
export const APP_ZOOM = { min: 50, max: 200, step: 5 }
export const FONT_SIZE = { min: 10, max: 32, step: 1 }
export const SIDEBAR_WIDTH = { min: 180, max: 480, step: 10 }
export const FILE_ZOOM = { min: 0.5, max: 3, step: 0.05 }
export const DEFAULT_FILE_ZOOM = 1

export const FONT_STACKS = {
  inter: "'Inter Variable', ui-sans-serif, system-ui, sans-serif",
  system: 'system-ui, sans-serif',
} as const

/** Reading-pane stacks for the markdown preview (the old app's font setting). */
export const READING_FONT_STACKS = {
  system: FONT_STACKS.system,
  serif: "Georgia, 'Times New Roman', serif",
  monospace: 'ui-monospace, SFMono-Regular, Menlo, monospace',
} as const
