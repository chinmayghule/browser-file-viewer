/**
 * Fuzzy subsequence matching and ranking for the quick-open palette.
 *
 * A query matches when its characters appear in order anywhere in the path
 * (case-insensitively). Ranking favors what a quick-open user means: a hit in
 * the file name, consecutive characters and matches at word starts, with a
 * penalty for long, gappy or deeply nested paths.
 *
 * Hot path: a 35k-entry index is scored on every keystroke, so scoring never
 * allocates (no slicing, no per-entry arrays) and only the winning rows get
 * their highlight positions recomputed. Pure logic, no DOM.
 */

export type Matchable = { path: string }

export type Ranked<T extends Matchable> = {
  entry: T
  score: number
  /** Indices into entry.path of the matched characters, for highlighting. */
  positions: number[]
}

// Score weights: relative, not exact - tests assert orderings.
const MATCH = 1
const WORD_START = 8
const CAMEL_START = 4
const CONSECUTIVE = 12
const MAX_GAP_PENALTY = 5
const BASENAME_CHAR = 4
const IN_BASENAME = 20
const BASENAME_PREFIX = 40
const BASENAME_EXACT = 80
const LENGTH_PENALTY = 0.1
const LEADING_PENALTY = 0.15

const isSeparator = (c: string) => c === '/' || c === '-' || c === '_' || c === '.' || c === ' '
const isUpper = (c: string) => c >= 'A' && c <= 'Z'
const isLower = (c: string) => c >= 'a' && c <= 'z'

/**
 * Case-insensitive compare where q is already lowercase. ASCII-aware: folds
 * an uppercase target char only when it could match, so the hot loop does not
 * allocate for ordinary lowercase path characters.
 */
function matches(c: string, q: string): boolean {
  if (c === q) return true
  const code = c.charCodeAt(0)
  return code >= 65 && code <= 90 && String.fromCharCode(code + 32) === q
}

/** Lowercase form of one char, q assumed lowercase. */
const lower = (c: string) => {
  if (c < 'A' || c > 'Z') return c
  return String.fromCharCode(c.charCodeAt(0) + 32)
}

/**
 * Tightest [start, end] range of target that still contains query as a
 * subsequence: greedy forward to find the end, then backward from there for
 * the latest possible start. Bounded to [lo, hi) so the basename is tried
 * without slicing.
 */
function tightWindow(query: string, target: string, lo: number, hi: number): [number, number] | null {
  let qi = 0
  let end = -1
  for (let i = lo; i < hi && qi < query.length; i++) {
    if (matches(target[i], query[qi])) {
      end = i
      qi++
    }
  }
  if (qi < query.length) return null
  qi = query.length - 1
  let start = lo
  for (let i = end; i >= lo; i--) {
    if (!matches(target[i], query[qi])) continue
    if (qi === 0) {
      start = i
      break
    }
    qi--
  }
  return [start, end]
}

/** Scores one match inside a known window; see the weights above. */
function scoreWindow(query: string, target: string, start: number, end: number, base: number): number {
  let score = 0
  let prev = -2
  let qi = 0
  for (let i = start; i <= end && qi < query.length; i++) {
    if (!matches(target[i], query[qi])) continue
    score += MATCH
    if (i === 0 || isSeparator(target[i - 1])) score += WORD_START
    else if (isUpper(target[i]) && isLower(target[i - 1])) score += CAMEL_START
    if (i === prev + 1) score += CONSECUTIVE
    else if (prev >= 0) score -= Math.min(i - prev - 1, MAX_GAP_PENALTY)
    if (i >= base) score += BASENAME_CHAR
    prev = i
    qi++
  }
  if (start >= base) score += IN_BASENAME
  // Basename starts with the query, or is exactly it: no allocation, just
  // compare the query against the tail of the path.
  const nameLength = target.length - base
  if (nameLength >= query.length) {
    let prefix = true
    for (let i = 0; i < query.length; i++) {
      if (lower(target[base + i]) !== query[i]) {
        prefix = false
        break
      }
    }
    if (prefix) score += nameLength === query.length ? BASENAME_EXACT : BASENAME_PREFIX
  }
  score -= Math.min(target.length, 200) * LENGTH_PENALTY
  score -= Math.min(start, 20) * LEADING_PENALTY
  return score
}

/** Best score for a lowercase query against path, or null when unmatched. */
function scorePath(query: string, path: string): number | null {
  const base = path.lastIndexOf('/') + 1
  // A query with a separator can never match inside the basename.
  if (base < path.length && query.indexOf('/') < 0) {
    const inName = tightWindow(query, path, base, path.length)
    if (inName) return scoreWindow(query, path, inName[0], inName[1], base)
  }
  const anywhere = tightWindow(query, path, 0, path.length)
  return anywhere ? scoreWindow(query, path, anywhere[0], anywhere[1], base) : null
}

/** Matched indices for highlighting; recomputed only for the rows that render. */
export function matchPositions(query: string, path: string): number[] {
  const q = query.toLowerCase()
  const base = path.lastIndexOf('/') + 1
  const win =
    (base < path.length ? tightWindow(q, path, base, path.length) : null) ?? tightWindow(q, path, 0, path.length)
  if (!win) return []
  const positions: number[] = []
  let qi = 0
  for (let i = win[0]; i <= win[1] && qi < q.length; i++) {
    if (matches(path[i], q[qi])) {
      positions.push(i)
      qi++
    }
  }
  return positions
}

export type FuzzyMatch = { score: number; positions: number[] }

/** Match and score one string; the palette ranks lists with rankEntries. */
export function fuzzyMatch(query: string, target: string): FuzzyMatch | null {
  const q = query.trim().toLowerCase()
  if (!q) return null
  const score = scorePath(q, target)
  return score === null ? null : { score, positions: matchPositions(q, target) }
}

const better = (a: { score: number; entry: Matchable }, b: { score: number; entry: Matchable }) =>
  b.score - a.score ||
  a.entry.path.length - b.entry.path.length ||
  (a.entry.path < b.entry.path ? -1 : a.entry.path > b.entry.path ? 1 : 0)

/** Index of the lowest score in top; top is small (the result limit). */
function worstIndex(top: { score: number }[]): number {
  let worst = 0
  for (let i = 1; i < top.length; i++) if (top[i].score < top[worst].score) worst = i
  return worst
}

/**
 * Ranks every matching entry and keeps the best `limit`.
 *
 * One linear pass with no per-entry allocation; the winners are sorted once
 * at the end and only they get highlight positions.
 */
export function rankEntries<T extends Matchable>(entries: readonly T[], query: string, limit: number): Ranked<T>[] {
  const q = query.trim().toLowerCase()
  if (!q || limit <= 0) return []
  const top: { entry: T; score: number }[] = []
  let worst = -Infinity
  let worstAt = -1
  for (const entry of entries) {
    const score = scorePath(q, entry.path)
    if (score === null) continue
    if (top.length < limit) {
      top.push({ entry, score })
      if (top.length === limit) {
        worstAt = worstIndex(top)
        worst = top[worstAt].score
      }
    } else if (score > worst) {
      top[worstAt] = { entry, score }
      worstAt = worstIndex(top)
      worst = top[worstAt].score
    }
  }
  top.sort(better)
  return top.map(({ entry, score }) => ({ entry, score, positions: matchPositions(q, entry.path) }))
}

export type Segment = { text: string; hit: boolean }

/** Splits text into runs of matched/unmatched characters for highlighting. */
export function highlightSegments(text: string, positions: readonly number[], offset = 0): Segment[] {
  if (!positions.length) return [{ text, hit: false }]
  const hits = new Set(positions)
  const segments: Segment[] = []
  for (let i = 0; i < text.length; ) {
    const hit = hits.has(offset + i)
    let j = i + 1
    while (j < text.length && hits.has(offset + j) === hit) j++
    segments.push({ text: text.slice(i, j), hit })
    i = j
  }
  return segments
}

/**
 * Splits absolute path match positions into indices relative to the file name
 * and to its parent directory, for highlighting the two rendered spans.
 */
export function splitPathPositions(positions: readonly number[], nameOffset: number): { name: number[]; dir: number[] } {
  const name: number[] = []
  const dir: number[] = []
  for (const position of positions) {
    if (position >= nameOffset) name.push(position - nameOffset)
    else dir.push(position)
  }
  return { name, dir }
}
