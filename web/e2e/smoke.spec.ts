import { expect, test } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const serverDir = path.resolve(import.meta.dirname, '../../server')

let bfv: ChildProcess
let url: string
let project: string

test.beforeAll(async () => {
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-e2e-bin-'))
  const bin = path.join(binDir, 'bfv')
  execFileSync('go', ['build', '-o', bin, './cmd/bfv'], { cwd: serverDir, stdio: 'inherit' })

  project = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-e2e-project-'))
  fs.writeFileSync(path.join(project, 'hello.ts'), 'export const hello = "world"\n')
  fs.writeFileSync(
    path.join(project, 'README.md'),
    '# Smoke\n\nSome *markdown*.\n\n[A link](https://example.com).\n\n```ts\nconst answer: number = 42\n```\n\n| Name | Value |\n| ---- | ----: |\n| a    |     1 |\n',
  )
  // Over the 1MB guard: rendered as escaped plain text.
  fs.writeFileSync(path.join(project, 'big.md'), `# Big\n\n${'word '.repeat(250_000)}`)
  fs.writeFileSync(
    path.join(project, 'mermaid.md'),
    '# Mermaid\n\n```mermaid\ngraph TD\n  A[Start] --> B{Choice}\n  B -->|Yes| C[End]\n```\n',
  )
  fs.writeFileSync(
    path.join(project, 'icon.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect width="120" height="80" fill="#3b82f6"/></svg>\n',
  )
  // A 1x1 transparent PNG.
  fs.writeFileSync(
    path.join(project, 'pixel.png'),
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
  )
  fs.writeFileSync(path.join(project, 'rename-me.ts'), 'export const n = 1\n')
  // Multi-line fixture: a content-search hit on line 2 must reveal that line.
  fs.writeFileSync(path.join(project, 'jump.ts'), "line one\nconst marker = 'jump-target'\nline three\n")
  const indented = 'function f() {\n    return 1\n}\n'
  fs.writeFileSync(path.join(project, 'indent.ts'), indented)
  fs.writeFileSync(path.join(project, 'indent-b.ts'), indented)
  fs.mkdirSync(path.join(project, 'big'))
  for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(project, 'big', `f${i}.ts`), `export const n = ${i}\n`)

  bfv = spawn(bin, ['-open=false', project], { stdio: ['ignore', 'pipe', 'pipe'] })
  url = await new Promise<string>((resolve, reject) => {
    let out = ''
    bfv.stdout!.on('data', (chunk) => {
      out += chunk
      const match = out.match(/open (http:\/\/\S+)/)
      if (match) resolve(match[1])
    })
    bfv.on('exit', (code) => reject(new Error(`bfv exited (${code})\n${out}`)))
  })
})

test.afterAll(() => {
  bfv?.kill()
})

test('browses the tree and opens a file', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  await expect(page.getByRole('tab', { name: /hello\.ts/ })).toBeVisible()
  await expect(page.locator('.cm-content')).toContainText('export const hello')
  await expect(page.getByText('TypeScript', { exact: true })).toBeVisible()
})

test('edits and saves with Ctrl+S', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  await expect(page.locator('.cm-content')).toContainText('export const hello')
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('\n// edited by smoke test')
  await page.keyboard.press('Control+s')
  await expect
    .poll(() => fs.readFileSync(path.join(project, 'hello.ts'), 'utf8'))
    .toContain('edited by smoke test')
})

test('renames a file from the tree with F2', async ({ page }) => {
  await page.goto(url)
  const row = page.getByRole('treeitem', { name: /rename-me\.ts/ })
  await row.click()
  await expect(page.getByRole('tab', { name: /rename-me\.ts/ })).toBeVisible()
  await row.focus()
  await page.keyboard.press('F2')
  const input = page.getByRole('textbox', { name: /Rename rename-me\.ts/ })
  await input.fill('renamed-me.ts')
  await input.press('Enter')
  await expect(page.getByRole('treeitem', { name: /renamed-me\.ts/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /renamed-me\.ts/ })).toBeVisible()
  expect(fs.existsSync(path.join(project, 'renamed-me.ts'))).toBe(true)
  expect(fs.existsSync(path.join(project, 'rename-me.ts'))).toBe(false)

  // Rename it back so a retry starts from the same project.
  const renamed = page.getByRole('treeitem', { name: /renamed-me\.ts/ })
  await renamed.focus()
  await page.keyboard.press('F2')
  const back = page.getByRole('textbox', { name: /Rename renamed-me\.ts/ })
  await back.fill('rename-me.ts')
  await back.press('Enter')
  await expect(page.getByRole('treeitem', { name: /rename-me\.ts/ })).toBeVisible()
})

test('keeps the tree virtualized for a large directory', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /big$/ }).click()
  await expect(page.getByRole('treeitem', { name: /f0\.ts/ })).toBeVisible()
  // 300 files would all render if the tree lost its viewport height.
  expect(await page.getByRole('treeitem').count()).toBeLessThan(100)
})

test('keeps the full-height layout with the sidebar on the right', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bfv-settings',
      JSON.stringify({ version: 2, settings: { sidebarSide: 'right' }, lspEnabled: false, sidebarOpen: true, fileZooms: {} }),
    )
  })
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  await expect(page.getByRole('tab', { name: /hello\.ts/ })).toBeVisible()
  // The grid must not push the main column into an implicit second row.
  const tabs = await page.getByRole('tablist').boundingBox()
  expect(tabs?.y ?? 999).toBeLessThan(100)
  const aside = await page.getByRole('treeitem', { name: /hello\.ts/ }).boundingBox()
  expect(aside?.x ?? 0).toBeGreaterThan((await page.viewportSize())!.width / 2 - 100)
  // The visibility toggle follows the sidebar to its side instead of staying left.
  const toggle = await page.getByRole('button', { name: 'Toggle sidebar' }).boundingBox()
  expect(toggle?.x ?? 0).toBeGreaterThan((await page.viewportSize())!.width / 2)
})

test('renders the markdown preview', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /README\.md/ }).click()
  await expect(page.getByRole('heading', { name: 'Smoke' })).toBeVisible()
  await expect(page.getByText('Some markdown.')).toBeVisible()
})

test('renders a mermaid fence as an SVG diagram', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /mermaid\.md/ }).click()

  const holder = page.locator('.mermaid-holder')
  // The lazy mermaid chunk is large: Firefox can take several seconds cold.
  await expect(holder.locator('svg')).toBeVisible({ timeout: 15_000 })
  await expect(holder).not.toHaveClass(/mermaid-error/)
})

test('previews SVG and raster images, with the SVG code view reachable', async ({ page }) => {
  await page.goto(url)

  await page.getByRole('treeitem', { name: /icon\.svg/ }).click()
  const svg = page.locator('.image-preview img')
  await expect(svg).toHaveAttribute('alt', 'icon.svg')
  await expect(svg).toBeVisible()
  expect(await svg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)

  // SVG is text: raw mode is the editor, and preview brings the image back.
  const header = page.locator('header')
  await header.getByRole('button', { name: 'Raw', exact: true }).click()
  await expect(page.locator('.cm-content')).toContainText('<svg')
  await header.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(page.locator('.image-preview img')).toBeVisible()

  // Raster images stream from /api/raw and have no code view.
  await page.getByRole('treeitem', { name: /pixel\.png/ }).click()
  const png = page.locator('.image-preview img')
  await expect(png).toHaveAttribute('alt', 'pixel.png')
  await expect(png).toBeVisible()
  expect(await png.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
  await expect(page.getByRole('button', { name: 'Raw', exact: true })).toHaveCount(0)
})

test('zooms the preview and the editor from the viewer header', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /README\.md/ }).click()
  const preview = page.locator('.md-preview')
  await expect(page.getByRole('button', { name: /Zoom 100%/ })).toBeVisible()
  const before = parseFloat(await preview.evaluate((el) => getComputedStyle(el).fontSize))

  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.getByRole('button', { name: /Zoom 110%/ })).toBeVisible()
  const after = parseFloat(await preview.evaluate((el) => getComputedStyle(el).fontSize))
  expect(after).toBeGreaterThan(before)

  // The percentage is editable and clamps to 50-300%.
  await page.getByRole('button', { name: /Zoom 110%/ }).click()
  const input = page.getByRole('textbox', { name: 'Zoom percentage' })
  await input.fill('1000')
  await input.press('Enter')
  await expect(page.getByRole('button', { name: /Zoom 300%/ })).toBeVisible()

  // Raw mode: the same zoom scales the editor font.
  await page.getByRole('button', { name: 'Raw', exact: true }).click()
  await expect
    .poll(async () => parseFloat(await page.locator('.cm-scroller').evaluate((el) => getComputedStyle(el).fontSize)))
    .toBeGreaterThan(21)
})

test('keeps markdown chrome working and links safe', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /README\.md/ }).click()

  const link = page.getByRole('link', { name: 'A link' })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

  const wrap = page.getByRole('button', { name: 'Toggle line wrapping' })
  await wrap.click()
  await expect(wrap).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.code-block.wrap')).toHaveCount(1)

  await page.getByRole('button', { name: 'Open code fullscreen' }).click()
  await expect(page.locator('.svg-overlay.open pre.block-full-content')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.svg-overlay')).not.toHaveClass(/open/)

  await page.getByRole('button', { name: 'Open table fullscreen' }).click()
  await expect(page.locator('.svg-overlay.open table.block-full-content')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.svg-overlay')).not.toHaveClass(/open/)
})

test('reloads the file from disk only after confirming', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('\n// dirty marker')
  await expect(page.locator('.cm-content')).toContainText('dirty marker')

  page.once('dialog', (dialog) => void dialog.dismiss())
  await page.getByRole('button', { name: 'Reload file from disk' }).click()
  await expect(page.locator('.cm-content')).toContainText('dirty marker')

  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Reload file from disk' }).click()
  await expect(page.locator('.cm-content')).not.toContainText('dirty marker')
})

test('renders huge markdown as plain text', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /big\.md/ }).click()
  await expect(page.locator('.md-plain')).toBeVisible()
  await expect(page.locator('.md-body')).toHaveCount(0)
})

test('follows the dark theme in the editor', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bfv-settings', JSON.stringify({ theme: 'dark' })))
  await page.goto(url)
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
  // The language (and its highlight style) may arrive after the LSP attempt.
  await expect.poll(() => page.locator('.cm-content span').count(), { timeout: 15_000 }).toBeGreaterThan(0)
  const colored = await page.evaluate(() => {
    const content = document.querySelector('.cm-content')
    if (!content) return false
    const foreground = getComputedStyle(content).color
    return [...content.querySelectorAll('span')].some((span) => getComputedStyle(span).color !== foreground)
  })
  expect(colored).toBe(true)
})

test('honors the reduce-motion setting', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bfv-settings',
      JSON.stringify({ version: 2, settings: { motion: 'reduce' }, lspEnabled: false, sidebarOpen: true, fileZooms: {} }),
    )
  })
  await page.goto(url)
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce')
  // App-wide: the sidebar transition resolves to (almost) no duration.
  const seconds = await page
    .locator('.app-shell')
    .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration))
  expect(seconds).toBeLessThan(0.01)
})

test('opens quick open with Alt+P and jumps to a file', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+p')
  const input = page.getByRole('combobox', { name: 'Search files and folders…' })
  await expect(input).toBeFocused()
  await input.fill('hello')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: /hello\.ts/ })).toBeVisible()
})

test('expands a folder from quick open', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+p')
  const input = page.getByRole('combobox', { name: 'Search files and folders…' })
  await input.fill('big')
  // The folder itself ranks first: its name is the exact query.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('treeitem', { name: /f0\.ts/ })).toBeVisible()
})

test('closes quick open with Escape', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+p')
  await expect(page.getByRole('combobox', { name: 'Search files and folders…' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('combobox', { name: 'Search files and folders…' })).toHaveCount(0)
})

test('focuses the file search with Alt+Shift+F', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+Shift+f')
  await expect(page.getByRole('textbox', { name: 'Search in files' })).toBeFocused()
})

test('searches file contents and jumps to the matched line', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+Shift+f')
  const input = page.getByRole('textbox', { name: 'Search in files' })
  await expect(input).toBeFocused()
  await input.fill('jump-target')
  const results = page.getByRole('listbox', { name: 'Search results' })
  await expect(results).toContainText('jump.ts')
  await results.getByRole('option').first().click()
  await expect(page.getByRole('tab', { name: /jump\.ts/ })).toBeVisible()
  await expect(page.locator('.cm-content')).toContainText('jump-target')
  await expect(page.getByText(/Ln 2, Col/)).toBeVisible()
})

test('migrates stored Ctrl shortcuts to the Alt scheme', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bfv-settings',
      JSON.stringify({
        version: 2,
        settings: { shortcuts: { search: 'Ctrl+p', sidebar: 'Ctrl+b' } },
        lspEnabled: false,
        sidebarOpen: true,
        fileZooms: {},
      }),
    )
  })
  await page.goto(url)
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (JSON.parse(localStorage.getItem('bfv-settings') ?? '{}') as { settings?: { shortcuts?: Record<string, string> } })
            .settings?.shortcuts,
      ),
    )
    .toMatchObject({ search: 'Alt+Shift+f', quickOpen: 'Alt+p', sidebar: 'Alt+b' })
  await page.keyboard.press('Alt+p')
  await expect(page.getByRole('combobox', { name: 'Search files and folders…' })).toBeVisible()
})

test('creates and opens a new file with Alt+T', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+t')
  const input = page.getByRole('textbox', { name: 'New file path' })
  await input.fill('created-by-test.ts')
  await input.press('Enter')
  await expect(page.getByRole('tab', { name: /created-by-test\.ts/ })).toBeVisible()
  expect(fs.existsSync(path.join(project, 'created-by-test.ts'))).toBe(true)
})

test('reopens a closed tab with Alt+Shift+T', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  const tab = page.getByRole('tab', { name: /hello\.ts/ })
  await expect(tab).toBeVisible()
  await page.keyboard.press('Alt+w')
  await expect(tab).toHaveCount(0)
  await page.keyboard.press('Alt+Shift+t')
  await expect(page.getByRole('tab', { name: /hello\.ts/ })).toBeVisible()
})

test('runs commands from Spotlight with Alt+Shift+P', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+Shift+p')
  const input = page.getByRole('combobox', { name: 'Search commands…' })
  await expect(input).toBeFocused()
  await input.fill('settings')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Settings')
})

test('zooms the app with Alt+= and resets with Alt+0', async ({ page }) => {
  await page.goto(url)
  const zoom = () =>
    page.evaluate(() => (JSON.parse(localStorage.getItem('bfv-settings') ?? '{}') as { settings?: { zoom?: number } }).settings?.zoom)
  await page.keyboard.press('Alt+=')
  await expect.poll(zoom).toBe(1.05)
  await page.keyboard.press('Alt+0')
  await expect.poll(zoom).toBe(1)
})

test('applies the editor font setting live', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  const scroller = page.locator('.cm-scroller')
  await expect(scroller).toBeVisible()
  const fontFamily = () => scroller.evaluate((el) => getComputedStyle(el).fontFamily)

  await page.keyboard.press('Alt+,')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('combobox', { name: 'Editor font' }).click()
  await page.getByRole('option', { name: 'Cascadia Code' }).click()
  await expect(page.getByRole('option', { name: 'Cascadia Code' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Applied through the font compartment: no reopen, no reload.
  await expect.poll(fontFamily).toContain('Cascadia Code')
})

test('detects indentation and applies settings overrides live', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /indent\.ts/ }).click()
  const content = page.locator('.cm-content')
  await expect(content).toBeVisible()

  // Nothing is set explicitly yet: the file's four spaces decide.
  await expect(page.getByTitle('Editor indentation')).toHaveText('Spaces: 4')
  await content.click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Control+s')
  await expect
    .poll(() => fs.readFileSync(path.join(project, 'indent.ts'), 'utf8'))
    .toBe('    function f() {\n    return 1\n}\n')

  // Open a second file, then override to tabs with a 4-wide tab: the cached
  // state of the already-open tab follows without a reopen.
  await page.getByRole('treeitem', { name: /indent-b\.ts/ }).click()
  await expect(page.getByTitle('Editor indentation')).toHaveText('Spaces: 4')
  await page.keyboard.press('Alt+,')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('combobox', { name: 'Indent with' }).click()
  await page.getByRole('option', { name: 'Tabs' }).click()
  await expect(page.getByRole('option', { name: 'Tabs' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Indent size' }).click()
  await page.getByRole('option', { name: '4' }).click()
  await expect(page.getByRole('option', { name: '4' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTitle('Editor indentation')).toHaveText('Tabs: 4')

  await content.click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Control+s')
  await expect
    .poll(() => fs.readFileSync(path.join(project, 'indent-b.ts'), 'utf8'))
    .toBe('\tfunction f() {\n    return 1\n}\n')
})

test('opens settings and rebinds a shortcut', async ({ page }) => {
  await page.goto(url)
  await page.keyboard.press('Alt+,')
  await expect(page.getByRole('dialog')).toBeVisible()
  const recorder = page.getByRole('button', { name: /^Search in files shortcut/ })
  await recorder.click()
  await page.keyboard.press('Control+f')
  await expect(recorder).toHaveAccessibleName(/Ctrl \+ f/)
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (JSON.parse(localStorage.getItem('bfv-settings') ?? '{}') as { settings?: { shortcuts?: { search?: string } } })
            .settings?.shortcuts?.search,
      ),
    )
    .toBe('Ctrl+f')
})

test('opens settings from the sidebar header', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('button', { name: 'Open settings' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Settings')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('toggles the sidebar from the tab strip', async ({ page }) => {
  await page.goto(url)
  const tree = page.getByRole('tree', { name: 'Project files' })
  await expect(tree).toBeVisible()
  // The collapse animates the grid track rather than snapping.
  await expect(page.locator('.app-shell')).toHaveCSS('transition-property', 'grid-template-columns')
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await expect(tree).toBeHidden()
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await expect(tree).toBeVisible()
})

test('closes a tab with the middle mouse button', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
  await page.getByRole('treeitem', { name: /README\.md/ }).click()
  const hello = page.getByRole('tab', { name: /hello\.ts/ })
  await expect(hello).toBeVisible()
  await hello.click({ button: 'middle' })
  await expect(hello).toHaveCount(0)
  await expect(page.getByRole('tab', { name: /README\.md/ })).toBeVisible()
})

test.describe('narrow viewport', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  const tree = (page: import('@playwright/test').Page) => page.getByRole('tree', { name: 'Project files' })

  test('turns the sidebar into a drawer over a full-width editor', async ({ page }) => {
    await page.goto(url)
    // The docked sidebar is hidden under md even though it was open on desktop.
    await expect(tree(page)).toBeHidden()
    const tabs = await page.getByRole('tablist').boundingBox()
    expect(Math.round((tabs?.x ?? 0) + (tabs?.width ?? 0))).toBe(375)
    // The status bar drops the non-essential readouts at this width.
    await expect(page.getByTitle('App zoom (Ctrl +/-)')).toBeHidden()

    await page.getByRole('button', { name: 'Toggle sidebar' }).click()
    await expect(tree(page)).toBeVisible()
    const drawer = await page.locator('aside').boundingBox()
    expect(drawer?.x).toBe(0)
    expect(drawer?.width ?? 999).toBeLessThanOrEqual(375 * 0.85)

    // Opening a file closes the drawer and reveals the tab.
    await page.getByRole('treeitem', { name: /hello\.ts/ }).click()
    await expect(tree(page)).toBeHidden()
    await expect(page.getByRole('tab', { name: /hello\.ts/ })).toBeVisible()

    // Ctrl+B reopens it; Escape closes it.
    await page.keyboard.press('Alt+b')
    await expect(tree(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tree(page)).toBeHidden()
  })

  test('draws the drawer from the right when the sidebar is on the right', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'bfv-settings',
        JSON.stringify({ version: 2, settings: { sidebarSide: 'right' }, lspEnabled: false, sidebarOpen: true, fileZooms: {} }),
      )
    })
    await page.goto(url)
    const tabs = await page.getByRole('tablist').boundingBox()
    expect(tabs?.x ?? 999).toBeLessThan(40)

    await page.getByRole('button', { name: 'Toggle sidebar' }).click()
    await expect(tree(page)).toBeVisible()
    const drawer = await page.locator('aside').boundingBox()
    expect(Math.round((drawer?.x ?? 0) + (drawer?.width ?? 0))).toBe(375)
  })

  test('scrolls the tab strip when the tabs overflow', async ({ page }) => {
    await page.goto(url)
    for (const name of ['hello.ts', 'README.md', 'big.md', 'rename-me.ts']) {
      await page.keyboard.press('Alt+b')
      await page.getByRole('treeitem', { name: new RegExp(name.replace('.', '\\.')) }).click()
    }
    await expect(page.getByRole('button', { name: 'Scroll tabs right' })).toBeVisible()
    const overflow = await page
      .getByRole('tablist')
      .evaluate((el) => el.scrollWidth > el.clientWidth)
    expect(overflow).toBe(true)
  })

  test('fits the dialogs in the viewport', async ({ page }) => {
    await page.goto(url)
    await page.keyboard.press('Alt+,')
    const settings = page.getByRole('dialog')
    await expect(settings).toBeVisible()
    let box = await settings.boundingBox()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(8)
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(367)
    await page.keyboard.press('Escape')
    await expect(settings).toHaveCount(0)

    await page.keyboard.press('Alt+b')
    await page.getByRole('button', { name: 'Home' }).click()
    await page.getByRole('button', { name: 'Open folder' }).click()
    const picker = page.getByRole('dialog')
    await expect(picker).toBeVisible()
    box = await picker.boundingBox()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(8)
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(367)
  })
})
