import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader, restartReader } from './support/electron-app'
import { enterReading, setSearchProfile, showLibrary } from './support/workspace'

const original = '我接受甲的结论，但不同意第二个前提。'
const reading = '作者完全反对甲'
const answer = '你写的“作者完全反对甲”与原文不符。作者接受结论，质疑第二个前提 [P1]。'

async function pickText(page: Page) {
  await page.getByTestId('reader-host').locator('p').filter({ hasText: original }).first().evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  await page.getByTestId('action-ask').click()
}

test('attaches only confirmed pairs, protects replay, and preserves turn-local copies across restart and exports', async () => {
  // Hidden windows may deliver animation frames at 1 Hz, including Playwright's click stability checks.
  test.setTimeout(process.env.LLM_READER_E2E_HIDDEN === '1' ? 300_000 : 120_000)
  const workspace = await createE2eWorkspace('reader-question-notes-')
  let application: ElectronApplication | undefined
  const calls: Array<{ role: string; content: string }[]> = []
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { stream?: boolean; messages: typeof calls[number] }
      if (body.stream) calls.push(body.messages)
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ choices: [{ message: { content: body.stream ? answer + ' 回答序号' + calls.length : 'OK' }, finish_reason: 'stop' }] }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing fixture server')
  try {
    const text = ['第一章 引言', original, '论据需要补充。', '结论仍然成立。', '超长材料。'].join('\n\n')
    const fixture = join(workspace.root, '论证.txt')
    const other = join(workspace.root, '另一篇.txt')
    await writeFile(fixture, text, 'utf8')
    await writeFile(other, '另一篇的原文。', 'utf8')
    const launch = { userData: workspace.userData, fixedDeviceScale: true }
    const launched = await launchReader({ ...launch, importPath: fixture })
    application = launched.application
    let page = launched.page
    await showLibrary(page)
    await application.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, other)
    await page.getByTestId('import-book').click()
    await expect(page.getByTestId('reader-host')).toContainText('另一篇的原文')
    const { first, second, third, foreign } = await page.evaluate(async ({ url, text, original, reading }) => {
      const api = window.readerApi
      const profile = await api.createProviderProfile({ name: '模拟', baseUrl: url, model: 'fixture', apiKey: 'fixture-only' })
      await api.activateProviderProfile(profile.profiles[0].id)
      const books = await api.listBooks()
      const main = books.find((item) => item.originalName === '论证.txt')!
      const save = async (quote: string, note: string, tag: string, bookId = main.id) => {
        const start = Math.max(text.indexOf(quote), 0)
        const item = await api.saveHighlight({ bookId, quote, chapterTitle: tag, anchor: 'txt:' + start + ':' + (start + quote.length) })
        return api.updateHighlight({ bookId, highlightId: item.id, note, tags: [tag] })
      }
      await save('超长材料。', '"'.repeat(6500), '超长')
      const first = await save(original, reading, '引言')
      const second = await save('论据需要补充。', '待核对的论据', '论证')
      const third = await save('结论仍然成立。', '对照结论', '结论')
      const foreign = await save('另一篇的原文。', '其他文章的批注', '其他', books.find((item) => item.id !== main.id)!.id)
      return { first, second, third, foreign }
    }, { url: 'http://127.0.0.1:' + address.port + '/v1', text, original, reading })
    const bookId = first.bookId
    const update = (id: string, note: string) => page.evaluate(async ({ id, note, bookId }) =>
      window.readerApi.updateHighlight({ bookId, highlightId: id, note, tags: ['论证'] }), { id, note, bookId })
    const openBook = async (id: string) => {
      await showLibrary(page)
      await page.getByTestId('book-item').and(page.locator('[data-book-id="' + id + '"]')).click()
      await enterReading(page)
    }
    await page.reload()
    await openBook(bookId)
    await setSearchProfile(application, page, ['light', 1180, 800, 100])
    await pickText(page)
    const panel = page.getByTestId('ai-panel')
    const input = panel.getByTestId('followup-input')
    const open = panel.getByTestId('question-notes-open')
    const review = page.getByTestId('question-notes-dialog')
    const item = (value: string) => review.locator('label.question-notes-option').filter({ hasText: value }).getByRole('checkbox')
    const apply = review.getByTestId('question-notes-apply')
    const regen = panel.getByTestId('answer-regenerate')
    const result = (index: number) => expect(panel.getByTestId('answer-current')).toContainText('回答序号' + index)
    await input.fill('我的判断符合原文吗？')
    await open.click()
    await expect(review).not.toContainText(foreign.note)
    await item(reading).check()
    await review.getByTestId('question-notes-tag').selectOption({ label: '结论' })
    await item(third.note).check()
    await review.getByRole('checkbox', { name: '只看已选' }).check()
    await expect(review.locator('.question-notes-option')).toHaveCount(2)
    await expect(review).toContainText(original)
    await page.screenshot({ path: test.info().outputPath('picker-light.png'), animations: 'disabled' })
    await item(third.note).click()
    await expect(item(third.note)).toHaveCount(0)
    await apply.click()
    await expect(open).toHaveText('1')
    await openBook(foreign.bookId)
    await expect(open).toHaveText('')
    await openBook(bookId)
    await expect(open).toHaveText('1')
    await open.click()
    await review.getByRole('searchbox').fill('超长')
    await item('超长材料').check()
    await expect(review.getByRole('alert')).toContainText('减少选择')
    await apply.click()
    await input.press('Enter')
    await expect(review.getByRole('alert')).toContainText('减少选择')
    await expect(input).toHaveValue('我的判断符合原文吗？')
    await item('超长材料').uncheck()
    await item(second.note).check()
    await item(third.note).check()
    await apply.click()
    await update(second.id, '新的论据笔记')
    await input.press('Enter')
    await expect(review).toContainText('已选批注有变化')
    await expect(review).not.toContainText(third.note)
    await review.getByText('重新选择').click()
    await expect(review.getByTestId('question-notes-count')).toHaveText('已选 3 条')
    await apply.click()
    await expect(input).toHaveValue('我的判断符合原文吗？')
    await expect(page.evaluate(async ({ bookId, id }) => window.readerApi.startLlm({
      requestId: crypto.randomUUID(), conversationId: crypto.randomUUID(), scope: 'book', bookId, action: 'ask',
      history: [], question: '拒绝混入', personalNotes: [{ id, bookId, quote: '另一篇的原文。', note: '其他文章的批注' }]
    }), { bookId, id: foreign.id })).rejects.toThrow()
    expect(calls).toHaveLength(0)
    await input.press('Enter')
    await result(1)
    await expect(open).toHaveText('')
    expect(calls[0].at(-1)?.content).toContain('"note":"新的论据笔记"')
    await regen.click()
    await result(2)
    expect(calls[1]).toEqual(calls[0])
    await update(second.id, '再改一次')
    await regen.click()
    await expect(review).toContainText('再改一次')
    await expect(review).not.toContainText(third.note)
    await review.getByText('取消').click()
    await result(2)
    expect(calls).toHaveLength(2)
    await regen.click()
    await review.getByText('沿用历史副本').click()
    await result(3)
    expect(calls[2]).toEqual(calls[0])
    await update(second.id, '')
    await regen.click()
    await expect(review).toContainText('已清空或删除')
    await review.getByText('重新选择').click()
    await expect(review.getByTestId('question-notes-count')).toHaveText('已选 2 条')
    await apply.click()
    await result(4)
    expect(calls[3].at(-1)?.content).not.toContain('新的论据笔记')
    await panel.getByTestId('answer-save').click()
    await expect(panel.getByTestId('answer-save')).toBeDisabled()
    await update(first.id, '只质疑第二个前提')
    await page.evaluate((id) => window.readerApi.deleteHighlight(id), third.id)
    await regen.click()
    await expect(review).toContainText('已清空或删除')
    await expect(review).toContainText('只质疑第二个前提')
    await review.getByText('取消').click()
    await input.fill('那他接受了哪一点？')
    await input.press('Enter')
    await result(5)
    expect(calls[4].at(-2)?.content).toContain(reading)
    expect(JSON.stringify(calls[4])).not.toContain('personalNotes')
    expect(JSON.stringify(calls[4])).not.toContain('只质疑第二个前提')
    const save = async (id: string, include: boolean) => {
      const path = join(workspace.root, id + String(include) + '.md')
      await application!.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
      }, path)
      await page.getByTestId(id).first().click()
      const dialog = page.getByTestId('question-notes-export')
      const check = dialog.getByRole('checkbox')
      await expect(check).not.toBeChecked()
      if (include) await check.check()
      await dialog.getByRole('button', { name: '导出 Markdown' }).click()
      await expect.poll(async () => readFile(path, 'utf8').catch(() => '')).toContain(reading)
      const markdown = await readFile(path, 'utf8')
      expect(markdown.split(third.note)).toHaveLength(include ? 2 : 1)
      expect(markdown).not.toContain('只质疑第二个前提')
    }
    await save('conversation-export', true)
    await save('conversation-export', false)
    await page.getByTestId('nav-archives').click()
    await save('insight-export', true)
    await save('insights-export-scope', false)
    await page.getByTestId('insight-item').locator('.insight-content').click()
    const full = page.getByTestId('assistant-dialog')
    await full.getByTestId('answer-regenerate').click()
    await expect(review).toContainText('已清空或删除')
    await review.getByText('沿用历史副本').click()
    await expect(full.getByTestId('answer-current')).toContainText('回答序号6')
    expect(calls[5]).toEqual(calls[3])
    await full.getByTestId('followup-input').fill('归档追问')
    await full.getByTestId('followup-input').press('Enter')
    await expect(full.getByTestId('answer-current')).toContainText('回答序号7')
    expect(JSON.stringify(calls[6])).not.toContain('personalNotes')
    await expect.poll(() => page.evaluate(async (id) =>
      (await window.readerApi.listInsights(id))[0]?.history.length, bookId)).toBe(4)
    const restarted = await restartReader(application, launch)
    application = restarted.application
    page = restarted.page
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    const state = await page.evaluate(async (id) => ({
      live: (await window.readerApi.getBookSession(id))?.turns.map((turn) => turn.context?.personalNotes?.length ?? 0),
      archive: (await window.readerApi.listInsights(id))[0].history.filter((m) => m.role === 'assistant').map((m) => m.context?.personalNotes?.length ?? 0),
      notes: (await window.readerApi.listHighlights(id)).map((item) => item.note)
    }), bookId)
    expect(state.live).toEqual([2, 0])
    expect(state.archive).toEqual([2, 0])
    expect(state.notes).not.toContain(third.note)
    await setSearchProfile(application, page, ['dark', 940, 600, 125])
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('insight-item').locator('.insight-content').click()
    const snapshot = page.getByTestId('assistant-dialog').locator('.question-note-snapshot')
    await expect(snapshot).toHaveCount(1)
    await snapshot.locator('summary').click()
    await expect(snapshot).toContainText(third.note)
    await expect(snapshot).toContainText(reading)
    await page.screenshot({ path: test.info().outputPath('snapshot-dark.png'), animations: 'disabled' })
    await page.getByTestId('assistant-dialog').getByTestId('question-notes-open').click()
    await expect(page.getByTestId('question-notes-dialog')).toContainText('只质疑第二个前提')
    await page.screenshot({ path: test.info().outputPath('picker-dark.png'), animations: 'disabled' })
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('question-notes-dialog')).toHaveCount(0)
    // A forged saved record must not turn an ID belonging to another book into an authorized replay.
    const forged = await page.evaluate(async ({ bookId, id }) => {
      const conversationId = crypto.randomUUID(), turnId = crypto.randomUUID()
      const personalNotes = [{ id, bookId, quote: '伪造的摘录', note: '另一篇的标识' }]
      const question = '禁止重放'
      await window.readerApi.saveBookSession({ bookId, conversationId, draft: '', selection: null, scope: 'book',
        turns: [{ id: turnId, action: 'ask', actionLabel: '提问', question, answer: '合成回答', status: 'completed', model: 'fixture',
          context: { bookId, scope: 'book', selection: null, passages: [], coverage: { covered: 0, total: 0 }, background: '', personalNotes } }] })
      return { bookId, conversationId, personalNotes, question, replayPersonalNotes: { turnId } }
    }, { bookId: foreign.bookId, id: first.id })
    await expect(page.evaluate((request) => window.readerApi.startLlm({ ...request, requestId: crypto.randomUUID(),
      scope: 'book', action: 'ask', history: [] }), forged)).rejects.toThrow()
    expect(calls).toHaveLength(7)
  } finally {
    server.closeAllConnections()
    server.close()
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
