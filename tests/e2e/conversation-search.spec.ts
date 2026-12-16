import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from './support/electron-app'
import { currentConversationHit, enterReading, jumpToPassage, setSearchProfile, showLibrary } from './support/workspace'

async function checkProfiles(application: ElectronApplication, page: Page, surface: 'single' | 'workbench') {
  const toolbar = page.getByTestId('conversation-search')
  const input = page.getByTestId('conversation-search-input')
  const count = page.getByTestId('conversation-search-count')
  const previous = toolbar.getByRole('button', { name: '上一处' })
  const next = toolbar.getByRole('button', { name: '下一处' })
  for (const [width, height] of [[1180, 800], [940, 600]]) {
    for (const theme of ['light', 'dark'] as const) {
      for (const scale of [100, 125] as const) {
        const profile = [surface, width, height, theme, scale].join('-')
        await test.step(profile, async () => {
          await setSearchProfile(application, page, [theme, width, height, scale])
          expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([width, height])
          await page.keyboard.press('Control+f')
          await expect(input).toBeFocused()
          await input.fill('海风')
          await expect(count).toHaveText('1/12')
          await expect(previous).toBeDisabled()
          await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
          await expect(count).toHaveText('1/12')
          await input.press('Enter')
          await next.click()
          await expect(count).toHaveText('3/12')
          await expect.poll(() => currentConversationHit(page)).toBe('海风')
          await expect(toolbar).toBeInViewport({ ratio: 1 })
          expect((await input.boundingBox())!.width).toBeGreaterThan(60)
          expect(await toolbar.evaluate((node) => {
            const bar = node.closest('.workbench-header, .assistant-workspace-nav')!
            return bar.scrollWidth <= bar.clientWidth + 1 && node.scrollWidth <= node.clientWidth + 1
          })).toBe(true)
          await page.screenshot({ path: test.info().outputPath(profile + '.png'), animations: 'disabled', scale: 'css' })
          await input.press('Shift+Enter')
          await expect(count).toHaveText('2/12')
          const list = page.locator('.assistant-dialog :is(.assistant-scroll, .workbench-turns)')
          const top = () => list.evaluate((node) => node.scrollTop)
          const before = await top()
          await input.press('Escape')
          await expect(count).toHaveCount(0)
          expect(await top()).toBe(before)
          if (surface === 'workbench') await expect(page.getByTestId('workbench-search-open')).toBeFocused()
        })
      }
    }
  }
}

test('finds individual occurrences and returns to the same repeated reference across reflow', async () => {
  test.setTimeout(150_000)
  const workspace = await createE2eWorkspace('conversation-find-')
  let application: ElectronApplication | undefined
  try {
    const path = join(workspace.root, '海岸笔记.txt')
    await writeFile(path, '第一章 海岸笔记\n\n' + '傍晚，旧码头上的灯亮了。潮水拍打石阶，岸边的船影逐渐模糊。'.repeat(200), 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: path, fixedDeviceScale: true })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    const book = page.getByTestId('book-item')
    await page.evaluate(async (bookId) => {
      const answer = Array.from({ length: 12 }, (_, i) => [
        '### 第' + (i + 1) + '夜',
        '海**风**吹过岸边。' + '黄昏的光从码头移到船头，岸上的人停下脚步，回望逐渐隐入薄雾的帆影。'.repeat(3) + ' [P1]',
        '潮声和钟声交替出现，叙述的视角也从岸上转向了远处的航船。'
      ].join('\n\n')).join('\n\n')
      const question = '这些段落如何描写海边的傍晚？'
      const turn = { id: crypto.randomUUID(), question, answer, model: 'fixture', status: 'completed' as const }
      const context = { bookId, selection: null, background: '', coverage: { covered: 1, total: 1 },
        passages: [{ id: 'P1', bookId, anchor: 'txt:10:21', text: '傍晚，旧码头上的灯亮了。', chapterTitle: '第一章 海岸笔记' }] }
      await window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), scope: 'book', draft: '', selection: null,
        turns: [{ ...turn, action: 'ask', actionLabel: '提问', context: { ...context, scope: 'book' } }] })
      const workbench = await window.readerApi.createWorkbench({ name: '海岸笔记与航海日志', bookIds: [bookId] })
      await window.readerApi.saveWorkbench({ id: workbench.id, name: workbench.name, bookIds: [bookId], draft: '', persona: null,
        webSearch: 'off', turns: [{ ...turn, bookIds: [bookId], context: { ...context, scope: 'books', books: [{ id: bookId, title: '海岸笔记' }] } }] })
    }, (await book.getAttribute('data-book-id'))!)
    await book.click()
    await enterReading(page)
    const conversation = page.getByTestId('workspace-tab-conversation')
    await conversation.click()
    await checkProfiles(application, page, 'single')
    const input = page.getByTestId('conversation-search-input')
    const count = page.getByTestId('conversation-search-count')
    await input.fill('旧码头')
    await expect(count).toHaveText('未找到')
    await input.fill('海风')
    for (let i = 1; i < 12; i++) await input.press('Enter')
    await expect(count).toHaveText('12/12')
    await expect(page.getByTestId('conversation-search').getByRole('button', { name: '下一处' })).toBeDisabled()
    const ref = page.getByTestId('citation-valid').nth(5)
    await ref.click()
    const offset = () => ref.evaluate((node) => node.getBoundingClientRect().top - node.closest('.assistant-scroll')!.getBoundingClientRect().top)
    const before = await offset()
    await page.getByTestId('source-preview-jump').click()
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-page', 'reading')
    await setSearchProfile(application, page, ['light', 1180, 800, 100])
    await conversation.click()
    await expect(count).toHaveText('12/12')
    await expect.poll(async () => Math.abs(await offset() - before)).toBeLessThan(2)
    await expect(page.getByTestId('source-preview')).toHaveCount(0)
    await page.screenshot({ path: test.info().outputPath('returned-reference.png'), animations: 'disabled', scale: 'css' })
    const sources = page.locator('.answer-sources')
    await sources.locator('summary').click()
    await jumpToPassage(sources.getByTestId('source-preview-trigger'))
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-page', 'reading')
    await conversation.click()
    await expect(sources).toHaveAttribute('open', '')
    await expect(sources.getByTestId('source-preview-trigger')).toBeInViewport()
    await expect(page.getByTestId('source-preview')).toHaveCount(0)
    await expect(count).toHaveText('12/12')
    await input.fill('旧码头')
    await expect(count).toHaveText('未找到')
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('nav-workbenches').click()
    await page.locator('.workbench-card').click()
    await expect(page.getByTestId('workbench-search-open')).toBeVisible()
    await checkProfiles(application, page, 'workbench')

    // Start with the next citation at the lower edge, under the floating latest button.
    await setSearchProfile(application, page, ['light', 1180, 800, 100])
    const citations = page.getByTestId('workbench-turn').getByTestId('citation-valid')
    await citations.nth(5).focus()
    await page.keyboard.press('Escape')
    const target = citations.nth(6)
    await target.evaluate((button) => {
      const list = button.closest('.workbench-turns')!
      list.scrollTop += button.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom + 12
    })
    const latest = page.getByTestId('jump-to-latest')
    await expect(latest).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
    await page.keyboard.press('Escape')
    expect(await target.evaluate((button) => button.getBoundingClientRect().bottom))
      .toBeLessThan(await latest.evaluate((button) => button.getBoundingClientRect().top))
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('reveals a long selection, bounds high-frequency highlights and discards a removed turn on return', async () => {
  const workspace = await createE2eWorkspace('conversation-selection-')
  let application: ElectronApplication | undefined
  try {
    const path = join(workspace.root, '夜航.txt')
    const quote = '灯影一路跟随着我们，水面不时泛起涟漪。'.repeat(50) + '天边泛白。'
    await writeFile(path, quote, 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: path, fixedDeviceScale: true })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    const book = page.getByTestId('book-item')
    await page.evaluate(async ({ bookId, quote }) => {
      const anchor = 'txt:0:' + quote.length
      const selection = { bookId, quote, anchor, chapterTitle: '夜航', passages: [{ id: 'P1', anchor, text: quote }] }
      const context = { bookId, scope: 'selection' as const, selection, background: '', coverage: { covered: 0, total: 0 }, passages: selection.passages }
      await window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), scope: 'selection', selection, draft: '',
        turns: [{ id: crypto.randomUUID(), action: 'ask', actionLabel: '提问', question: '为什么在这里写景？',
          answer: '叙述借景物表现时间的推移。[P1]\n\n' + '航海'.repeat(20_000), model: 'fixture', status: 'completed', context, selection }] })
    }, { bookId: (await book.getAttribute('data-book-id'))!, quote })
    await book.click()
    await enterReading(page)
    const conversation = page.getByTestId('workspace-tab-conversation')
    await conversation.click()
    const input = page.getByTestId('conversation-search-input')
    const count = page.getByTestId('conversation-search-count')
    await input.fill('天边泛白')
    await expect(count).toHaveText('1/1')
    await expect.poll(() => currentConversationHit(page, '.source-card blockquote')).toBe('天边泛白')
    expect(await page.locator('.source-card blockquote').evaluate((node) => node.scrollHeight <= node.clientHeight + 1)).toBe(true)
    await input.fill('航海')
    await expect(count).toHaveText('1/20000')
    await input.press('Enter')
    await expect(count).toHaveText('2/20000')
    await expect.poll(() => currentConversationHit(page)).toBe('航海')
    expect(await page.evaluate(() => CSS.highlights.get('conversation-matches')!.size)).toBeLessThan(400)
    await jumpToPassage(page.getByTestId('citation-valid'))
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-page', 'reading')
    await page.getByTestId('answer-edit-question').click()
    await expect(page.getByTestId('answer-current')).toHaveCount(0)
    await conversation.click()
    await expect(input).toHaveValue('')
    await expect(count).toHaveCount(0)
    await expect(page.getByTestId('followup-input')).toHaveValue('为什么在这里写景？')
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('opens recent and archived search hits at the matching turn without losing a draft', async () => {
  test.setTimeout(90_000)
  const workspace = await createE2eWorkspace('conversation-results-')
  let application: ElectronApplication | undefined
  try {
    const path = join(workspace.root, '海岛来信.txt')
    await writeFile(path, '海岛来信\n\n日落时分，最后一班渡轮靠岸了。', 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: path, fixedDeviceScale: true })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    await page.evaluate(async () => {
      const { id: bookId } = (await window.readerApi.listBooks())[0]
      const detail = '风从远处的水面吹来，傍晚靠岸的渡轮拉响汽笛。行人沿着长堤走回灯光点亮的小镇。\n\n'.repeat(20)
      const turn = (question: string, answer: string) => ({ id: crypto.randomUUID(), action: 'ask' as const,
        actionLabel: '提问', question, answer, model: 'fixture', status: 'completed' as const })
      await window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), selection: null,
        scope: 'book', draft: '没有发出的读书笔记', turns: [
          turn('先前的潮声指什么？', '这里的潮声提示了离别。' + detail),
          turn('结尾有什么变化？', detail + '这一次，**潮声**带来了归家的喜悦。\n\n潮声与开头相呼应。'),
          turn('叙述者为何停下脚步？', detail)
        ] })
      const insight = await window.readerApi.saveInsight({ bookId, conversationId: crypto.randomUUID(), selection: null,
        context: { scope: 'book', bookId, selection: null, passages: [], background: '', coverage: { covered: 0, total: 0 } },
        question: '从视角切换来看，叙述者在渡轮即将离开、海岸逐渐模糊的时候再次提到的白帆在文中象征什么？',
        answer: detail + '远处的白帆，寄托着对故乡的思念。\n\n```txt\n' + 'log '.repeat(100) + 'Signal42\n```\n\n' + detail, model: 'fixture' })
      await window.readerApi.updateInsightHistory({ bookId, id: insight.id, history: [
        ...insight.history, { role: 'user', content: '还有别的线索吗？' }, { role: 'assistant', content: '白帆也暗示着旅程的开始。' + detail }
      ] })
    })
    await page.reload()
    await showLibrary(page)
    const input = page.getByTestId('conversation-search-input')
    const count = page.getByTestId('conversation-search-count')
    const recent = page.getByTestId('recent-conversation-query')
    const result = page.getByTestId('recent-conversation-result')
    const card = page.getByTestId('insight-item')
    const archiveSearch = page.getByTestId('insights-search-input')
    for (const profile of [['light', 1180, 800, 100], ['dark', 940, 600, 125]] as const) {
      await showLibrary(page)
      await setSearchProfile(application, page, profile)
      await page.getByTestId('library-recent-conversations').click()
      await recent.fill(' 潮声 ')
      await expect(result).toContainText('归家的喜悦')
      await result.click()
      await expect(input).toHaveValue('潮声')
      await expect(input).toBeFocused()
      await expect(count).toHaveText('3/4')
      await expect.poll(() => currentConversationHit(page, 'article:nth-child(2) .answer-text strong')).toBe('潮声')
      await expect(page.getByTestId('followup-input')).toHaveValue('没有发出的读书笔记')
      await page.screenshot({ path: test.info().outputPath('recent-target-' + profile[0] + '.png'), animations: 'disabled', scale: 'css' })
      await input.press('Enter')
      await expect(count).toHaveText('4/4')
      await page.getByTestId('recent-conversations').click()
      await recent.fill('潮声')
      await result.click()
      await expect(count).toHaveText('3/4')
      await expect(input).toBeFocused()
      await page.getByTestId('recent-conversations').click()
      await recent.fill('停下脚步')
      await result.click()
      await expect.poll(() => currentConversationHit(page, '.question-bubble')).toBe('停下脚步')
      await page.getByTestId('nav-archives').click()
      await archiveSearch.fill('白帆')
      await expect(card.locator('.insight-question mark')).toBeInViewport({ ratio: 1 })
      await expect(card.locator('.answer-md mark')).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: test.info().outputPath('archive-preview-' + profile[0] + '.png'), animations: 'disabled', scale: 'css' })
      await card.locator('.insight-content').click()
      await expect(input).toHaveValue('白帆')
      await expect(count).toHaveText('2/3')
      await expect.poll(() => currentConversationHit(page, 'article:first-child .answer-text')).toBe('白帆')
      await input.press('Enter')
      await expect.poll(() => currentConversationHit(page, 'article:nth-child(2) .answer-text')).toBe('白帆')
      await page.getByTestId('nav-archives').click()
      await archiveSearch.fill('signal42')
      await expect(card.locator('pre code mark')).toBeInViewport({ ratio: 1 })
      await card.locator('.insight-content').press('Enter')
      await expect.poll(() => currentConversationHit(page, 'pre code')).toBe('Signal42')
      await expect(page.locator('pre code')).toContainText('log '.repeat(100) + 'Signal42')
      await page.getByTestId('nav-archives').click()
      await archiveSearch.fill('海岛来信')
      await card.locator('.insight-content').click()
      await expect(input).toHaveValue('')
      await expect(count).toHaveCount(0)
    }
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('respects the reading sidebar, opens a distant archived quote and skips hidden citation markers', async () => {
  const workspace = await createE2eWorkspace('conversation-result-boundaries-')
  let application: ElectronApplication | undefined
  try {
    const path = join(workspace.root, '山间来信.txt')
    const quote = '村庄的灯光在身后慢慢熄灭，队伍沿着山路继续向上。'.repeat(36) + '我们在雪线附近扎营。'
    await writeFile(path, quote, 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: path, fixedDeviceScale: true })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    await page.evaluate(async (quote) => {
      const { id: bookId } = (await window.readerApi.listBooks())[0]
      const anchor = 'txt:0:' + quote.length
      const selection = { bookId, quote, anchor, chapterTitle: '入夜', passages: [{ id: 'P1', anchor, text: quote }] }
      const context = { bookId, scope: 'selection' as const, selection, background: '', coverage: { covered: 0, total: 0 }, passages: selection.passages }
      await window.readerApi.saveInsight({ bookId, selection, context, question: '这段描写有什么作用？', answer: '点出行程变化。[P1]', model: 'fixture' })
      for (const answer of ['较早的路线分析', '后来的行程说明']) {
        await window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), scope: 'book', selection: null, draft: '',
          turns: [{ id: crypto.randomUUID(), action: 'ask', actionLabel: '提问', question: '作者怎么写的？', answer, model: 'fixture', status: 'completed' }] })
      }
    }, quote)
    await page.reload()
    await showLibrary(page)
    await page.getByTestId('book-item').click()
    await enterReading(page)
    await expect(page.getByTestId('answer-current')).toContainText('后来的行程说明')
    const openRecent = async (value: string) => {
      await page.getByTestId('recent-conversations').click()
      await page.getByTestId('recent-conversation-query').fill(value)
      await page.getByTestId('recent-conversation-result').click()
    }
    await openRecent('路线分析')
    await expect(page.locator('.right-sidebar').getByTestId('answer-current')).toContainText('较早的路线分析')
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-page', 'reading')
    await page.getByTestId('workspace-tab-conversation').click()
    const input = page.getByTestId('conversation-search-input')
    await expect(input).toHaveValue('')
    await openRecent('行程说明')
    await expect(input).toHaveValue('行程说明')
    await expect.poll(() => currentConversationHit(page, '.answer-text')).toBe('行程说明')
    const archives = page.getByTestId('nav-archives')
    await archives.click()
    await page.getByTestId('insights-search-input').fill('雪线附近')
    await expect(page.locator('.insight-quote mark')).toBeInViewport({ ratio: 1 })
    await page.locator('.insight-content').click()
    await expect.poll(() => currentConversationHit(page, '.source-card')).toBe('雪线附近')
    await archives.click()
    await page.getByTestId('insights-search-input').fill('[P1]')
    await page.locator('.insight-content').click()
    await expect(page.getByTestId('citation-valid')).toBeVisible()
    await expect(input).toHaveValue('')
    await expect(page.getByTestId('conversation-search-count')).toHaveCount(0)
    expect(await page.evaluate(() => CSS.highlights.has('conversation-current'))).toBe(false)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
