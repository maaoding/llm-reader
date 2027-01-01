import { showLibrary, enterReading, currentConversationHit, setSearchProfile } from './support/workspace'
import {
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { createSearchLinksEpubFixture } from './fixtures/search-links-epub'
import {
  cleanupE2eWorkspace,
  createE2eWorkspace,
  launchReader,
  restartReader
} from './support/electron-app'

async function currentChapter(page: Page): Promise<string> {
  return page.locator('.reader-column').getAttribute('data-current-chapter-title').then((value) => value ?? '')
}

async function activateEpubLink(page: Page, id: string): Promise<{
  activated: boolean
  internalHref: string | null
  href: string | null
}> {
  return page.getByTestId('reader-host').evaluate((host, targetId) => {
    for (const frame of host.querySelectorAll('iframe')) {
      const anchor = frame.contentDocument?.getElementById(targetId) as HTMLAnchorElement | null
      if (!anchor) continue
      const result = {
        activated: true,
        internalHref: anchor.dataset.readerInternalHref ?? null,
        href: anchor.getAttribute('href')
      }
      anchor.click()
      return result
    }
    return { activated: false, internalHref: null, href: null }
  }, id)
}

test('Ctrl+F searches EPUB, highlights navigation, preserves natural position and gates links', async () => {
  test.setTimeout(120_000)
  const workspace = await createE2eWorkspace('llm-reader-search-links-')
  const fixture = join(workspace.root, 'search-links.epub')
  const longQuery = '读😀'.repeat(50)
  await createSearchLinksEpubFixture(fixture, 0, longQuery)
  let application: ElectronApplication | undefined

  try {
    const launched = await launchReader({ userData: workspace.userData, importPath: fixture })
    application = launched.application
    let { page } = launched
    await showLibrary(page); await expect(page.getByTestId('book-item').first()).toBeVisible()
    await showLibrary(page); await page.getByTestId('book-item').first().click(); await enterReading(page)
    await expect.poll(() => currentChapter(page)).toBe('第一章')

    await page.keyboard.press('Control+f')
    const input = page.getByTestId('reader-search-input')
    await expect(input).toBeFocused()
    await input.fill('新港灯塔')
    await input.press('Enter')
    await expect(page.getByTestId('reader-search-result').locator('mark')).toHaveText('新港灯塔')
    await input.fill(longQuery)
    await input.press('Enter')
    await expect(page.getByTestId('reader-search-result').locator('mark')).toHaveText('读😀'.repeat(40))
    await input.fill('SEARCHTOKEN')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('reader-search-result')).toHaveCount(2)
    await expect(page.getByText('找到 2 处')).toBeVisible()

    // 摘录中的命中词应以 <mark> 标出,非命中文本保持普通文本节点。
    const marks = page.getByTestId('reader-search-result').locator('mark')
    await expect(marks).toHaveCount(2)
    for (const mark of await marks.all()) {
      await expect(mark).toHaveText(/searchtoken/iu)
    }
    await expect(page.getByTestId('reader-search-result').first().locator('p > span')).toHaveCount(0)

    await page.getByTestId('reader-search-result').last().click()
    await expect.poll(() => currentChapter(page)).toBe('第二章')
    await expect(page.getByTestId('reader-return-button')).toBeEnabled()
    await expect.poll(() => page.getByTestId('reader-host').evaluate((host) => (
      host.querySelectorAll('.llm-reader-temporary-highlight').length
    ))).toBeGreaterThan(0)

    const navigation = page.getByTestId('reader-search-navigation')
    await expect(navigation).toContainText('2 / 2')
    await navigation.getByRole('button', { name: '上一处' }).click()
    await expect(navigation).toContainText('1 / 2')
    await expect.poll(() => currentChapter(page)).toBe('第一章')
    await navigation.getByRole('button', { name: '下一处' }).click()
    await expect.poll(() => currentChapter(page)).toBe('第二章')
    await page.getByTestId('reader-return-button').click()
    await expect(navigation).toBeHidden()
    await expect.poll(() => currentChapter(page)).toBe('第一章')
    await expect(page.getByTestId('reader-host').locator('.epub-container')).toBeFocused()

    const sameFragment = await activateEpubLink(page, 'same-fragment')
    expect(sameFragment).toEqual({
      activated: true,
      internalHref: 'chapter-1.xhtml#footnote',
      href: null
    })
    await expect.poll(() => currentChapter(page)).toBe('第一章')

    for (const id of [
      'external-http',
      'external-relative',
      'absolute-path',
      'path-traversal',
      'script-link',
      'mail-link'
    ]) {
      const blocked = await activateEpubLink(page, id)
      expect(blocked.activated).toBe(true)
      expect(blocked.internalHref).toBeNull()
      expect(blocked.href).toBeNull()
    }
    await expect.poll(() => currentChapter(page)).toBe('第一章')
    expect(application.windows()).toHaveLength(1)

    const crossChapter = await activateEpubLink(page, 'cross-chapter')
    expect(crossChapter.internalHref).toBe('chapter-2.xhtml#destination')
    await expect.poll(() => currentChapter(page)).toBe('第二章')

    const restarted = await restartReader(application, { userData: workspace.userData })
    application = restarted.application
    page = restarted.page
    await showLibrary(page); await expect(page.getByTestId('book-item').first()).toBeVisible()
    await showLibrary(page); await page.getByTestId('book-item').first().click(); await enterReading(page)
    await expect.poll(() => currentChapter(page)).toBe('第一章')
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

const searchProfiles = [['light', 1180, 800, 100], ['dark', 940, 600, 125]] as const

test('steps through long TXT matches without reflowing compact reading or losing the answer position', async () => {
  test.setTimeout(150_000)
  const workspace = await createE2eWorkspace('reader-steps-')
  let application: ElectronApplication | undefined
  try {
    const source = join(workspace.root, '海岸来信.txt')
    const passage = '潮水退去，岩石间只剩一条细细的水路。渔船贴着岸边缓缓驶过，船尾的白沫在月光下铺开。' +
      '我沿旧堤向东走去，听见有人在雾里收网。远处的钟声越过海面，依稀还能听清最后一声。'
    const entries = Array.from({ length: 12 }, (_, index) =>
      passage.repeat(9) + '第' + (index + 1) + '夜，灯塔的光扫过港湾，我在航海日志上记下回程的方向。')
    await writeFile(source, '第一章 海边的夜航\n\n' + entries.join('') + passage.repeat(8), 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: source, fixedDeviceScale: true })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    const book = page.getByTestId('book-item')
    const bookId = (await book.getAttribute('data-book-id'))!
    await page.evaluate(async (bookId) => {
      const answer = ['### 从时间到方向', '这束光把十二个夜晚连在了一起。每当叙述者回到堤岸，读者也就有了新的时间坐标。',
        ...Array.from({ length: 12 }, (_, i) => '**第' + (i + 1) + '夜**\n\n潮声、钟声和收网的声音衬出海面的安静。灯光再次扫过时，叙述者记下归途的方向。')]
      await window.readerApi.saveBookSession({ bookId, conversationId: crypto.randomUUID(), scope: 'book',
        draft: '', selection: null, turns: [{ id: crypto.randomUUID(), action: 'ask', actionLabel: '提问',
          question: '灯塔在这段叙述中起了什么作用？', answer: answer.join('\n\n'), model: 'fixture', status: 'completed' }] })
    }, bookId)
    await book.click()
    await enterReading(page)
    const host = page.getByTestId('reader-host')
    const answer = page.locator('.right-sidebar .assistant-scroll')
    await expect(answer).toContainText('第12夜')
    const jump = page.getByTestId('jump-to-latest')
    const search = page.getByTestId('reader-search-button')
    const results = page.getByTestId('reader-search-result')
    const navigation = page.getByTestId('reader-search-navigation')
    const next = navigation.getByRole('button', { name: '下一处' })
    const previous = navigation.getByRole('button', { name: '上一处' })
    const widthOfHost = () => host.evaluate((node) => node.getBoundingClientRect().width)
    const visibleHit = () => host.evaluate((node) => {
      const range = CSS.highlights.get('llm-reader-temporary')?.values().next().value
      if (!(range instanceof Range)) return ''
      const hit = range.getClientRects()[0]
      const area = node.getBoundingClientRect()
      return hit && hit.top >= area.top && hit.bottom <= area.bottom ? range.toString() : ''
    })
    for (const [width, height] of [[1180, 800], [940, 600]]) {
      for (const theme of ['light', 'dark'] as const) {
        for (const scale of [100, 125] as const) {
          const profile = [width, height, theme, scale].join('-')
          await test.step(profile, async () => {
            await setSearchProfile(launched.application, page, [theme, width, height, scale])
            expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([width, height])
            const closedWidth = await widthOfHost()
            const compact = width < 1180
            await answer.evaluate((node) => { node.scrollTop = 0 })
            await expect(jump).toBeInViewport({ ratio: 1 })
            await page.keyboard.press('Control+f')
            const input = page.getByTestId('reader-search-input')
            await expect(input).toBeFocused()
            await input.fill('灯塔')
            await input.press('Enter')
            await expect(results).toHaveCount(12)
            expect(closedWidth - await widthOfHost()).toBeCloseTo(compact ? 0 : 280, 0)
            await results.first().click()
            await expect(navigation).toContainText('1 / 12')
            await expect(search).toHaveAttribute('aria-pressed', String(!compact))
            await expect(previous).toBeDisabled()
            const start = await host.evaluate((node) => node.scrollTop)
            await next.click()
            await expect(navigation).toContainText('2 / 12')
            await expect.poll(visibleHit).toBe('灯塔')
            expect(await host.evaluate((node) => node.scrollTop)).toBeGreaterThan(start + height)
            await next.click()
            await expect(navigation).toContainText('3 / 12')
            await expect(navigation).toBeInViewport({ ratio: 1 })
            await expect.poll(visibleHit).toBe('灯塔')
            await page.screenshot({ path: test.info().outputPath('reading-' + profile + '.png'), animations: 'disabled', scale: 'css' })
            if (theme === 'dark' && scale === 125) {
              await host.evaluate((node) => {
                const range = CSS.highlights.get('llm-reader-temporary')?.values().next().value
                if (!(range instanceof Range)) throw new Error('Expected a visible text hit')
                const selection = window.getSelection()!
                selection.removeAllRanges()
                selection.addRange(range.cloneRange())
                node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
              })
              const toolbar = page.getByTestId('selection-toolbar')
              await expect(toolbar).toBeInViewport({ ratio: 1 })
              const rows = await toolbar.locator('button').evaluateAll((buttons) =>
                buttons.map((button) => (button as HTMLButtonElement).offsetTop))
              expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1)
              await expect(navigation).toBeHidden()
              await page.screenshot({ path: test.info().outputPath('selection-' + profile + '.png'), animations: 'disabled', scale: 'css' })
              await toolbar.locator('.toolbar-close').click()
              await expect(navigation).toBeVisible()
            }
            if (compact) await search.click()
            await expect(results.nth(2)).toHaveAttribute('aria-current', 'true')
            await results.last().click()
            await expect(navigation).toContainText('12 / 12')
            await expect(next).toBeDisabled()
            await previous.click()
            await expect(navigation).toContainText('11 / 12')
            if (compact) await search.click()
            await expect(results.nth(10)).toHaveAttribute('aria-current', 'true')
            await expect(results.nth(10)).toBeInViewport()
            if (compact) {
              await expect(navigation).toBeHidden()
              await page.screenshot({ path: test.info().outputPath('drawer-' + profile + '.png'), animations: 'disabled', scale: 'css' })
              await search.click()
            }
            const top = await host.evaluate((node) => node.scrollTop)
            await navigation.getByRole('button', { name: '关闭搜索导航' }).click()
            await expect(navigation).toBeHidden()
            expect(await host.evaluate((node) => node.scrollTop)).toBe(top)
            if (compact) await search.click()
            await expect(input).toHaveValue('灯塔')
            await expect(results).toHaveCount(12)
            await expect(page.locator('.reader-search-result[aria-current]')).toHaveCount(0)
            if (theme === 'light' && scale === 100) {
              const list = page.getByTestId('reader-search-results')
              const saved = await list.evaluate((node) => node.scrollTop)
              expect(saved).toBeGreaterThan(0)
              await page.getByTestId('reader-contents-button').click()
              await search.click()
              expect(await list.evaluate((node) => node.scrollTop)).toBeCloseTo(saved, 0)
            }
            await search.click()
            expect(await answer.evaluate((node) => node.scrollTop)).toBe(0)
            await jump.click()
            await expect(jump).toBeHidden()
            await expect.poll(() => answer.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(2)
          })
        }
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await search.click()
    await expect(page.locator('.left-sidebar')).toHaveCSS('animation-name', 'none')
    await results.first().click()
    await expect(navigation).toHaveCSS('animation-name', 'none')
    await page.getByTestId('workspace-tab-conversation').click()
    const dialog = page.getByTestId('assistant-dialog')
    const conversation = dialog.locator('.assistant-scroll')
    await dialog.getByTestId('conversation-search-input').fill('新的时间坐标')
    await expect.poll(() => currentConversationHit(page, '.assistant-scroll')).toBe('新的时间坐标')
    const latest = dialog.getByTestId('jump-to-latest')
    await expect(latest).toHaveCSS('animation-name', 'none')
    await page.screenshot({ path: test.info().outputPath('conversation-search.png'), animations: 'disabled', scale: 'css' })
    await latest.click()
    await expect(latest).toBeHidden()
    await expect.poll(() => conversation.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(2)
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('keeps Ctrl+F in the current workspace or recent conversations popover', async () => {
  const workspace = await createE2eWorkspace('llm-reader-find-shortcut-')
  let application: ElectronApplication | undefined
  try {
    const fixture = join(workspace.root, '快捷搜索.txt')
    await writeFile(fixture, '快捷搜索\n\n本书正文。', 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: fixture })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    // Dispatch in the first ready DOM update, before a Playwright round trip
    // can hide a stale shortcut handler left over from the loading state.
    await page.locator('.reader-surface').evaluate((surface) => {
      const observer = new MutationObserver(() => {
        if (!surface.classList.contains('is-ready')) return
        observer.disconnect()
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'f', ctrlKey: true, bubbles: true, cancelable: true
        }))
      })
      observer.observe(surface, { attributes: true, attributeFilter: ['class'] })
    })
    await page.getByTestId('book-item').first().click()
    await expect(page.locator('.reader-document--txt')).toBeVisible()
    await expect(page.getByTestId('reader-search-input')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('reader-search-input')).toBeHidden()
    for (const profile of searchProfiles) {
      await setSearchProfile(application, page, profile)
      const checkFocus = async (view: string, testId: string) => {
        const input = page.getByTestId(testId)
        await expect(input).toBeFocused()
        await expect(input.locator('..')).toHaveCSS('outline-style', 'solid')
        await expect(input).toHaveCSS('outline-style', 'none')
        const directory = process.env.LLM_READER_VISUAL_DIR
        if (directory) {
          await mkdir(directory, { recursive: true })
          await page.screenshot({ path: join(directory, `find-${view}-${profile[0]}.png`), animations: 'disabled', scale: 'css' })
        }
      }
      await showLibrary(page)
      await page.keyboard.press('Control+f')
      const library = page.getByTestId('library-search')
      await expect(library).toBeFocused()
      await library.fill('快捷')
      await page.keyboard.press('Control+f')
      await page.keyboard.insertText('搜索')
      await expect(library).toHaveValue('搜索')
      await checkFocus('library', 'library-search')
      await page.getByTestId('library-recent-conversations').click()
      const recent = page.getByTestId('recent-conversation-query')
      await recent.fill('旧关键词')
      await page.keyboard.press('Control+f')
      await page.keyboard.insertText('新关键词')
      await expect(recent).toHaveValue('新关键词')
      await checkFocus('recent', 'recent-conversation-query')
      await recent.press('Escape')
      await expect(library).toHaveValue('搜索')
      await page.getByTestId('nav-archives').click()
      await page.keyboard.press('Control+f')
      await checkFocus('archives', 'insights-search-input')
      await page.getByTestId('book-tab').click()
      await page.getByTestId('workspace-tab-conversation').click()
      await page.keyboard.press('Control+f')
      await checkFocus('conversation', 'conversation-search-input')
      await page.getByTestId('workspace-tab-notes').click()
      await page.keyboard.press('Control+f')
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-page', 'notes')
      await enterReading(page)
      await page.getByTestId('workspace-prepare').click()
      await page.keyboard.press('Control+f')
      await expect(page.getByTestId('book-preparation-dialog').locator(':focus')).toHaveCount(1)
      await expect(page.getByTestId('reader-search')).toBeHidden()
      await page.getByTestId('preparation-close').click()
    }
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})

test('caps literal TXT search results and refreshes queries across themes and scales', async () => {
  test.setTimeout(90_000)
  const workspace = await createE2eWorkspace('llm-reader-search-patterns-')
  const fixture = join(workspace.root, 'literal-search.txt')
  const query = '[Literal].+😀'
  const longQuery = '读😀'.repeat(50)
  const texts = ['字面搜索样本', ...Array.from({ length: 250 }, (_, index) => `entry-${String(index).padStart(3, '0')}：${query}`),
    `长查询：${longQuery}。`, '最终目标：独立查询。']
  let application: ElectronApplication | undefined
  try {
    await writeFile(fixture, texts.join('\n\n'), 'utf8')
    const launched = await launchReader({ userData: workspace.userData, importPath: fixture })
    application = launched.application
    const { page } = launched
    await showLibrary(page)
    await page.getByTestId('book-item').first().click()
    await enterReading(page)
    for (const profile of searchProfiles) {
      const [theme, width, height, scale] = profile
      await setSearchProfile(application, page, profile)
      await page.keyboard.press('Control+f')
      const input = page.getByTestId('reader-search-input')
      await expect(input).toBeFocused()
      // Cancel as soon as the button mounts, even on machines that finish the scan in a few ms.
      await input.fill('最终目标')
      const panel = page.getByTestId('reader-search')
      await panel.evaluate((root) => {
        const observer = new MutationObserver(() => {
          const cancel = root.querySelector<HTMLButtonElement>('[data-testid="reader-search-cancel"]')
          if (!cancel) return
          observer.disconnect()
          cancel.focus()
          cancel.click()
        })
        observer.observe(root, { childList: true, subtree: true })
      })
      await input.press('Enter')
      await expect(panel).toContainText('已取消本次查找')
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('最终目标')
      await expect(page.getByTestId('reader-search-result')).toHaveCount(0)
      await input.fill(longQuery)
      await input.press('Enter')
      await expect(page.getByTestId('reader-search-result').locator('mark')).toHaveText('读😀'.repeat(40))
      await input.fill(query.toUpperCase())
      await input.press('Enter')
      const results = page.getByTestId('reader-search-result')
      await expect(results).toHaveCount(200)
      await expect(results.first()).toContainText('entry-000')
      await expect(results.last()).toContainText('entry-199')
      await expect(results.first().locator('mark')).toHaveText(query)
      await page.keyboard.press('Control+f')
      await page.keyboard.insertText('最终目标')
      await expect(input).toHaveValue('最终目标')
      await input.press('Enter')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toContainText('最终目标：独立查询。')
      await results.first().click()
      await expect(page.getByTestId('reader-return-button')).toBeEnabled()
      // Native fractional DPI can put the CSS viewport just below a whole-pixel breakpoint.
      const docked = await page.evaluate(() => matchMedia('(min-width: 1180px)').matches)
      await expect(page.getByTestId('reader-search-button')).toHaveAttribute('aria-pressed', String(docked))
      await expect(page.getByTestId('reader-host').locator('p').filter({ hasText: '最终目标：独立查询。' })).toBeInViewport()
      await expect.poll(() => page.evaluate(() => {
        const registry = (window.CSS as unknown as { highlights: Map<string, Iterable<Range>> }).highlights
        return Array.from(registry.get('llm-reader-temporary') ?? [], (range) => range.toString()).join('')
      })).toBe('最终目标')
      const visualDirectory = process.env.LLM_READER_VISUAL_DIR
      if (visualDirectory) {
        await mkdir(visualDirectory, { recursive: true })
        await page.screenshot({ path: join(visualDirectory, `reader-search-${theme}-${width}x${height}-${scale}.png`) })
      }
      await page.getByTestId('reader-return-button').press('Enter')
      await expect(page.getByTestId('reader-return-button')).toBeHidden()
      await expect(page.getByTestId('reader-host')).toBeFocused()
    }
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
