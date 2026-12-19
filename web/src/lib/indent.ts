/**
 * Indentation detection: a file's own leading whitespace decides the default
 * tab/space style and width, and the explicit settings override it when set.
 */

export type Indent = { style: 'tabs' | 'spaces'; size: number }

/** What the store setting holds: auto-detect or an explicit choice. */
export type IndentSettings = {
  indentStyle: 'auto' | 'tabs' | 'spaces'
  indentSize: 'auto' | number
}

/** Fallback for files with no indentation to learn from. */
export const DEFAULT_INDENT: Indent = { style: 'spaces', size: 2 }

/** Tab width assumed for tab-indented files: the content cannot tell us. */
const TAB_WIDTH = 4

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/**
 * Infers indentation from a document's leading whitespace. Tabs win when more
 * indented lines start with a tab than with spaces; otherwise the width is the
 * greatest common divisor of the space indents (2, 4, 8 for the usual styles).
 */
export function detectIndent(doc: string): Indent {
  let tabLines = 0
  const spaceIndents: number[] = []
  for (const line of doc.split('\n')) {
    if (!line.trim()) continue
    const lead = /^[ \t]+/.exec(line)?.[0]
    if (!lead) continue
    if (lead.includes('\t')) tabLines++
    else spaceIndents.push(lead.length)
  }
  if (tabLines > spaceIndents.length) return { style: 'tabs', size: TAB_WIDTH }
  if (!spaceIndents.length) return { ...DEFAULT_INDENT }
  const width = spaceIndents.reduce(gcd)
  // A gcd outside 2..8 means the leading spaces are alignment or noise, not
  // indentation: keep the fallback rather than guessing a 1-column indent.
  return width >= 2 && width <= 8 ? { style: 'spaces', size: width } : { ...DEFAULT_INDENT }
}

/** The indent a tab actually edits with: detected, then overridden per field. */
export function effectiveIndent(doc: string, settings: IndentSettings): Indent {
  const detected = detectIndent(doc)
  return {
    style: settings.indentStyle === 'auto' ? detected.style : settings.indentStyle,
    size: settings.indentSize === 'auto' ? detected.size : settings.indentSize,
  }
}

/** Compact status-bar label, e.g. `Spaces: 2` or `Tabs: 4`. */
export const indentLabel = (indent: Indent): string =>
  `${indent.style === 'tabs' ? 'Tabs' : 'Spaces'}: ${indent.size}`
