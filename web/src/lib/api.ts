// Typed client for the bfv HTTP/WebSocket API.

export type Entry = {
  name: string
  path: string
  dir: boolean
  size?: number
  mtime: number
}

export type FsEvent = { path: string; op: string }

export type Match = { path: string; line: number; text: string }

/** One file or folder in the recursive quick-open index. */
export type IndexEntry = { path: string; dir: boolean }

/** One entry removed by a delete; trash is the token that restores it. */
export type DeletedEntry = { path: string; trash?: string }

export type DeleteReport = {
  deleted: DeletedEntry[]
  failed: { path: string; error: string }[]
}

export type RestoreReport = {
  restored: { path: string; trash: string }[]
  failed: { trash: string; error: string }[]
}

/** One subdirectory in a browse listing. */
export type BrowseEntry = { name: string; path: string }

/** One directory level for the folder picker. */
export type BrowseListing = { path: string; parent: string; dirs: BrowseEntry[] }

/** Reads a newline-delimited JSON body, handing each parsed line to onLine. */
async function readNDJSON(res: Response, onLine: (line: Record<string, unknown>) => void): Promise<void> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += value
    let nl = buf.indexOf('\n')
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line) onLine(JSON.parse(line) as Record<string, unknown>)
      nl = buf.indexOf('\n')
    }
  }
}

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

  async info(): Promise<{ root: string; name: string }> {
    const res = await this.request('/api/info')
    return res.json()
  }

  /** Lists the subdirectories of an absolute path (the server's home by default). */
  async browse(path?: string): Promise<BrowseListing> {
    const query = path ? `?path=${encodeURIComponent(path)}` : ''
    const res = await this.request(`/api/browse${query}`)
    return res.json()
  }

  /** Makes path the project root on the server; resolves to the real path. */
  async switchRoot(path: string): Promise<{ root: string }> {
    const res = await this.request('/api/root', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    })
    return res.json()
  }

  /** Releases the server's project root; the UI goes home. */
  async closeRoot(): Promise<void> {
    await this.request('/api/root', { method: 'DELETE' })
  }

  /** Absolute WebSocket URL for a server endpoint, with the token. */
  wsURL(path: string, params: Record<string, string> = {}): string {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const url = new URL(`${proto}://${location.host}${path}`)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    url.searchParams.set('token', this.token)
    return url.toString()
  }

  /** Same-origin URL for a file's raw bytes (/api/raw), for image sources. */
  rawURL(path: string): string {
    const query = new URLSearchParams({ path, token: this.token })
    return `/api/raw?${query.toString()}`
  }

  async read(path: string): Promise<string> {
    const res = await this.request(`/api/file?path=${encodeURIComponent(path)}`)
    return res.text()
  }

  async save(path: string, content: string): Promise<void> {
    await this.request(`/api/file?path=${encodeURIComponent(path)}`, { method: 'PUT', body: content })
  }

  /** Renames or moves one entry; `to` is the full destination path. */
  async move(from: string, to: string): Promise<void> {
    await this.request(`/api/move?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { method: 'POST' })
  }

  /** Deletes entries into the undoable trash, or from disk when permanent. */
  async delete(paths: string[], permanent = false): Promise<DeleteReport> {
    const res = await this.request('/api/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths, permanent }),
    })
    return res.json()
  }

  /** Undoes deletes: tokens come from a delete report's trash field. */
  async restore(trash: string[]): Promise<RestoreReport> {
    const res = await this.request('/api/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trash }),
    })
    return res.json()
  }

  /** Streams search matches as they arrive from the server. */
  async search(query: string, onMatch: (m: Match) => void, signal?: AbortSignal): Promise<void> {
    const res = await this.request(`/api/search?q=${encodeURIComponent(query)}`, { signal })
    await readNDJSON(res, (parsed) => {
      if (!parsed.error) onMatch(parsed as Match)
    })
  }

  /** Streams the whole project index (files and folders) for quick open. */
  async files(onEntry: (entry: IndexEntry) => void, signal?: AbortSignal): Promise<void> {
    const res = await this.request('/api/files', { signal })
    await readNDJSON(res, (parsed) => {
      if (typeof parsed.path === 'string') onEntry(parsed as IndexEntry)
    })
  }

  /**
   * Opens the event socket; returns a closer. onRoot fires when the server
   * reports a new project root (the authoritative answer to a switch).
   */
  watch(onEvents: (events: FsEvent[]) => void, onRoot?: (root: string) => void): () => void {
    const ws = new WebSocket(this.wsURL('/ws'))
    ws.onmessage = (m) => {
      try {
        const data = JSON.parse(String(m.data))
        if (data?.type === 'fs' && Array.isArray(data.events)) onEvents(data.events)
        else if (data?.type === 'root' && typeof data.root === 'string') onRoot?.(data.root)
      } catch {
        // ignore malformed frames
      }
    }
    return () => ws.close()
  }
}
