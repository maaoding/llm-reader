import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { BaseWindow, OpenDialogOptions } from 'electron'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader, restartReader } from './support/electron-app'
import { enterReading, resizeWorkspace, showLibrary } from './support/workspace'

async function stubImportDialog(application: ElectronApplication, paths: string[]): Promise<void> {
  await application.evaluate(({ dialog }, selectedPaths) => {
    dialog.showOpenDialog = (async (_window: BaseWindow, options: OpenDialogOptions) => {
      if (!options.properties?.includes('multiSelections')) throw new Error('Expected multiSelections')
      return { canceled: false, filePaths: selectedPaths, bookmarks: [] }
    }) as unknown as typeof dialog.showOpenDialog
  }, paths)
}

let mockServer: Server
let endpoint = ''
let streamCount = 0
let holdBackgroundAnswer = false
const streamRequests: { sessionId: string | undefined; body: string }[] = []

async function selectNodeContents(locator: Locator): Promise<void> {
  await locator.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
}

async function configureProvider(page: Page, compatibility = 'auto'): Promise<void> {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-nav-model').click()
  await page.getByTestId('provider-profile-name').fill('会话持久化测试')
  await page.getByTestId('provider-base-url').fill(endpoint)
  await page.getByTestId('provider-model').fill('mock-session-persistence')
  await page.getByTestId('provider-api-key').fill('test-only-key')
  if (!await page.getByTestId('provider-compatibility').isVisible()) await page.getByTestId('provider-adapter').locator('summary').click()
  await page.getByTestId('provider-compatibility').selectOption(compatibility)
  await page.getByTestId('provider-save').click()
  await page.getByTestId('provider-activate').click()
  await page.getByTestId('settings-close').click()
  await expect(page.getByTestId('settings-modal')).toHaveCount(0)
}

test.beforeAll(async () => {
  mockServer = createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      response.writeHead(404).end()
      return
    }
    let rawBody = ''
    request.setEncoding('utf8')
    request.on('data', (chunk) => {
      rawBody += chunk
    })
    request.on('end', () => {
      const body = JSON.parse(rawBody) as { stream?: boolean }
      if (!body.stream) {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({
          id: 'mock-session-persistence',
          model: 'mock-session-persistence',
          choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }]
        }))
        return
      }
      response.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive'
      })
      streamRequests.push({ sessionId: request.headers['x-opencode-session'] as string | undefined, body: rawBody })
      streamCount += 1
      // 分六段慢慢输出，便于在生成过程中切书、排队与清空。
      const chunks = ['临时会话里的回答，', '重启后应当仍在。', '这是第三段，', '用于拉长生成过程。', '这是第五段。', '（流式结束）']
      const delay = holdBackgroundAnswer ? 100 : 600
      let index = 0
      const send = () => {
        const content = chunks[index]
        response.write(`data: ${JSON.stringify({
          id: 'mock-session-persistence-stream',
          model: 'mock-session-persistence',
          choices: [{ index: 0, delta: { content } }]
        })}\n\n`)
        if (index === chunks.length - 1) {
          clearInterval(timer)
          response.end('data: [DONE]\n\n')
        } else if (index === 0 || !holdBackgroundAnswer) index++
      }
      const timer = setInterval(send, delay)
      response.once('close', () => clearInterval(timer))
      send()
    })
  })
  await new Promise<void>((resolveListen, reject) => {
    mockServer.once('error', reject)
    mockServer.listen(0, '127.0.0.1', () => resolveListen())
  })
  const address = mockServer.address()
  if (!address || typeof address === 'string') throw new Error('Mock provider did not expose a TCP port')
  endpoint = `http://127.0.0.1:${address.port}/v1`
})

test.afterAll(async () => {
  await new Promise<void>((resolveClose, reject) => {
    mockServer.close((error) => (error ? reject(error) : resolveClose()))
  })
})

test.beforeEach(() => {
  streamCount = 0
})

test('restores open archive tabs with their drafts and the active tab', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-archive-tabs-')
  let application: ElectronApplication | undefined

  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: resolve('tests/fixtures/complex-reading.txt') })
    application = launched.application
    let page = launched.page
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await enterReading(page)
    await expect(page.getByTestId('reader-host')).toContainText('复杂概念')
    await configureProvider(page)

    // 两条归档，方便开两个归档标签。
    for (let index = 0; index < 2; index += 1) {
      await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
      await expect(page.getByTestId('selection-toolbar')).toBeVisible()
      await page.getByTestId('action-explain').click()
      await expect(page.getByTestId('answer-current')).toContainText('临时会话里的回答，重启后应当仍在。')
      await page.getByTestId('answer-save').click()
      await expect(page.getByTestId('answer-save')).toContainText('已归档')
    }

    await page.getByTestId('workspace-tab-conversation').click()
    await page.getByTestId('nav-archives').click()
    await expect(page.getByTestId('insight-item')).toHaveCount(2)
    await page.getByTestId('insight-item').nth(0).locator('.insight-content').click()
    await expect(page.getByTestId('assistant-dialog')).toBeVisible()
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('insight-item').nth(1).locator('.insight-content').click()
    await expect(page.getByTestId('assistant-session-tab')).toHaveCount(3)
    const dialogDraft = '.assistant-dialog [data-testid="followup-input"]'
    await page.locator(dialogDraft).fill('归档标签里的草稿')

    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application
    page = restarted.page
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    // 重启后回到对话页，标签顺序、激活项与归档草稿都还原。
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-page', 'conversation')
    await expect(page.getByTestId('assistant-session-tab')).toHaveCount(3)
    await expect(page.getByTestId('assistant-session-tab').nth(0)).toHaveAttribute('data-tab-kind', 'live')
    await expect(page.getByTestId('assistant-session-tab').nth(2)).toHaveAttribute('data-tab-kind', 'archive')
    await expect(page.locator('.assistant-session-tab.is-active .assistant-session-tab-select')).toHaveAttribute('data-tab-kind', 'archive')
    await expect(page.locator(dialogDraft)).toHaveValue('归档标签里的草稿')
    await expect(page.getByTestId('answer-current')).toContainText('临时会话里的回答，重启后应当仍在。')
    await expect(page.getByTestId('assistant-context-hint')).toContainText('上轮参考 · 原文')
    await page.getByTestId('assistant-session-tab').filter({ hasText: '当前对话' }).click()
    await page.getByTestId('conversation-clear').click()
    await page.getByTestId('conversation-clear-confirm').click()
    await expect(page.getByTestId('assistant-context-hint')).toHaveCount(0)
    await page.locator('[data-testid="assistant-session-tab"][data-tab-kind="archive"]').last().click()
    await expect(page.getByTestId('assistant-context-hint')).toContainText('上轮参考')
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('keeps the last temporary session per book across restarts and clears it on demand', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-session-persistence-')
  let application: ElectronApplication | undefined

  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: resolve('tests/fixtures/complex-reading.txt') })
    application = launched.application
    let page = launched.page
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await enterReading(page)
    await expect(page.getByTestId('reader-host')).toContainText('复杂概念')
    await configureProvider(page)
    await page.getByTestId('workspace-tab-conversation').click()
    await expect(page.getByTestId('assistant-context-hint')).toHaveCount(0)
    await enterReading(page)

    // 未发送的草稿 + 一轮已完成的问答都属于「最后的临时会话」。
    await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
    await expect(page.getByTestId('selection-toolbar')).toBeVisible()
    await page.getByTestId('action-explain').click()
    await expect(page.getByTestId('answer-current')).toContainText('（流式结束）')
    // 等请求真正结束（停止按钮消失）再写草稿，保证落库的是完成态。
    await expect(page.getByTestId('cancel-request')).toHaveCount(0)
    await page.getByTestId('workspace-tab-conversation').click()
    const hint = page.getByTestId('assistant-context-hint')
    await expect(hint).toContainText('上轮参考 · 原文')
    await expect(hint).not.toContainText('历史消息')
    const contextSummary = hint.locator('..')
    await contextSummary.focus()
    await expect(contextSummary.getByRole('tooltip')).toBeVisible()
    await expect(contextSummary.getByRole('tooltip')).toContainText('上轮上下文 · 选中内容 · 原文')
    await expect(contextSummary.getByRole('tooltip')).toContainText('历史消息 0 条')
    await page.getByTestId('followup-input').focus()
    await expect(page.locator('.right-sidebar .assistant-context-hint')).toHaveCount(0)
    for (const [width, height] of [[940, 600], [1180, 760], [1440, 900]]) {
      await resizeWorkspace(application, page, width, height)
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme })
        const row = await page.locator('.composer-scope-controls').evaluate((element) => {
          const scope = element.querySelector('.analysis-scope')?.getBoundingClientRect()
          const hint = element.querySelector('.assistant-context-hint')?.getBoundingClientRect()
          return scope && hint ? { sameLine: Math.abs((scope.top + scope.bottom - hint.top - hint.bottom) / 2), gap: hint.left - scope.right,
            inBounds: hint.right <= element.getBoundingClientRect().right + 1 } : null
        })
        expect(row).not.toBeNull()
        expect(row!.sameLine).toBeLessThanOrEqual(5)
        expect(row!.gap).toBeGreaterThanOrEqual(0)
        expect(row!.inBounds).toBe(true)
        expect(await contextSummary.getAttribute('aria-label')).toContain('历史消息 0 条')
        await page.screenshot({ path: test.info().outputPath(`context-hint-${width}-${theme}.png`), animations: 'disabled' })
        if (width === 1440 && theme === 'light') {
          await page.locator('.assistant-composer:visible').screenshot({ path: test.info().outputPath('input-area-with-reference.png'), scale: 'css', animations: 'disabled' })
        }
      }
    }
    await enterReading(page)
    const draft = '.right-sidebar [data-testid="followup-input"]'
    await page.locator(draft).fill('重启后应保留的草稿')

    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application
    page = restarted.page
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await enterReading(page)
    await expect(page.locator('.right-sidebar .conversation-turn')).toHaveCount(1)
    await expect(page.locator('.right-sidebar .conversation-turn')).toContainText('临时会话里的回答，重启后应当仍在。')
    // 生成耗时随会话落库，重启后仍显示。
    await expect(page.locator('.right-sidebar .answer-duration')).toContainText('耗时')
    await expect(page.locator(draft)).toHaveValue('重启后应保留的草稿')

    // 清空会话后连库里的记录一起消失，重启也不会回来。
    await page.getByTestId('workspace-tab-conversation').click()
    await expect(page.getByTestId('assistant-dialog')).toBeVisible()
    await expect(page.getByTestId('assistant-context-hint')).toContainText('上轮参考')
    const dialogDraft = '.assistant-dialog [data-testid="followup-input"]'
    await expect(page.locator(dialogDraft)).toHaveValue('重启后应保留的草稿')
    await page.getByTestId('conversation-clear').click()
    await page.getByTestId('conversation-clear-confirm').click()
    await expect(page.locator('.assistant-dialog .conversation-turn')).toHaveCount(0)
    await expect(page.getByTestId('assistant-context-hint')).toHaveCount(0)
    await expect(page.locator(dialogDraft)).toHaveValue('')

    const cleared = await restartReader(application, { userData: workspace.userData })
    application = cleared.application
    page = cleared.page
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await expect(page.locator('.right-sidebar .conversation-turn')).toHaveCount(0)
    await expect(page.locator(draft)).toHaveValue('')
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('saves another book’s draft during a continuous stream and keeps the background answer on restart', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-background-session-')
  let application: ElectronApplication | undefined

  try {
    const titles = ['后台完成的书', '切走的书']
    const paths = titles.map((title) => join(workspace.root, `${title}.txt`))
    await Promise.all(paths.map((path, index) => writeFile(path, `${titles[index]}\n\n${titles[index]}的正文段落，用于划词提问。`, 'utf8')))
    const launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    let page = launched.page
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    await stubImportDialog(application, paths)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 2 本')
    await page.getByTestId('book-import-close').click()
    await page.getByTestId('book-item').filter({ hasText: titles[0] }).click()
    await page.getByTestId('workspace-tab-reading').click()
    await expect(page.locator('.reader-document--txt')).toBeVisible()
    await configureProvider(page)

    const books = await page.evaluate(() => window.readerApi.listBooks())
    const [first, second] = titles.map(title => books.find(book => book.title === title)!.id)
    holdBackgroundAnswer = true
    await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
    await expect(page.getByTestId('selection-toolbar')).toBeVisible()
    await page.getByTestId('action-explain').click()
    await expect(page.getByTestId('answer-current')).toContainText('临时会话里的回答，', { timeout: 30_000 })

    // 生成未结束时切到另一本书，让回答在后台完成。
    await page.getByTestId('nav-library').click()
    await page.getByTestId('book-item').filter({ hasText: titles[1] }).click()
    await page.getByTestId('workspace-tab-reading').click()
    await expect(page.locator('.workspace-book-title h1')).toHaveText(titles[1])
    const draft = '后台仍在回答时保存的草稿'
    await page.locator('.right-sidebar [data-testid="followup-input"]').fill(draft)
    await expect.poll(() => page.evaluate(async id => (await window.readerApi.getBookSession(id))?.draft, second)).toBe(draft)
    expect(await page.evaluate(async id => (await window.readerApi.getBookSession(id))?.turns.length ?? 0, first)).toBe(0)
    holdBackgroundAnswer = false
    await expect.poll(() => page.evaluate(async id => (await window.readerApi.getBookSession(id))?.turns.at(-1)?.answer, first))
      .toContain('（流式结束）')

    // 重启后回到第一本：后台完成的回答必须还在。
    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application
    page = restarted.page
    await showLibrary(page)
    await page.getByTestId('book-item').filter({ hasText: titles[0] }).click()
    await page.getByTestId('workspace-tab-reading').click()
    await expect(page.locator('.right-sidebar .conversation-turn')).toHaveCount(1)
    await expect(page.locator('.right-sidebar')).toContainText('（流式结束）')
    expect(await page.evaluate(async id => (await window.readerApi.getBookSession(id))?.draft, second)).toBe(draft)
  } finally {
    holdBackgroundAnswer = false
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('stops a queued request when its session is cleared', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-cleared-queue-')
  let application: ElectronApplication | undefined

  try {
    const titles = ['排在第一的书', '排在第二的书', '被清空的书']
    const paths = titles.map((title) => join(workspace.root, `${title}.txt`))
    await Promise.all(paths.map((path, index) => writeFile(path, `${titles[index]}\n\n${titles[index]}的正文段落，用于划词提问。`, 'utf8')))
    const launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    const { page } = launched
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    await stubImportDialog(application, paths)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 3 本')
    await page.getByTestId('book-import-close').click()

    const askIn = async (index: number): Promise<void> => {
      await page.getByTestId('nav-library').click()
      await page.getByTestId('book-item').filter({ hasText: titles[index] }).click()
      await page.getByTestId('workspace-tab-reading').click()
      await expect(page.locator('.reader-document--txt')).toBeVisible()
      await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
      await expect(page.getByTestId('selection-toolbar')).toBeVisible()
      await page.getByTestId('action-explain').click()
    }

    // 先配好供应商，再依次在三本书里连续提问：前两个占用并发位，第三个排队。
    await configureProvider(page)
    await askIn(0)
    await expect(page.getByTestId('answer-current')).toContainText('临时会话里的回答，', { timeout: 30_000 })
    await askIn(1)
    await expect(page.getByTestId('answer-current')).toContainText('临时会话里的回答，', { timeout: 30_000 })
    await askIn(2)
    await expect(page.getByTestId('answer-current')).toContainText('已排队，前面还有回答在生成。')
    expect(streamCount).toBe(2)

    // 清空排队的会话：请求不该再发出，界面上也不该留下无处落地的回答。
    await page.getByTestId('workspace-tab-conversation').click()
    await expect(page.getByTestId('assistant-dialog')).toBeVisible()
    await page.getByTestId('conversation-clear').click()
    await page.getByTestId('conversation-clear-confirm').click()
    await expect(page.locator('.assistant-dialog .conversation-turn')).toHaveCount(0)
    await page.waitForTimeout(3_500)
    expect(streamCount).toBe(2)
    await expect(page.locator('.assistant-dialog .conversation-turn')).toHaveCount(0)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('keeps a draft written after switching the question scope', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-scope-draft-')
  let application: ElectronApplication | undefined

  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: resolve('tests/fixtures/complex-reading.txt') })
    application = launched.application
    let page = launched.page
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await enterReading(page)
    await expect(page.getByTestId('reader-host')).toContainText('复杂概念')

    // 先划词（进入选中内容范围），再切到整本书，然后写草稿。
    await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
    await expect(page.getByTestId('selection-toolbar')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByTestId('scope-book').click()
    await expect(page.getByTestId('scope-book')).toHaveAttribute('aria-pressed', 'true')
    const draft = '.right-sidebar [data-testid="followup-input"]'
    await page.locator(draft).fill('切到整本书之后写的草稿')

    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application
    page = restarted.page
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await enterReading(page)
    await expect(page.locator(draft)).toHaveValue('切到整本书之后写的草稿')
    await expect(page.getByTestId('scope-book')).toHaveAttribute('aria-pressed', 'true')
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('restores separate selection conversations with drafts across restart and clears only the current one', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-recent-selections-')
  let application: ElectronApplication | undefined
  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: resolve('tests/fixtures/complex-reading.txt') })
    application = launched.application
    let page = launched.page
    await showLibrary(page); await page.getByTestId('book-item').first().click(); await enterReading(page)
    await configureProvider(page, 'opencode-go')
    const bookId = await page.evaluate(async () => (await window.readerApi.listBooks())[0].id)
    const firstQuote = (await page.getByTestId('reader-host').locator('p').first().innerText()).trim()
    await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
    await page.getByTestId('action-explain').click()
    await expect(page.getByTestId('answer-current')).toContainText('（流式结束）')
    await expect(page.getByTestId('cancel-request')).toHaveCount(0)
    await page.getByTestId('followup-input').fill('第一处选区的草稿')
    await expect.poll(() => page.evaluate((id) => window.readerApi.getBookSession(id).then((value) => value?.draft), bookId)).toBe('第一处选区的草稿')
    const first = await page.evaluate((id) => window.readerApi.getBookSession(id), bookId)
    expect(streamRequests.at(-1)?.sessionId).toBe(first?.conversationId)

    await selectNodeContents(page.getByTestId('reader-host').locator('p').nth(1))
    await page.getByTestId('action-explain').click()
    await expect(page.getByTestId('answer-current')).toContainText('（流式结束）')
    await expect(page.getByTestId('cancel-request')).toHaveCount(0)
    await expect(page.locator('.right-sidebar .conversation-turn')).toHaveCount(1)
    expect(streamRequests.at(-1)?.sessionId).not.toBe(first?.conversationId)
    await page.getByTestId('followup-input').fill('第二处选区的草稿')
    const scrollTop = await page.locator('.right-sidebar .assistant-scroll').evaluate((element) => element.getBoundingClientRect().top)
    await page.getByTestId('recent-conversations').click()
    await expect(page.getByTestId('recent-conversations')).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('.right-sidebar .recent-conversations-popover')).toBeVisible()
    expect(await page.locator('.right-sidebar .assistant-scroll').evaluate((element) => element.getBoundingClientRect().top)).toBe(scrollTop)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('recent-conversations')).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByTestId('recent-conversations')).toBeFocused()
    await page.getByTestId('recent-conversations').click()
    await page.locator('.right-sidebar .assistant-title').click()
    await expect(page.locator('.right-sidebar .recent-conversations-popover')).toBeHidden()
    await page.getByTestId('recent-conversations').click()
    await expect(page.getByTestId('recent-conversation')).toHaveCount(1)
    await page.getByTestId('recent-conversation').filter({ hasText: firstQuote.slice(0, 20) }).click()
    await expect(page.getByTestId('followup-input')).toHaveValue('第一处选区的草稿')
    await expect.poll(() => page.evaluate((id) => window.readerApi.getBookSession(id).then((value) => value?.conversationId), bookId)).toBe(first?.conversationId)
    await page.getByTestId('followup-input').press('Enter')
    await expect(page.getByTestId('cancel-request')).toHaveCount(0)
    await expect(page.locator('.right-sidebar .conversation-turn')).toHaveCount(2)
    expect(streamRequests.at(-1)?.sessionId).toBe(first?.conversationId)
    expect(streamRequests.at(-1)?.body).toContain(firstQuote)
    await page.getByTestId('followup-input').fill('第一处选区的草稿')

    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application; page = restarted.page
    await showLibrary(page); await page.getByTestId('book-item').first().click(); await enterReading(page)
    await expect(page.getByTestId('followup-input')).toHaveValue('第一处选区的草稿')
    await page.getByTestId('recent-conversations').click()
    await expect(page.getByTestId('recent-conversation')).toHaveCount(1)
    await page.getByTestId('recent-conversation').click()
    await expect(page.getByTestId('followup-input')).toHaveValue('第二处选区的草稿')
    await page.getByTestId('workspace-tab-conversation').click()
    await page.getByTestId('conversation-clear').click(); await page.getByTestId('conversation-clear-confirm').click()
    await page.getByTestId('assistant-dialog').getByTestId('recent-conversations').click()
    await expect(page.getByTestId('assistant-dialog').locator('.recent-conversations-popover')).toBeVisible()
    await expect(page.getByTestId('recent-conversation')).toHaveCount(1)
    await expect(page.getByTestId('recent-conversation')).toContainText(firstQuote.slice(0, 20))
    await page.screenshot({ path: test.info().outputPath('recent-conversations.png') })
  } finally { await cleanupE2eWorkspace(application, workspace.root) }
})

test('searches retained conversations across same-titled books and restores the exact saved conversation', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-recent-search-')
  let application: ElectronApplication | undefined
  try {
    const title = '同名的阅读样本'
    const paths = await Promise.all(['first', 'second'].map(async (name) => {
      const directory = join(workspace.root, name)
      await mkdir(directory)
      const path = join(directory, title + '.txt')
      await writeFile(path, `${title}\n\n合成正文 ${name}，用于区分两本同名书。\n\n另一段正文。`, 'utf8')
      return path
    }))
    const launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    let page = launched.page
    await showLibrary(page)
    await stubImportDialog(application, paths)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 2 本')
    await page.getByTestId('book-import-close').click()
    const records = await page.evaluate(async () => {
      const [source, target] = await window.readerApi.listBooks()
      async function save(bookId: string, question: string, answer: string, draft = '') {
        return window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), scope: 'book',
          selection: null, draft, turns: [{ id: crypto.randomUUID(), action: 'ask', actionLabel: '提问',
            question, answer, model: 'fixture', status: 'completed' }] })
      }
      // Keep the oldest answer beyond the first batch of the main-process scan.
      for (let i = 0; i < 16; i++) {
        await save(source.id, '先前的问题 ' + i, i === 0 ? '跨批次的唯一命中' : '以前的回答')
        await save(target.id, '先前的提问 ' + i, '之前的回答')
      }
      const sourceRecord = await save(source.id, '正在读的书的提问', '正在读的书的回答')
      const targetRecord = await save(target.id, '从未打开的同名书里的旧问题', '旧回答含有中文 C++[试题]_% 作为定位词。', '恢复后的目标书草稿')
      const removed = await save(target.id, '即将删除的会话', '待清理字词')
      const newest = await save(target.id, '同名书最后一个会话', '这条会话打开得更晚')
      return { sourceRecord, targetRecord, removed, newest }
    })
    const { sourceRecord, targetRecord, removed, newest } = records
    const activeConversation = () => page.getByTestId('assistant-dialog')
    const results = () => page.getByTestId('recent-conversation-result')
    const query = () => page.getByTestId('recent-conversation-query')
    const libraryEntry = () => page.getByTestId('library-recent-conversations')

    await resizeWorkspace(application, page, 1180, 800)
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-nav-appearance').click()
    await page.getByTestId('theme-light').click()
    await page.getByTestId('scale-100').click()
    await page.getByTestId('settings-close').click()
    await libraryEntry().click()
    await expect(query()).toBeFocused()
    await query().fill('跨批次的唯一命中')
    await expect(results()).toHaveCount(1)
    await expect(results()).toContainText('先前的问题 0')
    await query().fill(title)
    await expect(results()).toHaveCount(36)
    await expect(results().filter({ hasText: targetRecord.turns[0].question })).toHaveCount(1)
    await expect(page.locator('.recent-conversations-popover')).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: test.info().outputPath('recent-search-library-light-1180.png'), animations: 'disabled' })
    await query().press('Escape')
    await expect(libraryEntry()).toBeFocused()

    await page.getByTestId('book-item').and(page.locator(`[data-book-id="${sourceRecord.bookId}"]`)).click()
    await enterReading(page)
    await expect(page.getByTestId('answer-current')).toContainText(sourceRecord.turns[0].answer)
    await expect(page.getByTestId('book-tab')).toHaveCount(1)
    await page.getByTestId('followup-input').fill('切换前保留的输入草稿')
    await page.getByTestId('recent-conversations').click()
    await query().fill('待清理字词')
    await expect(results()).toHaveCount(1)
    await page.evaluate(({ bookId, conversationId }) => window.readerApi.deleteBookSession(bookId, conversationId), removed)
    await results().click()
    await expect(page.locator('.recent-conversations-popover [role="alert"]')).toContainText('不在最近保留的记录中')
    await expect(results()).toHaveCount(0)
    await expect(page.getByTestId('followup-input')).toHaveValue('切换前保留的输入草稿')

    await query().fill('中文 c++[试题]_%')
    await expect(results()).toHaveCount(1)
    await expect(results().locator('mark')).toHaveText('中文 C++[试题]_%')
    await results().click()
    await expect(activeConversation().getByTestId('answer-current')).toContainText(targetRecord.turns[0].answer)
    await expect(activeConversation().getByTestId('followup-input')).toHaveValue(targetRecord.draft)
    expect(await page.evaluate(() => window.readerApi.listBooks().then((books) => books.map((book) => book.title)))).toEqual([title, title])
    await expect(page.getByTestId('book-tab')).toHaveCount(2)
    await expect.poll(() => page.evaluate((bookId) => window.readerApi.getBookSession(bookId).then((chat) => chat?.conversationId), targetRecord.bookId))
      .toBe(targetRecord.conversationId)
    expect(await page.evaluate(({ bookId, conversationId }) => window.readerApi.getRecentBookSession({ bookId, conversationId }).then((chat) => chat?.draft), sourceRecord))
      .toBe('切换前保留的输入草稿')
    expect(await page.evaluate(({ bookId, conversationId }) => window.readerApi.getRecentBookSession({ bookId, conversationId }).then((chat) => chat?.conversationId), newest))
      .toBe(newest.conversationId)
    expect(streamCount).toBe(0)

    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application
    page = restarted.page
    await showLibrary(page)
    await resizeWorkspace(application, page, 940, 600)
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-nav-appearance').click()
    await page.getByTestId('theme-dark').click()
    await page.getByTestId('scale-125').click()
    await page.getByTestId('settings-close').click()
    await libraryEntry().click()
    await query().fill('旧回答含有')
    await expect(results()).toHaveCount(1)
    await expect(results()).toContainText(targetRecord.turns[0].answer)
    await expect(page.locator('.recent-conversations-popover')).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: test.info().outputPath('recent-search-library-dark-940.png'), animations: 'disabled' })
    await results().click()
    await expect(activeConversation().getByTestId('answer-current')).toContainText(targetRecord.turns[0].answer)
    await expect(activeConversation().getByTestId('followup-input')).toHaveValue(targetRecord.draft)
    expect(streamCount).toBe(0)
    // Restoring the current conversation keeps the same popover component mounted.
    await activeConversation().getByTestId('recent-conversations').click()
    await query().fill('旧回答含有')
    await results().click()
    await expect(query()).toBeHidden()
    await expect(activeConversation().getByTestId('recent-conversations')).toBeEnabled()
    await activeConversation().getByTestId('recent-conversations').click()
    await query().fill('正在读的书的提问')
    await expect(results()).toHaveCount(1)
    await results().click()
    await expect(activeConversation().getByTestId('followup-input')).toHaveValue('切换前保留的输入草稿')
  } finally { await cleanupE2eWorkspace(application, workspace.root) }
})
