// The store module reads browser storage at import time. Node tests get an
// in-memory stand-in instead of a DOM.
import { vi } from 'vitest'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size
    },
  }
}

vi.stubGlobal('localStorage', memoryStorage())
vi.stubGlobal('sessionStorage', memoryStorage())
vi.stubGlobal('location', { href: 'http://localhost/', protocol: 'http:', host: 'localhost' })
vi.stubGlobal('history', { replaceState: () => {} })
