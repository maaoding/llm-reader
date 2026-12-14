import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MAX_WORKBENCH_TURNS } from '../../src/shared/contracts'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from './support/electron-app'
import { enterReading, setSearchProfile, showLibrary } from './support/workspace'

const questions = [
  '开头为什么从潮汐写起？', '岛上的人怎样判断归航的时间？', '怎样理解“灯留给还在海上的人”这句话？',
  '两次写到渡船，分别是谁的视角？', '渔村的生活节奏有哪些变化？', '旧航海图在故事里起了什么作用？',
  '把第六章的风暴和开头的静海放在一起看，有什么不同？', '为什么守塔人迟迟没有离开？',
  '海风和钟声分别暗示什么？', '作者怎样描写最后一次出航？', '信里提到的港口是真实地点吗？', '结尾的留白有什么意味？'
]

async function withReader(run: (application: ElectronApplication, page: Page) => Promise<void>) {
  const workspace = await createE2eWorkspace('conversation-navigation-')
  let application: ElectronApplication | undefined
  try {
    const path = join(workspace.root, '海岸手记.txt')
    await writeFile(path, '海岸手记\n\n天色渐暗，海上的船影逐渐模糊，灯塔亮了。', 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: path, fixedDeviceScale: true })
    application = launched.application
    await showLibrary(launched.page)
    await run(application, launched.page)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
}

test('navigates single-book and workbench turns without moving the workspace, draft or search cursor', async () => {
  test.setTimeout(150_000)
  await withReader(async (application, page) => {
    await page.evaluate(async (questions) => {
      const { id: bookId } = (await window.readerApi.listBooks())[0]
      const turns = questions.map((question, index) => ({
        id: crypto.randomUUID(), question, model: '阅读助手', status: 'completed' as const,
        answer: '第' + (index + 1) + '段的线索来自灯塔。\n\n' +
          '黄昏的光从码头移到船头，岸上的人回望逐渐隐入薄雾的帆影。钟声传过水面，叙述的视角也从岸边转向了远处的航船。\n\n'.repeat(8)
      }))
      const draft = '还有一点想补充'
      await window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), selection: null, scope: 'book', draft,
        turns: turns.map((turn) => ({ ...turn, action: 'ask', actionLabel: '提问' })) })
      const record = await window.readerApi.createWorkbench({ name: '海岸手记与航海日志', bookIds: [bookId] })
      await window.readerApi.saveWorkbench({ id: record.id, name: record.name, bookIds: [bookId], draft,
        webSearch: 'off', persona: null, turns: turns.map((turn) => ({ ...turn, bookIds: [bookId] })) })
    }, questions)
    await page.getByTestId('book-item').click()
    await enterReading(page)
    await page.getByTestId('workspace-tab-conversation').click()
    const trigger = page.getByTestId('conversation-outline-open')
    const outline = page.getByTestId('conversation-outline')
    const items = outline.getByRole('button')
    const query = page.getByTestId('conversation-search-input')
    const count = page.getByTestId('conversation-search-count')
    const list = page.locator('.assistant-dialog :is(.assistant-scroll, .workbench-turns)')
    for (const surface of ['single', 'workbench']) {
      if (surface === 'workbench') {
        await page.getByTestId('nav-archives').click()
        await page.getByTestId('nav-workbenches').click()
        await page.locator('.workbench-card').click()
      }
      const draft = page.getByTestId(surface === 'single' ? 'followup-input' : 'workbench-question')
      await trigger.click()
      await expect(items).toHaveCount(questions.length)
      await expect(items.last()).toBeFocused()
      await expect(items.last()).toHaveAttribute('aria-current', 'location')
      await page.keyboard.press('Home')
      await expect(items.first()).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(items.nth(1)).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      await expect(outline).toHaveCount(0)
      await page.keyboard.press('Control+f')
      await query.fill('灯塔')
      await expect(count).toHaveText('1/12')
      await query.press('Enter')
      await expect(count).toHaveText('2/12')
      for (const [width, height] of [[1180, 800], [940, 600]]) {
        for (const theme of ['light', 'dark'] as const) {
          for (const scale of [100, 125] as const) {
            await setSearchProfile(application, page, [theme, width, height, scale])
            const top = await list.evaluate((node) => node.scrollTop)
            await trigger.click()
            await expect(outline).toBeInViewport({ ratio: 1 })
            await expect(outline.locator('[aria-current]')).toBeInViewport({ ratio: 1 })
            expect(await list.evaluate((node) => node.scrollTop)).toBe(top)
            expect(await trigger.evaluate((node) => {
              const bar = node.closest('.workbench-header, .assistant-workspace-nav')!
              return bar.scrollWidth <= bar.clientWidth + 1 && bar.closest('.assistant-dialog')!.scrollTop === 0
            })).toBe(true)
            expect((await query.boundingBox())!.width).toBeGreaterThan(60)
            await page.screenshot({ path: test.info().outputPath([surface, width, theme, scale].join('-') + '.png'), animations: 'disabled', scale: 'css' })
            const index = scale === 100 ? 6 : 3
            await items.nth(index).click()
            await expect(outline).toHaveCount(0)
            await expect(trigger).toBeFocused()
            const target = list.locator('article').nth(index)
            await expect(target.locator('.question-bubble')).toContainText(questions[index])
            await expect(target.locator('.answer-label')).toBeInViewport({ ratio: 1 })
            await expect(draft).toHaveValue('还有一点想补充')
            await expect(count).toHaveText('2/12')
            await trigger.click()
            await expect(items.nth(index)).toHaveAttribute('aria-current', 'location')
            await query.click()
            await expect(outline).toHaveCount(0)
          }
        }
      }
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await trigger.click()
      expect(await outline.evaluate((node) => getComputedStyle(node).animationName)).toBe('none')
      await items.first().click()
      await expect(list.locator('.answer-label').first()).toBeInViewport({ ratio: 1 })
      expect(await list.locator('.answer-card').first().evaluate((node) => node.getAnimations().length)).toBe(0)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.getByTestId('jump-to-latest').click()
      await expect(list.locator('article').last()).toBeInViewport()
    }
  })
})

test('keeps the English outline usable at the workbench limit and reveals an answer after a very long question', async () => {
  await withReader(async (application, page) => {
    await page.evaluate(async (count) => {
      const { id: bookId } = (await window.readerApi.listBooks())[0]
      const record = await window.readerApi.createWorkbench({ name: 'Coastal journals', bookIds: [bookId] })
      await window.readerApi.saveWorkbench({ id: record.id, name: record.name, bookIds: [bookId], draft: '',
        webSearch: 'off', persona: null, turns: Array.from({ length: count }, (_, index) => ({
          id: crypto.randomUUID(), model: 'Reader', bookIds: [bookId], status: 'completed' as const,
          question: index ? 'How does the coastline change in entry ' + (index + 1) + '?' : 'Compare the two passages. ' + '海岸与灯塔。'.repeat(240),
          answer: 'The lighthouse marks the entrance to the port.'
        })) })
    }, MAX_WORKBENCH_TURNS)
    await setSearchProfile(application, page, ['dark', 940, 600, 125])
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-nav-appearance').click()
    await page.getByTestId('ui-language-en').click()
    await page.getByTestId('settings-close').click()
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('nav-workbenches').click()
    await page.locator('.workbench-card').click()
    const trigger = page.getByRole('button', { name: 'Conversation outline' })
    const outline = page.getByTestId('conversation-outline')
    await trigger.click()
    const items = outline.getByRole('button')
    await expect(items).toHaveCount(MAX_WORKBENCH_TURNS)
    await expect(items.last()).toBeFocused()
    await expect(items.last()).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Control+f')
    const query = page.getByTestId('conversation-search-input')
    await expect(query).toBeFocused()
    await expect(outline).toHaveCount(0)
    await query.fill('lighthouse')
    await expect(page.getByTestId('conversation-search-count')).toHaveText('1/' + MAX_WORKBENCH_TURNS)
    await trigger.click()
    await expect(items.first()).toBeFocused()
    await expect(items.first()).toContainText('海岸与灯塔')
    const header = page.getByTestId('workbench-header')
    expect(await header.evaluate((bar) => bar.scrollWidth <= bar.clientWidth + 1)).toBe(true)
    expect((await header.locator('form input').boundingBox())!.width).toBeGreaterThan(120)
    expect((await query.boundingBox())!.width).toBeGreaterThan(60)
    await page.keyboard.press('End')
    await expect(items.last()).toBeFocused()
    await page.screenshot({ path: test.info().outputPath('workbench-limit-en.png'), animations: 'disabled' })
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('workbench-turn').last().locator('.answer-label')).toBeInViewport({ ratio: 1 })
    await trigger.click()
    await page.keyboard.press('Home')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('workbench-turn').first().locator('.answer-label')).toBeInViewport({ ratio: 1 })
  })
})

test('returns to the selected archive and recent search results across reflow and lazy preview loading', async () => {
  test.setTimeout(90_000)
  await withReader(async (application, page) => {
    await page.evaluate(async (questions) => {
      const { id: bookId } = (await window.readerApi.listBooks())[0]
      const context = { bookId, scope: 'book' as const, selection: null, passages: [], background: '', coverage: { covered: 0, total: 0 } }
      for (const [index, question] of questions.entries()) {
        const answer = '从海岸回望，第' + (index + 1) + '段有一处重要的细节。'
        await window.readerApi.saveBookSession({ bookId, scope: 'book', conversationId: crypto.randomUUID(), draft: '', selection: null,
          turns: [{ id: crypto.randomUUID(), action: 'ask', actionLabel: '提问', question, answer, model: '阅读助手', status: 'completed' }] })
        for (const prefix of ['上篇', '下篇']) {
          const archive = await window.readerApi.saveInsight({ bookId, selection: null, context, question: prefix + ' · ' + question, answer, model: '阅读助手' })
          await window.readerApi.updateInsightHistory({ id: archive.id, bookId, history: [...archive.history,
            { role: 'user', content: '和前文如何呼应？' }, { role: 'assistant', content: '两段文字的场景都在黄昏。' }] })
        }
      }
    }, questions)
    await page.reload()
    await showLibrary(page)
    const recentQuery = page.getByTestId('recent-conversation-query')
    const recentResults = page.getByTestId('recent-conversation-result')
    const search = page.getByTestId('insights-search-input')
    const book = page.getByTestId('insights-scope-book')
    const archives = page.getByTestId('nav-archives')
    const cards = page.getByTestId('insight-item')
    for (const profile of [['light', 1180, 800, 100], ['dark', 940, 600, 125]] as const) {
      await showLibrary(page)
      await setSearchProfile(application, page, profile)
      await page.getByTestId('library-recent-conversations').click()
      await recentQuery.fill('从海岸回望')
      await expect(recentResults).toHaveCount(12)
      const titles = await recentResults.locator(':scope > span:first-of-type').allInnerTexts()
      expect(titles).toHaveLength(12)
      await recentResults.nth(7).evaluate((node) => node.scrollIntoView({ block: 'center' }))
      const recentTop = () => recentResults.nth(7).evaluate((node) => node.getBoundingClientRect().top - node.parentElement!.getBoundingClientRect().top)
      const before = await recentTop()
      await recentResults.nth(7).click()
      await expect(page.getByTestId('conversation-search-count')).toHaveText('1/1')
      await page.getByTestId('recent-conversations').click()
      await expect(recentQuery).toHaveValue('从海岸回望')
      await expect(recentQuery).toBeFocused()
      const selected = page.locator('.recent-conversations-list .is-returned')
      await expect(selected).toContainText(titles[7])
      await expect(recentResults.nth(7)).toHaveClass(/is-returned/)
      await expect(recentResults.nth(8)).toContainText(titles[8])
      await expect(selected).toBeInViewport({ ratio: 1 })
      expect(Math.abs(await recentTop() - before)).toBeLessThan(3)
      await page.screenshot({ path: test.info().outputPath('recent-return-' + profile[0] + '.png'), animations: 'disabled' })
      await recentQuery.press('Escape')
      await archives.click()
      await book.click()
      await search.fill('从海岸回望')
      await expect(cards).toHaveCount(24)
      const target = cards.nth(12)
      await target.evaluate((node) => node.scrollIntoView({ block: 'center' }))
      await expect(target.locator('.answer-text mark')).toBeVisible()
      const id = await target.getAttribute('data-insight-id')
      const offset = () => target.evaluate((node) => node.getBoundingClientRect().top - node.closest('.insights-view')!.getBoundingClientRect().top)
      const top = await offset()
      await target.locator('.insight-content').click()
      await expect(page.getByTestId('conversation-search-count')).toHaveText('1/1')
      await page.getByTestId('conversation-outline-open').click()
      await page.getByTestId('conversation-outline').getByText('和前文如何呼应？').click()
      await expect(page.locator('.question-bubble').last()).toBeInViewport()
      await archives.click()
      await expect(search).toHaveValue('从海岸回望')
      await expect(book).toHaveAttribute('aria-pressed', 'true')
      await expect(target).toHaveAttribute('data-insight-id', id!)
      await expect(target.locator('.insight-content')).toBeFocused()
      await expect(target.locator('.answer-text mark')).toBeVisible()
      await expect.poll(async () => Math.abs(await offset() - top)).toBeLessThan(3)
      await page.screenshot({ path: test.info().outputPath('archive-return-' + profile[0] + '.png'), animations: 'disabled' })
      await target.locator('.insight-content').press('Enter')
      await expect(page.getByTestId('conversation-search-count')).toHaveText('1/1')
      await setSearchProfile(application, page, profile[0] === 'light' ? ['dark', 940, 600, 125] : ['light', 1180, 800, 100])
      await archives.click()
      await expect(page.locator('.insight-item.is-returned')).toHaveAttribute('data-insight-id', id!)
      await expect(target).toBeInViewport({ ratio: 1 })
      await search.fill('钟声')
      await expect(cards).toHaveCount(2)
      await expect(page.locator('.insight-item.is-returned')).toHaveCount(0)
      expect(await page.getByTestId('insights-view').evaluate((node) => node.scrollTop)).toBe(0)
    }
  })
})
