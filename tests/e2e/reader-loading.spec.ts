import { expect, test, type ElectronApplication } from '@playwright/test'
import type { BaseWindow, IpcMainInvokeEvent, OpenDialogOptions } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { IPC_CHANNELS, type BookPayload, type BookRecord } from '../../src/shared/contracts'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from './support/electron-app'
import { showLibrary } from './support/workspace'

type LoadingProcess = typeof globalThis & {
  __readerLoadRace?: { pending: boolean; release?: () => void }
}

test('keeps the open book selected when another book finishes updating its title', async () => {
  const workspace = await createE2eWorkspace('reader-metadata-race-')
  let application: ElectronApplication | undefined
  try {
    const firstPath = join(workspace.root, 'Original filename.txt')
    const secondPath = join(workspace.root, 'Second book.txt')
    await writeFile(firstPath, 'First book title\n\nFirst book text.', 'utf8')
    await writeFile(secondPath, 'Second book\n\nSecond book text.', 'utf8')
    const launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    const { page } = launched
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    await application.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: paths })) as unknown as typeof dialog.showOpenDialog
    }, [firstPath, secondPath])
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 2 本')
    await page.getByTestId('book-import-close').click()
    const books = await page.evaluate(() => window.readerApi.listBooks())
    const first = books.find((book) => book.title === 'Original filename')!
    const second = books.find((book) => book.title === 'Second book')!

    await application.evaluate(({ ipcMain }, channel) => {
      type UpdateMetadata = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<BookRecord>
      const original = (ipcMain as unknown as { _invokeHandlers: Map<string, UpdateMetadata> })._invokeHandlers.get(channel)!
      const state: NonNullable<LoadingProcess['__readerLoadRace']> = { pending: false }
      ;(globalThis as LoadingProcess).__readerLoadRace = state
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, async (event, ...args) => {
        const result = await original(event, ...args)
        state.pending = true
        await new Promise<void>((resolveUpdate) => { state.release = resolveUpdate })
        return result
      })
    }, IPC_CHANNELS.booksUpdateMetadata)
    await page.locator(`[data-testid="book-item"][data-book-id="${first.id}"]`).click()
    await expect.poll(() => application!.evaluate(() => (globalThis as LoadingProcess).__readerLoadRace?.pending)).toBe(true)
    await showLibrary(page)
    await page.locator(`[data-testid="book-item"][data-book-id="${second.id}"]`).click()
    await expect(page.getByTestId('reader-host')).toContainText('Second book text.')

    await application.evaluate(() => (globalThis as LoadingProcess).__readerLoadRace!.release!())
    await expect(page.locator(`[data-testid="book-tab"][data-book-id="${first.id}"]`)).toContainText('First book title')
    await expect(page.locator(`[data-testid="book-tab"][data-book-id="${second.id}"]`)).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.workspace-book-identity h1')).toHaveText('Second book')
    await expect(page.getByTestId('reader-host')).toContainText('Second book text.')
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

for (const outcome of ['success', 'failure'] as const) {
  test(`keeps the current PDF when an earlier TXT load finishes with ${outcome}`, async () => {
    const workspace = await createE2eWorkspace('reader-loading-race-')
    let application: ElectronApplication | undefined
    try {
      const txt = join(workspace.root, '迟到的书.txt')
      await writeFile(txt, '# 迟到的书\n\n这段正文不应替换已经打开的 PDF。', 'utf8')
      const launched = await launchReader({ userData: workspace.userData })
      application = launched.application
      const { page } = launched
      await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
      await application.evaluate(({ dialog }, paths) => {
        dialog.showOpenDialog = (async (_window: BaseWindow, options: OpenDialogOptions) => {
          if (!options.properties?.includes('multiSelections')) throw new Error('Expected batch import')
          return { canceled: false, filePaths: paths, bookmarks: [] }
        }) as unknown as typeof dialog.showOpenDialog
      }, [txt, resolve('tests/e2e/fixtures/text-reader.pdf')])
      await page.getByTestId('import-book').click()
      await expect(page.getByTestId('book-import-summary')).toContainText('已导入 2 本')
      await page.getByTestId('book-import-close').click()
      const payloads = await page.evaluate(async () => Promise.all((await window.readerApi.listBooks()).map(async (book) => {
        const payload = await window.readerApi.readBook(book.id)
        return { book: payload.book, bytes: Array.from(payload.bytes) }
      })))
      const first = payloads.find((payload) => payload.book.format === 'txt')!.book
      const second = payloads.find((payload) => payload.book.format === 'pdf')!.book
      // Delay only this disposable app's read boundary. The real preload,
      // format module loading and reader construction still run in the renderer.
      await application.evaluate(({ ipcMain }, input) => {
        const state: NonNullable<LoadingProcess['__readerLoadRace']> = { pending: false }
        ;(globalThis as LoadingProcess).__readerLoadRace = state
        const records = new Map(input.payloads.map((payload) => [payload.book.id, {
          book: payload.book, bytes: new Uint8Array(payload.bytes)
        }]))
        ipcMain.removeHandler(input.channel)
        ipcMain.handle(input.channel, (_event, bookId: string) => {
          const payload = records.get(bookId)
          if (!payload) throw new Error('Missing test book')
          if (bookId !== input.firstId) return payload
          state.pending = true
          return new Promise<BookPayload>((resolveRead, rejectRead) => {
            state.release = () => input.outcome === 'success'
              ? resolveRead(payload)
              : rejectRead(new Error('[READ_FAILED] Delayed test book failure.'))
          })
        })
      }, { channel: IPC_CHANNELS.booksRead, payloads, firstId: first.id, outcome })

      await page.locator(`[data-testid="book-item"][data-book-id="${first.id}"]`).click()
      await expect.poll(() => application!.evaluate(() => (globalThis as LoadingProcess).__readerLoadRace?.pending)).toBe(true)
      await showLibrary(page)
      await page.locator(`[data-testid="book-item"][data-book-id="${second.id}"]`).click()
      await expect(page.getByTestId('pdf-reader')).toBeVisible()
      await expect(page.locator('.pdf-page')).toHaveCount(3)
      await expect.poll(() => page.locator('.pdf-page-canvas').first().evaluate((canvas) => (canvas as HTMLCanvasElement).width)).toBeGreaterThan(0)

      await application.evaluate(() => {
        const release = (globalThis as LoadingProcess).__readerLoadRace?.release
        if (!release) throw new Error('Expected a pending TXT read')
        release()
      })
      await page.evaluate(async () => {
        await window.readerApi.listBooks()
        await new Promise<void>((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(() => resolveFrame())))
      })
      await expect(page.locator(`[data-testid="book-tab"][data-book-id="${second.id}"]`)).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('pdf-reader')).toBeVisible()
      await expect(page.locator('.pdf-page')).toHaveCount(3)
      await expect(page.locator('.reader-document--txt')).toHaveCount(0)
    } finally {
      await cleanupE2eWorkspace(application, workspace.root)
    }
  })
}

test('reserves scrollbar space for long TXT only, skips reduced-motion transitions and restores the visible passage', async () => {
  const workspace = await createE2eWorkspace('reader-txt-gutter-')
  let application: ElectronApplication | undefined
  try {
    const paths = ['河岸长篇.txt', '夜航短篇.txt'].map(name => join(workspace.root, name))
    await writeFile(paths[0], Array.from({ length: 480 }, (_, i) => '沿岸灯火 🌙 第 ' + i + ' 段。').join('\n\n'))
    await writeFile(paths[1], '夜色渐深，小船靠岸。')
    const launched = await launchReader({ userData: workspace.userData, fixedDeviceScale: true })
    application = launched.application
    const { page } = launched
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    await application.evaluate(({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as unknown as typeof dialog.showOpenDialog
    }, paths)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 2 本')
    await page.getByTestId('book-import-close').click()
    const books = await page.evaluate(() => window.readerApi.listBooks())
    const long = books.find(book => book.title === '河岸长篇')!
    const short = books.find(book => book.title === '夜航短篇')!
    const host = page.getByTestId('reader-host')
    const passage = host.locator('[data-reader-paragraph="360"]')
    await page.locator('[data-testid="book-item"][data-book-id="' + long.id + '"]').click()
    await expect(host).toHaveCSS('scrollbar-gutter', 'stable')
    await expect(host.locator('p')).toHaveCount(480)
    const anchor = await passage.evaluate(node => {
      const host = node.closest<HTMLElement>('.reader-host')!
      host.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
      host.scrollTop += node.getBoundingClientRect().top - host.getBoundingClientRect().top
      const start = node.getAttribute('data-reader-start')
      return 'txt:' + start + ':' + start
    })
    await expect.poll(() => page.evaluate(async id => (await window.readerApi.listBooks()).find(book => book.id === id)?.lastLocator, long.id)).toBe(anchor)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const transitions = await host.locator('article').evaluateHandle((article) => {
      const started = { count: 0 }
      article.addEventListener('transitionrun', () => { started.count++ })
      return started
    })
    await showLibrary(page)
    await expect(host).toBeHidden()
    await page.getByTestId('book-tab').click()
    await expect(host).toBeVisible()
    await expect(passage).toBeInViewport()
    expect((await transitions.jsonValue()).count).toBe(0)
    await transitions.dispose()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await showLibrary(page)
    await page.locator('[data-testid="book-item"][data-book-id="' + short.id + '"]').click()
    await expect(host).toContainText('小船靠岸')
    await expect(host).toHaveCSS('scrollbar-gutter', 'auto')
    expect(await host.evaluate(node => node instanceof HTMLElement && node.clientWidth === node.offsetWidth)).toBe(true)
    await page.locator('[data-testid="book-tab"][data-book-id="' + long.id + '"]').click()
    await expect(host).toHaveCSS('scrollbar-gutter', 'stable')
    await expect(passage).toBeInViewport()
    await expect(passage).toContainText('第 360 段')
    await expect.poll(() => passage.evaluate(node => Math.round(node.getBoundingClientRect().top -
      node.closest('.reader-host')!.getBoundingClientRect().top))).toBe(32)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('a late book load cannot pull the reader away from a workbench after returning from a citation', async () => {
  const workspace = await createE2eWorkspace('reader-citation-return-')
  let application: ElectronApplication | undefined
  try {
    const files = ['西岸记录', '东岸记录'].map(title => join(workspace.root, title + '.txt'))
    const text = '东岸的潮位在午后回落。'
    await writeFile(files[0], '西岸的观测在清晨开始。')
    await writeFile(files[1], text + '\n\n' + '傍晚再次观测水面。\n\n'.repeat(60))
    const launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    await application.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: paths })) as unknown as typeof dialog.showOpenDialog
    }, files)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 2 本')
    await page.getByTestId('book-import-close').click()
    const payload = await page.evaluate(async text => {
      const books = (await window.readerApi.listBooks()).map(({ id, title }) => ({ id, title }))
      const east = books.find(book => book.title === '东岸记录')!
      const bookIds = books.map(book => book.id)
      const record = await window.readerApi.createWorkbench({ name: '两岸对读', bookIds })
      await window.readerApi.saveWorkbench({
        id: record.id, name: record.name, bookIds, draft: '保留草稿', webSearch: 'off', persona: null,
        turns: [{ id: crypto.randomUUID(), bookIds, question: '潮位何时回落？', answer: '午后 [P1]。再核对同一段 [P1]。', model: 'fixture',
          status: 'completed', context: { scope: 'books', bookId: bookIds[0], books, selection: null, background: '',
            coverage: { covered: 1, total: 2 }, passages: [{ id: 'P1', bookId: east.id, bookTitle: east.title, text, anchor: 'txt:0:' + text.length }] } }]
      })
      const result = await window.readerApi.readBook(east.id)
      return { book: result.book, bytes: Array.from(result.bytes) }
    }, text)
    await page.getByTestId('book-item').filter({ hasText: '西岸记录' }).click()
    await expect(page.locator('.reader-surface.is-ready')).toContainText('清晨')
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('nav-workbenches').click()
    await page.locator('.workbench-card').click()
    await application.evaluate(({ ipcMain }, { channel, payload }) => {
      const state: NonNullable<LoadingProcess['__readerLoadRace']> = { pending: false }
      ;(globalThis as LoadingProcess).__readerLoadRace = state
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, (_event, id) => new Promise<BookPayload>(resolve => {
        if (id !== payload.book.id) throw new Error('Unexpected source book')
        state.pending = true
        state.release = () => resolve({ book: payload.book, bytes: new Uint8Array(payload.bytes) })
      }))
    }, { channel: IPC_CHANNELS.booksRead, payload })
    const reference = page.getByTestId('workbench-turn').getByTestId('citation-valid').nth(1)
    await reference.press('Enter')
    await page.getByTestId('source-preview-jump').press('Enter')
    await expect.poll(() => application!.evaluate(() => (globalThis as LoadingProcess).__readerLoadRace?.pending)).toBe(true)
    await page.getByTestId('nav-archives').press('Enter')
    await expect(reference).toBeVisible()
    await application.evaluate(() => (globalThis as LoadingProcess).__readerLoadRace!.release!())
    await expect(page.locator('.reader-surface.is-ready')).toContainText(text)
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-page', 'archives')
    await expect(page.getByTestId('workbench-question')).toHaveValue('保留草稿')
    await expect(reference).toBeFocused()
    await expect(page.getByTestId('source-preview')).toHaveCount(0)

    // Revisit the second occurrence without touching the mouse.
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('source-preview-text')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('source-preview-jump')).toBeFocused()
    await page.keyboard.press('Enter')
    const host = page.getByTestId('reader-host')
    await expect(host).toBeFocused()
    await page.keyboard.press('PageDown')
    await expect.poll(() => host.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
    await page.getByTestId('nav-archives').press('Enter')
    await expect(reference).toBeFocused()
    await expect(page.getByTestId('source-preview')).toHaveCount(0)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
