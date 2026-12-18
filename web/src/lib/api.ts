// Typed client for the bfv HTTP/WebSocket API.

export type Entry = {
  name: string
  path: string
  dir: boolean
  size?: number
  mtime: number
}

export type FsEvent = { path: string; op: string }

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Reads the token from ?token= once, then keeps it in sessionStorage. */
export function takeToken(): string {
  const url = new URL(location.href)
  const fromQuery = url.searchParams.get('token')
  if (fromQuery) {
    sessionStorage.setItem('bfv:token', fromQuery)
    url.searchParams.delete('token')
    history.replaceState(null, '', url)
    return fromQuery
  }
  return sessionStorage.getItem('bfv:token') ?? ''
}

export class Api {
  private token: string

  constructor(token: string) {
    this.token = token
  }

  private async request(path: string, init?: RequestInit): Promise<Response> {
    const res = await fetch(path, {
      ...init,
      headers: { 'X-BFV-Token': this.token, ...init?.headers },
    })
    if (!res.ok) throw new ApiError(res.status, await res.text())
    return res
  }

  async list(path: string): Promise<Entry[]> {
    const res = await this.request(`/api/tree?path=${encodeURIComponent(path)}`)
    return res.json()
  }

  async read(path: string): Promise<string> {
    const res = await this.request(`/api/file?path=${encodeURIComponent(path)}`)
    return res.text()
  }

  async save(path: string, content: string): Promise<void> {
    await this.request(`/api/file?path=${encodeURIComponent(path)}`, { method: 'PUT', body: content })
  }

  /** Opens the event socket; returns a closer. */
  watch(onEvents: (events: FsEvent[]) => void): () => void {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(this.token)}`)
    ws.onmessage = (m) => {
      try {
        const data = JSON.parse(String(m.data))
        if (data?.type === 'fs' && Array.isArray(data.events)) onEvents(data.events)
      } catch {
        // ignore malformed frames
      }
    }
    return () => ws.close()
  }
}
