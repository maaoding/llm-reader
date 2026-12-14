import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BaseWindow, OpenDialogOptions } from 'electron'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from './support/electron-app'
import { resizeWorkspace, jumpToPassage } from './support/workspace'

let mockServer: Server
let endpoint = ''
let streamCompletionBarrier: Promise<void> | undefined

const TITLES = ['正在生成的书', '另一本书', '排队的书']

const STREAM_CHUNKS = [
  '### 解释\n\n第一段：这段**关键**内容涉及 `术语`。\n\n',
  '第二段：切换标签后仍在后台生成。\n\n' + '理解概念时，可以先梳理作者给出的定义，再回到书中的例子，检查适用条件和边界。\n\n'.repeat(14),
  '第三段：回到本书时答案应当完整。 [P1]'
]

function holdStreamCompletions(): () => void {
  let release!: () => void
  const barrier = new Promise<void>((resolve) => { release = resolve })
  streamCompletionBarrier = barrier
  return () => {
    if (streamCompletionBarrier === barrier) streamCompletionBarrier = undefined
    release()
  }
}

async function stubImportDialog(application: ElectronApplication, paths: string[]): Promise<void> {
  await application.evaluate(({ dialog }, selectedPaths) => {
    dialog.showOpenDialog = (async (_window: BaseWindow, options: OpenDialogOptions) => {
      const hasMultiSelection = options.properties?.includes('multiSelections') ?? false
      if (!hasMultiSelection) throw new Error('Expected multiSelections')
      return { canceled: false, filePaths: selectedPaths, bookmarks: [] }
    }) as unknown as typeof dialog.showOpenDialog
  }, paths)
}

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

async function configureProvider(page: Page): Promise<void> {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-nav-model').click()
  await page.getByTestId('provider-profile-name').fill('保留回答测试')
  await page.getByTestId('provider-base-url').fill(endpoint)
  await page.getByTestId('provider-model').fill('mock-stream-retention')
  await page.getByTestId('provider-api-key').fill('test-only-key')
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
          id: 'mock-stream-retention',
          model: 'mock-stream-retention',
          choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }]
        }))
        return
      }
      response.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive'
      })
      const completionBarrier = streamCompletionBarrier
      STREAM_CHUNKS.forEach((content, index) => {
        setTimeout(() => {
          const sendChunk = (): void => {
            if (response.writableEnded || response.destroyed) return
            response.write(`data: ${JSON.stringify({
              id: 'mock-stream-retention-stream',
              model: 'mock-stream-retention',
              choices: [{ index: 0, delta: { content } }]
            })}\n\n`)
            if (index === STREAM_CHUNKS.length - 1) response.end('data: [DONE]\n\n')
          }
          if (completionBarrier && index === STREAM_CHUNKS.length - 1) {
            void completionBarrier.then(sendChunk)
          } else {
            sendChunk()
          }
        }, index * 900)
      })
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

test('keeps a running answer while switching book tabs and renders the saved answer in archives', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-stream-retention-')
  let application: ElectronApplication | undefined
  let releaseStreams: (() => void) | undefined

  try {
    const paths = TITLES.map((title) => join(workspace.root, `${title}.txt`))
    await Promise.all(paths.map((path, index) => writeFile(path, `${TITLES[index]}\n\n${TITLES[index]}的正文段落，用于划词与提问。\n\n第二段正文。`, 'utf8')))
    const launched = await launchReader({ userData: workspace.userData })
    application = launched.application
    const { page } = launched
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    await stubImportDialog(application, paths)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('book-import-summary')).toContainText('已导入 3 本')
    await page.getByTestId('book-import-close').click()

    const openFromLibrary = async (index: number): Promise<void> => {
      await page.getByTestId('nav-library').click()
      await page.getByTestId('book-item').filter({ hasText: TITLES[index] }).click()
      await expect(page.locator('.workspace-book-title h1')).toHaveText(TITLES[index])
    }

    await openFromLibrary(0)
    await configureProvider(page)
    await page.getByTestId('workspace-tab-reading').click()
    await expect(page.locator('.reader-document--txt')).toBeVisible()

    // 在书 A 中发起问答
    releaseStreams = holdStreamCompletions()
    await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
    await expect(page.getByTestId('selection-toolbar')).toBeVisible()
    await page.getByTestId('action-explain').click()
    const answer = page.getByTestId('answer-current')
    await expect(answer).toContainText('第一段', { timeout: 30_000 })

    // 流式生成期间切到另一本书
    await openFromLibrary(1)
    await expect(page.locator('.workspace-book-title h1')).toHaveText(TITLES[1])
    const tabs = page.getByTestId('book-tab')
    await expect(tabs).toHaveCount(2)
    // 另一本书不应显示上一本书的停止按钮
    await expect(page.getByTestId('cancel-request')).toHaveCount(0)

    await page.getByTestId('workspace-tab-conversation').click()
    const otherConversation = page.getByTestId('assistant-session-tab').filter({ hasText: TITLES[0] })
    const closeOther = otherConversation.locator('..').getByTestId('assistant-session-tab-close')
    await expect(closeOther).toBeDisabled()
    await expect(closeOther).toHaveAccessibleName(/等待回答完成/)
    for (const [width, height, theme, scale] of [[1180, 800, 'light', 100], [940, 600, 'dark', 125]] as const) {
      await resizeWorkspace(application, page, width, height)
      await page.getByTestId('settings-button').click()
      await page.getByTestId('settings-nav-appearance').click()
      await page.getByTestId('theme-' + theme).click()
      await page.getByTestId('scale-' + scale).click()
      await page.getByTestId('settings-close').click()
      await expect(closeOther).toBeVisible()
      await expect(closeOther).toBeDisabled()
      await page.screenshot({ path: test.info().outputPath('background-answer-' + theme + '.png') })
    }

    // 回到书 A：答案在后台继续生成，并且未被取消
    await tabs.first().click()
    await expect(page.locator('.workspace-book-title h1')).toHaveText(TITLES[0])
    const restored = page.getByTestId('answer-current')
    await expect(restored).toContainText('第一段')
    await expect(page.getByTestId('cancel-request')).toHaveCount(1)
    releaseStreams()
    await expect(restored).toContainText('第三段：回到本书时答案应当完整。', { timeout: 30_000 })
    await expect(restored).not.toContainText('已停止生成')
    await expect(restored.locator('.turn-error')).toHaveCount(0)
    await expect(page.getByTestId('cancel-request')).toHaveCount(0)

    // Closing after the terminal event must save the complete answer before
    // removing the tab. Reopening in this same window must read that session.
    await tabs.nth(1).click()
    await page.getByTestId('workspace-tab-conversation').click()
    await expect(closeOther).toBeEnabled()
    await closeOther.click()
    await expect(otherConversation).toHaveCount(0)
    const saved = await page.evaluate(async (title) => {
      const book = (await window.readerApi.listBooks()).find((item) => item.title === title)!
      return window.readerApi.getBookSession(book.id)
    }, TITLES[0])
    expect(saved?.turns.at(-1)).toMatchObject({ status: 'completed', answer: STREAM_CHUNKS.join('') })
    await tabs.first().click()
    await expect(restored).toContainText('第三段：回到本书时答案应当完整。')
    await restored.getByTestId('citation-valid').hover()
    await expect(page.getByTestId('source-preview')).toBeVisible()
    await tabs.nth(1).click()
    await expect(page.locator('.workspace-book-title h1')).toHaveText(TITLES[1])
    await expect(page.getByTestId('source-preview')).toHaveCount(0)
    await tabs.first().click()
    await expect(page.locator('.workspace-book-title h1')).toHaveText(TITLES[0])
    await expect(page.getByTestId('source-preview')).toHaveCount(0)

    await resizeWorkspace(application, page, 1180, 800)
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-nav-appearance').click()
    await page.getByTestId('theme-light').click()
    await page.getByTestId('scale-100').click()
    await page.getByTestId('settings-close').click()
    await expect.poll(() => page.locator('.reader-document--txt').evaluate((element) => (element as HTMLElement).style.colorScheme)).toBe('light')
    await expect(restored.locator('.answer-text strong')).toHaveText('关键')
    await restored.locator('.answer-text').scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('answer-desktop-light-100.png') })

    // 保存内容可在归档查看，且保持 Markdown 渲染。
    await page.getByTestId('answer-save').click()
    await expect(page.getByTestId('answer-save')).toContainText('已归档')
    await page.getByTestId('nav-archives').click()
    const archived = page.getByTestId('insight-item').first()
    await expect(archived).toContainText('这段')
    await expect(archived.locator('.answer-text strong')).toHaveText('关键')
    await expect(archived.locator('.answer-code-inline')).toHaveText('术语')
    await expect(archived.locator('.answer-text')).not.toContainText('**')
    await page.getByTestId('book-tab').first().click()

    // 阅读页的助手区常驻：窄窗口也不收起，阅读正文始终为其留位、不被覆盖。
    await page.getByTestId('workspace-tab-reading').click()
    await expect(page.locator('.reader-document--txt')).toBeVisible()

    // 并发上限 2：第三个会话请求排队等待，前两个结束后自动补位。
    releaseStreams = holdStreamCompletions()
    for (const index of [0, 1, 2]) {
      await openFromLibrary(index)
      await page.getByTestId('workspace-tab-reading').click()
      await expect(page.locator('.reader-document--txt')).toBeVisible()
      await selectNodeContents(page.getByTestId('reader-host').locator('p').first())
      await expect(page.getByTestId('selection-toolbar')).toBeVisible()
      await page.getByTestId('action-explain').click()
      if (index < 2) await expect(page.getByTestId('answer-current')).toContainText('第一段', { timeout: 30_000 })
    }
    // 第三个请求先排队，等前两个结束后自动开始。
    await expect(page.getByTestId('answer-current')).toContainText('已排队，前面还有回答在生成。')
    releaseStreams()
    for (const index of [0, 1, 2]) {
      await tabs.nth(index).click()
      await expect(page.locator('.workspace-book-title h1')).toHaveText(TITLES[index])
      await expect(page.getByTestId('answer-current')).toContainText('第三段：回到本书时答案应当完整。', { timeout: 30_000 })
      await expect(page.getByTestId('cancel-request')).toHaveCount(0)
    }
    await expect(page.locator('.right-sidebar .conversation-turn')).toHaveCount(1)

    await resizeWorkspace(application, page, 940, 600)
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-nav-appearance').click()
    await page.getByTestId('theme-dark').click()
    await page.getByTestId('scale-125').click()
    await page.getByTestId('settings-close').click()
    await expect.poll(() => page.locator('.reader-document--txt').evaluate((element) => (element as HTMLElement).style.colorScheme)).toBe('dark')
    const sidebar = page.locator('.right-sidebar')
    await expect(sidebar).toBeVisible()
    await expect.poll(() => page.getByTestId('reader-host').evaluate((host) => {
      const panel = document.querySelector<HTMLElement>('.right-sidebar')
      if (!panel) return false
      return host.getBoundingClientRect().right <= panel.getBoundingClientRect().left + 1
    })).toBe(true)
    await expect(page.getByTestId('answer-current').locator('.answer-text strong')).toHaveText('关键')
    await page.getByTestId('answer-current').locator('.answer-text').scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('answer-compact-dark-125.png') })
  } finally {
    releaseStreams?.()
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('keeps the same stream and citation when the reading assistant is detached, closed and reopened', async () => {
  const workspace = await createE2eWorkspace('llm-reader-fullscreen-stream-')
  let application: ElectronApplication | undefined
  const release = holdStreamCompletions()
  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: join(process.cwd(), 'tests/fixtures/complex-reading.txt') })
    application = launched.application
    const { page } = launched
    await configureProvider(page)
    await page.getByTestId('book-item').click()
    const paragraphs = page.getByTestId('reader-host').locator('p')
    await selectNodeContents(paragraphs.first())
    await page.getByTestId('action-explain').hover()
    await expect(page.getByTestId('action-explain')).toHaveCSS('translate', '0px -1px')
    await page.getByTestId('action-explain').click()
    await expect(page.getByTestId('answer-current')).toContainText('第一段')

    const opening = application.waitForEvent('window')
    await page.getByTestId('reader-fullscreen').click()
    let popup = await opening
    await expect(popup.getByTestId('answer-current')).toContainText('第二段')
    await expect(popup.getByTestId('cancel-request')).toBeVisible()
    const answers = popup.locator('.assistant-scroll')
    await answers.evaluate((node) => { node.scrollTop = 0 })
    const jump = popup.getByTestId('jump-to-latest')
    await expect(jump).toHaveText('有新内容')
    await expect(jump).toBeInViewport({ ratio: 1 })
    await popup.screenshot({ path: test.info().outputPath('floating-assistant.png'), animations: 'disabled', scale: 'css' })
    await jump.click()
    await expect.poll(() => answers.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(2)
    await expect(jump).toBeHidden()
    const closed = popup.waitForEvent('close')
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((window) => window.getParentWindow())!.close())
    await closed
    release()

    const reopening = application.waitForEvent('window')
    await page.getByTestId('reader-assistant-window').click()
    popup = await reopening
    await expect(popup.getByTestId('answer-current')).toContainText('第三段：回到本书时答案应当完整。')
    await expect(popup.getByTestId('cancel-request')).toHaveCount(0)
    await expect(popup.locator('.conversation-turn')).toHaveCount(1)
    await jumpToPassage(popup.getByTestId('citation-valid'))
    await expect.poll(() => page.evaluate(() => {
      const registry = (window.CSS as unknown as { highlights: Map<string, Iterable<Range>> }).highlights
      return Array.from(registry.get('llm-reader-temporary') ?? [], (range) => range.toString()).join('')
    })).toContain('理解一个复杂概念')
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-reading-fullscreen', 'true')

    const closeAgain = popup.waitForEvent('close')
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((window) => window.getParentWindow())!.close())
    await closeAgain
    await selectNodeContents(paragraphs.nth(1))
    const selecting = application.waitForEvent('window')
    await page.getByTestId('action-ask').click()
    popup = await selecting
    const input = popup.getByTestId('followup-input')
    await expect(input).toBeFocused()
    await input.fill('全屏划词后继续提问')
    await page.getByTestId('reader-fullscreen').click()
    await expect(page.getByTestId('followup-input')).toHaveValue('全屏划词后继续提问')
  } finally {
    release()
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
