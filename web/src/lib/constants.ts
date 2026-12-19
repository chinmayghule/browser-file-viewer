/** Design limits shared by the store, the settings panel and the chrome. */
export const APP_ZOOM = { min: 50, max: 200, step: 5 }
export const FONT_SIZE = { min: 9, max: 24, step: 1 }
export const SIDEBAR_WIDTH = { min: 180, max: 480, step: 10 }
export const FILE_ZOOM = { min: 0.5, max: 3, step: 0.1 }
export const DEFAULT_FILE_ZOOM = 1

export const FONT_STACKS = {
  inter: "'Inter Variable', ui-sans-serif, system-ui, sans-serif",
  system: 'system-ui, sans-serif',
} as const
