#!/usr/bin/env node
// Measure the bfv web UI's memory footprint in headless Chromium.
//
// Starts ./bfv on 127.0.0.1:0 against a generated throwaway project, opens the
// app with Playwright, opens two files, and reports:
//   - JS heap (CDP Performance.getMetrics) on a blank tab and after load
//   - DOM node count after load
//   - Chromium process-tree RSS (blank baseline, loaded total, delta)
//
// Playwright is not a repo dependency: it resolves from PLAYWRIGHT_DIR
// (default /tmp/opencode/fx-repro/node_modules).
//
// Usage: node scripts/measure-web.mjs [--json]
// Env:   BFV_BIN, PLAYWRIGHT_DIR, KEEP_PROJECT=1
//
// Only the bfv process this script spawned is ever signalled, and the temp
// project dir is removed on exit.

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(HERE, '..')
const JSON_OUT = process.argv.includes('--json')
const KEEP_PROJECT = process.env.KEEP_PROJECT === '1'
const PW_DIR = process.env.PLAYWRIGHT_DIR || '/tmp/opencode/fx-repro/node_modules'
const BIN = path.resolve(process.env.BFV_BIN || path.join(REPO, 'bfv'))
const PORT_NEVER = 4477 // reserved; this script only ever asks the OS for a port

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const mb = (bytes) => +(bytes / 1024 / 1024).toFixed(1)
const kbToMb = (kb) => +(kb / 1024).toFixed(1)

// ---------------------------------------------------------------- fixture ---

function makeRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const WORDS = [
  'viewer', 'stream', 'buffer', 'socket', 'token', 'editor', 'layout',
  'render', 'cache', 'watch', 'parse', 'atomic', 'session', 'window',
  'cursor', 'scroll', 'tree', 'entry', 'status', 'event',
]

function sentence(rng, words = 8) {
  const out = []
  for (let i = 0; i < words; i++) out.push(WORDS[Math.floor(rng() * WORDS.length)])
  return out.join(' ')
}

function fileBody(rng, ext, name) {
  const lines = []
  const n = 12 + Math.floor(rng() * 30)
  if (ext === '.ts' || ext === '.tsx') {
    lines.push(`// ${name} - generated fixture`)
    for (let i = 0; i < n; i++) {
      const fn = `${WORDS[Math.floor(rng() * WORDS.length)]}${i}`
      lines.push(`export function ${fn}(input: string): string {`)
      lines.push(`  // ${sentence(rng, 6)}`)
      lines.push(`  return input + '${sentence(rng, 4)}'`)
      lines.push('}')
    }
  } else if (ext === '.md') {
    lines.push(`# ${name}`)
    for (let i = 0; i < n; i++) lines.push(`${sentence(rng, 3)}\n\n${sentence(rng, 18)}.`)
  } else if (ext === '.json') {
    const obj = {}
    for (let i = 0; i < n; i++) obj[`${WORDS[Math.floor(rng() * WORDS.length)]}${i}`] = sentence(rng, 4)
    lines.push(JSON.stringify(obj, null, 2))
  } else if (ext === '.css') {
    for (let i = 0; i < n; i++) {
      lines.push(`.${WORDS[Math.floor(rng() * WORDS.length)]}-${i} {`)
      lines.push(`  color: oklch(${(rng() * 100).toFixed(1)}% 0.1 ${Math.floor(rng() * 360)});`)
      lines.push(`  padding: ${Math.floor(rng() * 12)}px;`)
      lines.push('}')
    }
  } else {
    lines.push(`# ${name}`)
    for (let i = 0; i < n; i++) lines.push(`${sentence(rng, 12)}`)
  }
  return lines.join('\n') + '\n'
}

async function makeProject(dir) {
  const rng = makeRng(0xbf1)
  const files = []
  const dirs = new Set()
  let bytes = 0

  const mkdir = async (rel) => {
    await fsp.mkdir(path.join(dir, rel), { recursive: true })
    dirs.add(rel)
  }
  const write = async (rel, content) => {
    const parent = path.dirname(rel)
    await fsp.mkdir(path.join(dir, parent), { recursive: true })
    await fsp.writeFile(path.join(dir, rel), content)
    files.push(rel)
    if (parent !== '.') dirs.add(parent)
    bytes += Buffer.byteLength(content)
  }

  const rootFiles = ['README.md', 'package.json', 'tsconfig.json', 'index.ts', 'App.tsx', 'LICENSE', 'vite.config.ts', '.gitignore']
  for (const name of rootFiles) {
    const ext = path.extname(name) || '.txt'
    await write(name, fileBody(rng, ext, name))
  }

  const areas = [
    ['src/components', '.tsx'],
    ['src/lib', '.ts'],
    ['src/state', '.ts'],
    ['src/styles', '.css'],
    ['docs', '.md'],
    ['tests', '.test.ts'],
    ['scripts', '.mjs'],
    ['fixtures', '.json'],
  ]
  for (const [area, ext] of areas) {
    for (let d = 1; d <= 6; d++) {
      const rel = `${area}/module-${d}`
      await mkdir(rel)
      for (let f = 1; f <= 10; f++) {
        const name = `${WORDS[(d + f) % WORDS.length]}-${f}${ext}`
        await write(`${rel}/${name}`, fileBody(rng, ext, name))
      }
    }
  }

  // A few large files so the tree is realistic, not just many tiny files.
  const large = [
    ['data/corpus.jsonl', 2 * 1024 * 1024, '.json'],
    ['src/generated/schema.ts', 4 * 1024 * 1024, '.ts'],
    ['docs/CHANGELOG.md', 1.5 * 1024 * 1024, '.md'],
  ]
  for (const [rel, size, ext] of large) {
    const chunk = fileBody(rng, ext, path.basename(rel))
    await write(rel, chunk.repeat(Math.ceil(size / chunk.length)).slice(0, size))
  }

  return { files, dirs: [...dirs], bytes }
}

// ----------------------------------------------------------------- server ---

function startServer(projectDir) {
  const child = spawn(BIN, ['-addr', '127.0.0.1:0', '-open=false', projectDir], {
    cwd: REPO,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (d) => {
    stderr += d
  })

  const url = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`bfv printed no URL in 15s\n${stderr}`)), 15_000)
    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      const m = line.match(/^open\s+(http:\/\/\S+)/)
      if (!m) return
      clearTimeout(timer)
      rl.close()
      resolve(m[1])
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`bfv exited early (code ${code})\n${stderr}`))
    })
    child.once('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })

  return { child, url }
}

async function waitReady(url) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // not listening yet
    }
    await sleep(100)
  }
  throw new Error(`bfv never answered at ${url}`)
}

async function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGTERM')
  const exited = await Promise.race([once(child, 'exit').then(() => true), sleep(5000).then(() => false)])
  if (exited) return
  child.kill('SIGKILL')
  await once(child, 'exit').catch(() => {})
}

// ------------------------------------------------------------ proc stats ---

function listPids() {
  return fs
    .readdirSync('/proc')
    .filter((name) => /^\d+$/.test(name))
    .map(Number)
}

function ppidOf(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8')
    return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])
  } catch {
    return -1
  }
}

function rssKb(pid) {
  try {
    const m = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)/m)
    return m ? Number(m[1]) : 0
  } catch {
    return 0
  }
}

/** All descendants of root, via the process-level parent map. Chromium
 *  spawns children from helper threads, so per-thread `children` files miss
 *  renderers; ppid does not. */
function processTree(root) {
  const byParent = new Map()
  for (const pid of listPids()) {
    const ppid = ppidOf(pid)
    const siblings = byParent.get(ppid)
    if (siblings) siblings.push(pid)
    else byParent.set(ppid, [pid])
  }
  const seen = new Set()
  const queue = [root]
  while (queue.length) {
    const pid = queue.pop()
    if (seen.has(pid)) continue
    seen.add(pid)
    queue.push(...(byParent.get(pid) ?? []))
  }
  return [...seen]
}

function treeRss(root) {
  const pids = processTree(root)
  let kb = 0
  let live = 0
  for (const pid of pids) {
    const rss = rssKb(pid)
    if (rss > 0) {
      kb += rss
      live++
    }
  }
  return { kb, mb: kbToMb(kb), processes: live }
}

/** Median of a few samples: Chromium's RSS jitters run to run. */
async function sampleTreeRss(root, samples = 3) {
  const reads = []
  let last
  for (let i = 0; i < samples; i++) {
    last = treeRss(root)
    reads.push(last.kb)
    if (i < samples - 1) await sleep(250)
  }
  reads.sort((a, b) => a - b)
  const kb = reads[Math.floor(reads.length / 2)]
  return { kb, mb: kbToMb(kb), processes: last.processes }
}

/** The chromium we launched is the new direct child of this node process. */
async function findBrowserRoot(before) {
  for (let i = 0; i < 50; i++) {
    for (const pid of listPids()) {
      if (before.has(pid) || ppidOf(pid) !== process.pid) continue
      try {
        if (/chrome|chromium/i.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'))) return pid
      } catch {
        // raced with exit
      }
    }
    await sleep(100)
  }
  throw new Error('could not find the chromium process launched by Playwright')
}

// ------------------------------------------------------------- playwright ---

async function loadPlaywright() {
  for (const name of ['index.mjs', 'index.js']) {
    const file = path.join(PW_DIR, 'playwright', name)
    if (fs.existsSync(file)) return import(pathToFileURL(file).href)
  }
  throw new Error(`playwright not found under ${PW_DIR} (set PLAYWRIGHT_DIR)`)
}

async function heapSizes(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics')
  const value = (name) => metrics.find((m) => m.name === name)?.value ?? 0
  return { used: value('JSHeapUsedSize'), total: value('JSHeapTotalSize') }
}

// ------------------------------------------------------------------- main ---

async function main() {
  await fsp.access(BIN, fs.constants.X_OK).catch(() => {
    throw new Error(`no executable bfv binary at ${BIN} (set BFV_BIN)`)
  })

  const projectDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'bfv-measure-web-'))
  let server
  let browser
  let cleaned = false

  const cleanup = async () => {
    if (cleaned) return
    cleaned = true
    try {
      await browser?.close()
    } catch {
      // already gone
    }
    await stopServer(server?.child)
    if (KEEP_PROJECT) console.error(`kept fixture: ${projectDir}`)
    else await fsp.rm(projectDir, { recursive: true, force: true })
  }

  const onSignal = (sig) => {
    cleanup().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    const project = await makeProject(projectDir)
    server = startServer(projectDir)
    const url = await server.url
    const port = Number(new URL(url).port)
    if (port === PORT_NEVER) throw new Error(`bfv picked reserved port ${PORT_NEVER}`)
    await waitReady(url)

    const { chromium } = await loadPlaywright()
    const before = new Set(listPids())
    browser = await chromium.launch({ headless: true })
    const rootPid = await findBrowserRoot(before)

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')

    // Baseline: blank tab in the same browser and renderer.
    await page.goto('about:blank')
    await sleep(800)
    const blank = { heap: await heapSizes(cdp), rss: await sampleTreeRss(rootPid) }

    // Load the app and wait for the file tree.
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.locator('[role="tree"]').waitFor()
    await page.locator('[role="treeitem"]').first().waitFor()

    // Open a markdown file (preview) and a JSON file (CodeMirror editor).
    for (const name of ['README.md', 'package.json']) {
      await page.locator('[role="treeitem"]', { hasText: name }).first().click()
      await page.locator('[role="tab"]', { hasText: name }).first().waitFor()
    }
    await page.locator('.cm-editor').waitFor()
    await sleep(1000)

    const loaded = {
      heap: await heapSizes(cdp),
      rss: await sampleTreeRss(rootPid),
      domNodes: await page.evaluate(() => document.getElementsByTagName('*').length),
    }

    const report = {
      browser: 'chromium headless',
      project: {
        files: project.files.length,
        dirs: project.dirs.length,
        mb: mb(project.bytes),
      },
      domNodes: loaded.domNodes,
      jsHeap: {
        blankMB: mb(blank.heap.used),
        loadedMB: mb(loaded.heap.used),
        deltaMB: mb(loaded.heap.used - blank.heap.used),
        totalMB: mb(loaded.heap.total),
      },
      rss: {
        processes: loaded.rss.processes,
        blankMB: blank.rss.mb,
        loadedMB: loaded.rss.mb,
        deltaMB: kbToMb(loaded.rss.kb - blank.rss.kb),
      },
    }

    if (JSON_OUT) {
      console.log(JSON.stringify(report, null, 2))
    } else {
      console.log('bfv web memory (chromium headless)')
      console.log(`  project     ${report.project.files} files / ${report.project.dirs} dirs / ${report.project.mb} MB`)
      console.log(`  dom nodes   ${report.domNodes}`)
      console.log(`  js heap     ${report.jsHeap.blankMB} MB blank -> ${report.jsHeap.loadedMB} MB loaded (delta ${report.jsHeap.deltaMB >= 0 ? '+' : ''}${report.jsHeap.deltaMB} MB, total ${report.jsHeap.totalMB} MB)`)
      console.log(`  browser rss ${report.rss.blankMB} MB blank -> ${report.rss.loadedMB} MB loaded (delta ${report.rss.deltaMB >= 0 ? '+' : ''}${report.rss.deltaMB} MB across ${report.rss.processes} procs)`)
    }
  } finally {
    await cleanup()
  }
}

main().catch((err) => {
  console.error(`measure-web: ${err.message}`)
  process.exitCode = 1
})
