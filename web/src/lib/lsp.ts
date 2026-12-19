// LSP client wiring: one CodeMirror LSP client per language, connected over
// WebSocket to the Go bridge.

import { LSPClient, languageServerExtensions, type Transport } from '@codemirror/lsp-client'
import type { Extension } from '@codemirror/state'
import { api, store } from '../state/store'

const LSP_INIT_TIMEOUT_MS = 5000

/** Language id the Go server expects in /ws/lsp?lang=, or null. */
export function langIdForPath(path: string): string | null {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  switch (ext) {
    case 'ts':
    case 'tsx':
      return 'typescript'
    case 'js':
    case 'jsx':
    case 'mjs':
      return 'javascript'
    case 'go':
      return 'go'
    case 'py':
      return 'python'
    default:
      return null
  }
}

/** file:// URI for a project-relative path; must byte-match server output. */
export function fileURI(root: string, path: string): string {
  return 'file://' + encodeURI(path ? `${root}/${path}` : root)
}

function wsTransport(url: string): Promise<Transport> {
  const handlers = new Set<(value: string) => void>()
  const sock = new WebSocket(url)
  sock.onmessage = (e) => {
    for (const h of handlers) h(String(e.data))
  }
  return new Promise((resolve, reject) => {
    sock.onopen = () =>
      resolve({
        send: (message) => sock.send(message),
        subscribe: (handler) => {
          handlers.add(handler)
        },
        unsubscribe: (handler) => {
          handlers.delete(handler)
        },
      })
    sock.onerror = () => reject(new Error('lsp socket failed'))
  })
}

const clients = new Map<string, Promise<LSPClient>>()

function clientFor(lang: string): Promise<LSPClient> {
  let pending = clients.get(lang)
  if (!pending) {
    pending = connect(lang)
    clients.set(lang, pending)
    pending.catch(() => clients.delete(lang))
  }
  return pending
}

async function connect(lang: string): Promise<LSPClient> {
  const root = store.rootPath
  if (!root) throw new Error('project root unknown')
  const transport = await wsTransport(api.wsURL('/ws/lsp', { lang }))
  const client = new LSPClient({
    rootUri: fileURI(root, ''),
    extensions: languageServerExtensions(),
  }).connect(transport)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      client.initializing,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('lsp init timeout')), LSP_INIT_TIMEOUT_MS)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
  return client
}

/** The LSP extension for one file, or [] when unsupported or switched off. */
export async function lspExtensionFor(path: string): Promise<Extension> {
  const lang = langIdForPath(path)
  if (!lang || !store.lspEnabled || !store.rootPath) return []
  try {
    const client = await clientFor(lang)
    const uri = fileURI(store.rootPath, path)
    return client.plugin(uri, path.endsWith('x') ? `${lang}react` : lang)
  } catch {
    return []
  }
}
