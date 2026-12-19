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
  fs.writeFileSync(path.join(project, 'README.md'), '# Smoke\n\nSome *markdown*.\n')
  fs.writeFileSync(path.join(project, 'rename-me.ts'), 'export const n = 1\n')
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
  await page.getByRole('treeitem', { name: /big/ }).click()
  await expect(page.getByRole('treeitem', { name: /f0\.ts/ })).toBeVisible()
  // 300 files would all render if the tree lost its viewport height.
  expect(await page.getByRole('treeitem').count()).toBeLessThan(100)
})

test('renders the markdown preview', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /README\.md/ }).click()
  await expect(page.getByRole('heading', { name: 'Smoke' })).toBeVisible()
  await expect(page.getByText('Some markdown.')).toBeVisible()
})
