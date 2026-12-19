/**
 * localStorage helpers: unreadable or unavailable storage degrades to a miss.
 * Shared by the store, its session blob and the recents list.
 */

/** Parses one stored JSON value, or null when it is missing or malformed. */
export function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

/** Writes one JSON value; a full or unavailable storage just skips the write. */
export function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage full or unavailable: losing this is fine
  }
}
