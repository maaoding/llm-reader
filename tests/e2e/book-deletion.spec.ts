import { showLibrary, enterReading } from './support/workspace'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  cleanupE2eWorkspace,
  createE2eWorkspace,
  launchReader
} from './support/electron-app'

const fixture = resolve('tests/fixtures/complex-reading.txt')

async function expectStoredTxtRemoved(userData: string): Promise<void> {
  await expect
    .poll(async () => {
      try {
        return (await readdir(join(userData, 'library'))).filter((name) => name.endsWith('.txt'))
      } catch {
        return []
      }
    })
    .toEqual([])
}

test('repairs a partial import and restores the readable book on startup after an interrupted deletion', async () => {
  const workspace = await createE2eWorkspace('llm-reader-recover-delete-')
  let application: ElectronApplication | undefined
  try {
    const library = join(workspace.userData, 'library')
    const bytes = await readFile(fixture)
    const stored = join(library, createHash('sha256').update(bytes).digest('hex') + '.txt')
    await mkdir(library, { recursive: true })
    await writeFile(stored, bytes.subarray(0, 5))
    const first = await launchReader({ userData: workspace.userData, importPath: fixture })
    application = first.application
    await expect(first.page.getByTestId('book-item')).toHaveCount(1)
    expect((await readFile(stored)).equals(bytes)).toBe(true)
    const bookId = await first.page.evaluate(async () => (await window.readerApi.listBooks())[0].id)
    await application.close()
    application = undefined
    // Simulate a shutdown after staging the file but before deleting its SQLite row.
    await rename(stored, join(library, '.llm-delete-' + bookId + '.tmp'))
    const next = await launchReader({ userData: workspace.userData })
    application = next.application
    await showLibrary(next.page)
    await next.page.getByTestId('book-item').click()
    await enterReading(next.page)
    await expect(next.page.getByTestId('reader-host')).toContainText('复杂概念')
    expect((await readFile(stored)).equals(bytes)).toBe(true)
    expect((await readdir(library)).filter(name => name.endsWith('.tmp'))).toEqual([])
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('deletes an unopened book from its details modal and keeps it gone after restart', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-delete-unopened-')
  let application: ElectronApplication | undefined

  try {
    let launched = await launchReader({ userData: workspace.userData, importPath: fixture })
    application = launched.application
    let { page } = launched

    const bookItem = page.getByTestId('book-item')
    const modal = page.getByTestId('book-details-modal')
    const deleteButton = page.getByTestId('book-details-delete')
    const confirmation = page.getByTestId('book-details-delete-confirmation')
    await expect(bookItem).toHaveCount(1)

    await page.getByTestId('book-info').click()
    await expect(modal).toBeVisible()
    await deleteButton.click()
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toContainText('删除')
    const consequences = confirmation.locator('p')
    await expect(consequences).toHaveCount(2)
    const removed = consequences.first()
    for (const item of ['阅读进度', '摘录', '原文', '笔记', '索引', '译文', '术语表', '单书会话', '归档回答']) {
      await expect(removed).toContainText(item)
    }
    await expect(removed).toContainText('会一并删除，且无法恢复')
    await expect(consequences.last()).toContainText('多书工作台的历史回答和引用摘录会保留，相关引用将无法跳转')
    await page.getByTestId('book-details-delete-cancel').click()
    await expect(confirmation).toHaveCount(0)
    await expect(modal).toBeVisible()
    await expect(bookItem).toHaveCount(1)

    await deleteButton.click()
    await page.getByTestId('book-details-delete-confirm').click()
    await expect(modal).toHaveCount(0)
    await expect(bookItem).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('已删除')
    await expect(page.locator('.toast')).toHaveCSS('pointer-events', 'none')
    await expectStoredTxtRemoved(workspace.userData)

    await application.close()
    application = undefined
    launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    ;({ page } = launched)
    await expect(page.getByTestId('book-item')).toHaveCount(0)
    await expect(page.getByTestId('library-list').getByText('从一本书开始', { exact: true })).toBeVisible()
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('deleting the currently open book from details closes its reader session and cleans local files', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-delete-active-')
  let application: ElectronApplication | undefined

  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: fixture })
    application = launched.application
    const { page } = launched

    await showLibrary(page); await page.getByTestId('book-item').first().click(); await enterReading(page)
    await expect(page.getByTestId('reader-host')).toContainText('复杂概念')
    await page.getByTestId('book-details-button').click()
    await expect(page.getByTestId('book-details-modal')).toBeVisible()
    await page.getByTestId('book-details-delete').click()
    await expect(page.getByTestId('book-details-delete-confirmation')).toBeVisible()
    await page.getByTestId('book-details-delete-confirm').click()

    await expect(page.getByTestId('book-details-modal')).toHaveCount(0)
    await expect(page.getByTestId('book-item')).toHaveCount(0)
    await expect(page.getByTestId('welcome-state')).toContainText('从一本书开始')
    await expect(page.locator('.reader-header h1')).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('已删除')
    await expectStoredTxtRemoved(workspace.userData)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
