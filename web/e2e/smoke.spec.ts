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

test('renders the markdown preview', async ({ page }) => {
  await page.goto(url)
  await page.getByRole('treeitem', { name: /README\.md/ }).click()
  await expect(page.getByRole('heading', { name: 'Smoke' })).toBeVisible()
  await expect(page.getByText('Some markdown.')).toBeVisible()
})
