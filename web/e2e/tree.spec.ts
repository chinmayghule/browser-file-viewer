import { expect, test, type Page } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const serverDir = path.resolve(import.meta.dirname, '../../server')

let bfv: ChildProcess
let url: string
let project: string

test.beforeAll(async () => {
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-tree-bin-'))
  const bin = path.join(binDir, 'bfv')
  execFileSync('go', ['build', '-o', bin, './cmd/bfv'], { cwd: serverDir, stdio: 'inherit' })

  project = fs.mkdtempSync(path.join(os.tmpdir(), 'bfv-tree-project-'))
  fs.writeFileSync(path.join(project, '.dockerignore'), 'node_modules\n')
  fs.writeFileSync(path.join(project, 'README.md'), '# project\n')
  fs.mkdirSync(path.join(project, 'shared'))
  fs.writeFileSync(path.join(project, 'shared', 'keep.txt'), 'keep\n')

  // Rootless: the UI picks the folder, like the home spec.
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

/** Opens the temp project through the home screen's folder picker. */
async function openProject(page: Page): Promise<void> {
  await page.goto(url)
  // The server keeps a root across tests in this file: get back to Home first.
  const home = page.getByRole('button', { name: 'Home' })
  const open = page.getByRole('button', { name: 'Open folder' })
  await expect(home.or(open).first()).toBeVisible()
  if (await home.isVisible()) await home.click()
  await open.click()
  const dialog = page.getByRole('dialog')
  const pathInput = dialog.getByRole('textbox', { name: 'Folder path' })
  await pathInput.fill(project)
  await pathInput.press('Enter')
  await dialog.getByRole('button', { name: 'Open this folder' }).click()
  await expect(page.locator('[data-tree-path="README.md"]')).toBeVisible()
}

/**
 * Drags one tree row onto another with a real DataTransfer. Playwright's
 * dragTo would need a visible drop zone; the rows are the zones here.
 */
async function dragRow(page: Page, from: string, to: string): Promise<void> {
  await page.evaluate(
    ([from, to]) => {
      const rows = [...document.querySelectorAll<HTMLElement>('[data-tree-path]')]
      const source = rows.find((el) => el.dataset.treePath === from)
      const target = rows.find((el) => el.dataset.treePath === to)
      if (!source || !target) throw new Error(`missing row: ${!source ? from : to}`)
      const data = new DataTransfer()
      data.setData('application/x-bfv-path', from)
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: data }))
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }))
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
      source.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: data }))
    },
    [from, to],
  )
}

test('moves a root file into a folder and back to the root', async ({ page }) => {
  await openProject(page)

  // Into the folder: expand it first so its listing is loaded.
  await page.locator('[data-tree-path="shared"]').click()
  await expect(page.locator('[data-tree-path="shared/keep.txt"]')).toBeVisible()
  await dragRow(page, '.dockerignore', 'shared')

  await expect(page.locator('[data-tree-path="shared/.dockerignore"]')).toBeVisible()
  await expect(page.locator('[data-tree-path=".dockerignore"]')).toHaveCount(0)
  expect(fs.existsSync(path.join(project, 'shared', '.dockerignore'))).toBe(true)

  // Back to the root, dropped on a root file row (the root has no empty space).
  await dragRow(page, 'shared/.dockerignore', 'README.md')

  await expect(page.locator('[data-tree-path=".dockerignore"]')).toBeVisible()
  await expect(page.locator('[data-tree-path="shared/.dockerignore"]')).toHaveCount(0)
  expect(fs.readFileSync(path.join(project, '.dockerignore'), 'utf8')).toBe('node_modules\n')
  expect(fs.existsSync(path.join(project, 'shared', '.dockerignore'))).toBe(false)
})

test('multi-selects with Ctrl and Shift and clears with Escape', async ({ page }) => {
  await openProject(page)
  const row = (p: string) => page.locator(`[data-tree-path="${p}"]`)
  const selected = page.locator('[role="treeitem"][aria-selected="true"]')

  // A plain click selects one row; Ctrl+click adds without opening.
  await row('README.md').click()
  await expect(selected).toHaveCount(1)
  await row('shared').click({ modifiers: ['Control'] })
  await expect(selected).toHaveCount(2)
  await expect(row('shared')).toHaveAttribute('aria-expanded', 'false')

  // Shift+click ranges over the visible flattened order.
  await row('shared').click() // expands, selects only shared
  await row('README.md').click()
  await row('shared').click({ modifiers: ['Shift'] })
  await expect(selected).toHaveCount(4) // shared, its two children, README.md
  await expect(page.getByRole('status')).toContainText('4 selected')

  await page.keyboard.press('Escape')
  await expect(selected).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('deletes selected entries to the trash with undo, or permanently', async ({ page }) => {
  await openProject(page)
  const row = (p: string) => page.locator(`[data-tree-path="${p}"]`)

  // Two rows selected with Ctrl, deleted together.
  await row('README.md').click()
  await row('.dockerignore').click({ modifiers: ['Control'] })
  await row('README.md').press('Delete')

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('README.md')
  await expect(dialog).toContainText('.dockerignore')
  await dialog.getByRole('button', { name: 'Move to trash' }).click()

  await expect(row('README.md')).toHaveCount(0)
  await expect(row('.dockerignore')).toHaveCount(0)

  // Undo brings both back from the trash.
  const toast = page.getByRole('status').filter({ hasText: 'Moved to trash' })
  await expect(toast).toBeVisible()
  await toast.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(row('README.md')).toBeVisible()
  await expect(row('.dockerignore')).toBeVisible()

  // A permanent delete is not undoable.
  await row('README.md').click()
  await row('README.md').press('Delete')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete permanently' }).click()

  await expect(row('README.md')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Moved to trash' })).toHaveCount(0)
  expect(fs.existsSync(path.join(project, 'README.md'))).toBe(false)
})
