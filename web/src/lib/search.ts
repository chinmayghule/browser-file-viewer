/** Content-search result shaping for the sidebar panel. Pure logic. */

import type { Match } from './api'

export type SearchGroup = {
  path: string
  /** Matches in file order; index is the position in the flat stream. */
  matches: { match: Match; index: number }[]
}

/** Groups streamed matches by file, keeping first-seen file order. */
export function groupMatches(matches: readonly Match[]): SearchGroup[] {
  const groups = new Map<string, SearchGroup>()
  matches.forEach((match, index) => {
    let group = groups.get(match.path)
    if (!group) {
      group = { path: match.path, matches: [] }
      groups.set(match.path, group)
    }
    group.matches.push({ match, index })
  })
  return [...groups.values()]
}

export type Highlight = { text: string; hit: boolean }

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Splits text into highlighted runs for query, mirroring the server: a
 * case-insensitive regex when it compiles, the literal text otherwise.
 * Zero-length matches are skipped so every match consumes characters.
 */
export function splitHighlight(text: string, query: string): Highlight[] {
  const trimmed = query.trim()
  if (!trimmed) return [{ text, hit: false }]
  let re: RegExp
  try {
    re = new RegExp(trimmed, 'gi')
  } catch {
    re = new RegExp(escapeRegExp(trimmed), 'gi')
  }
  const parts: Highlight[] = []
  let last = 0
  for (const match of text.matchAll(re)) {
    const start = match.index ?? 0
    if (!match[0]) continue
    if (start > last) parts.push({ text: text.slice(last, start), hit: false })
    parts.push({ text: match[0], hit: true })
    last = start + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false })
  return parts.length ? parts : [{ text, hit: false }]
}
