import { expect, test } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const serverDir = path.resolve(import.meta.dirname, '../../server')

let bfv: ChildProcess
let url: string
let project: string
let second: string

test.beforeAll(async () => {
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-home-bin-'))
  const bin = path.join(binDir, 'bfv')
  execFileSync('go', ['build', '-o', bin, './cmd/bfv'], { cwd: serverDir, stdio: 'inherit' })

  project = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-home-project-'))
  fs.writeFileSync(path.join(project, 'hello.ts'), 'export const hello = "world"\n')
  fs.mkdirSync(path.join(project, 'nested'))
  fs.writeFileSync(path.join(project, 'nested', 'deep.ts'), 'export const deep = 1\n')

  second = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-home-second-'))
  fs.writeFileSync(path.join(second, 'second.ts'), 'export const second = 2\n')

  // No project argument: the server starts rootless and the UI picks a folder.
  bfv = spawn(bin, ['-open=false'], { stdio: ['ignore', 'pipe', 'pipe'] })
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

test('opens a folder through the picker and edits a file', async ({ page }) => {
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'bfv' })).toBeVisible()

  await page.getByRole('button', { name: 'Open folder' }).click()
  const dialog = page.getByRole('dialog')
  const pathInput = dialog.getByRole('textbox', { name: 'Folder path' })
  await expect(dialog).toBeVisible()

  // A missing folder reports the 404 in the dialog, then a real one loads.
  await pathInput.fill(path.join(project, 'does-not-exist'))
  await pathInput.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('no longer exists')

  await pathInput.fill(project)
  await pathInput.press('Enter')
  await expect(dialog.getByRole('button', { name: 'nested' })).toBeVisible()

  // Navigate into a subfolder and back up with the parent row.
  await dialog.getByRole('button', { name: 'nested' }).click()
  await expect(pathInput).toHaveValue(path.join(project, 'nested'))
  await dialog.getByRole('button', { name: '..' }).click()
  await expect(pathInput).toHaveValue(project)

  await dialog.getByRole('button', { name: 'Open this folder' }).click()

  const treeItem = page.getByRole('treeitem', { name: /hello\.ts/ })
  await expect(treeItem).toBeVisible()
  await treeItem.click()
  await expect(page.getByRole('tab', { name: /hello\.ts/ })).toBeVisible()
  await expect(page.locator('.cm-content')).toContainText('export const hello')
})

test('keeps recents across a reload and reopens from them', async ({ page }) => {
  await page.goto(url)
  // The previous test left a root on the server, so start from the home screen.
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Open folder' }).click()
  const dialog = page.getByRole('dialog')
  const pathInput = dialog.getByRole('textbox', { name: 'Folder path' })
  await pathInput.fill(second)
  await pathInput.press('Enter')
  await expect(dialog.getByText('No subfolders.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Open this folder' }).click()
  await expect(page.getByRole('treeitem', { name: /second\.ts/ })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Home' }).click()
  const recent = page.locator('li').filter({ hasText: second })
  await expect(recent).toBeVisible()
  await recent.getByRole('button').first().click()

  await page.getByRole('treeitem', { name: /second\.ts/ }).click()
  await expect(page.getByRole('tab', { name: /second\.ts/ })).toBeVisible()
  await expect(page.locator('.cm-content')).toContainText('export const second')
})

test('closing a project clears the sidebar and returns home', async ({ page }) => {
  await page.goto(url)
  // The previous test left the second project open.
  await expect(page.getByRole('treeitem', { name: /second\.ts/ })).toBeVisible()

  await page.getByRole('button', { name: 'Close project' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('second')
  await dialog.getByRole('button', { name: 'Close project' }).click()

  // The whole editor shell goes: no sidebar, no tree, the home screen only.
  await expect(page.getByRole('heading', { name: 'bfv' })).toBeVisible()
  await expect(page.getByRole('tree', { name: 'Project files' })).toHaveCount(0)
  await expect(page.getByRole('treeitem', { name: /second\.ts/ })).toHaveCount(0)

  // The close is server-side too: a reload stays on the home screen.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'bfv' })).toBeVisible()
  await expect(page.getByRole('treeitem', { name: /second\.ts/ })).toHaveCount(0)
})
