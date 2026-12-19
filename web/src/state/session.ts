// The per-root session blob: which tabs and dirs to reopen after a reload.

import { readJSON, writeJSON } from '../lib/storage'

/** A tab as stored in a session: what to reopen, not the file contents. */
export type SessionTab = {
  path: string
  mode: 'edit' | 'preview'
  /** Caret when saved; absent in blobs written before it was stored. */
  cursor?: { line: number; col: number }
  /** Editor scroll offset when saved; absent in blobs written before it was stored. */
  scroll?: number
}

/** What survives a reload for one root: no file contents, only what to reopen. */
export type Session = {
  root: string
  tabs: SessionTab[]
  active: string | null
  expanded: string[]
}

/** Per-root sessions; the old single blob was 'bfv-session'. */
const SESSIONS_KEY = 'bfv-sessions'
const LEGACY_SESSION_KEY = 'bfv-session'
const MAX_SESSIONS = 10

const isTab = (tab: unknown): tab is SessionTab => {
  const t = tab as Partial<SessionTab> | null
  return !!t && typeof t.path === 'string' && t.path !== '' && (t.mode === 'edit' || t.mode === 'preview')
}

/**
 * Every root's session, keyed by root path. The legacy single blob is folded
 * in under its root so an upgrade keeps the last project's tabs.
 */
function readSessions(): Record<string, Session> {
  const map = readJSON<Record<string, Session>>(SESSIONS_KEY)
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    const clean: Record<string, Session> = {}
    for (const [root, session] of Object.entries(map)) {
      if (session && typeof session === 'object' && Array.isArray(session.tabs) && Array.isArray(session.expanded)) {
        clean[root] = {
          ...session,
          root,
          tabs: session.tabs.filter(isTab),
          expanded: session.expanded.filter((path): path is string => typeof path === 'string'),
        }
      }
    }
    if (Object.keys(clean).length) return clean
  }
  const legacy = readJSON<Session>(LEGACY_SESSION_KEY)
  if (legacy && typeof legacy.root === 'string' && legacy.root && Array.isArray(legacy.tabs)) {
    return { [legacy.root]: { ...legacy, tabs: legacy.tabs.filter(isTab), expanded: legacy.expanded ?? [] } }
  }
  return {}
}

// Kept in memory so a root switch never loses another root's session.
export const sessions = readSessions()

function writeSessions(): void {
  writeJSON(SESSIONS_KEY, Object.fromEntries(Object.entries(sessions).slice(-MAX_SESSIONS)))
}

/** Stores one root's session, newest last so the oldest root is dropped first. */
export function saveSession(session: Session): void {
  delete sessions[session.root]
  sessions[session.root] = session
  for (const root of Object.keys(sessions).slice(0, Math.max(0, Object.keys(sessions).length - MAX_SESSIONS))) {
    delete sessions[root]
  }
  writeSessions()
}

/** A saved caret; older blobs lack it and junk values fall back to the first line. */
export function readCursor(cursor: unknown): { line: number; col: number } {
  const c = cursor as Partial<{ line: number; col: number }> | null
  if (!c || typeof c.line !== 'number' || typeof c.col !== 'number' || !Number.isFinite(c.line) || !Number.isFinite(c.col)) {
    return { line: 1, col: 1 }
  }
  return { line: Math.max(1, Math.round(c.line)), col: Math.max(1, Math.round(c.col)) }
}

/** A saved scroll offset; older blobs lack it and junk values become the top. */
export function readScroll(scroll: unknown): number {
  return typeof scroll === 'number' && Number.isFinite(scroll) ? Math.max(0, Math.round(scroll)) : 0
}
