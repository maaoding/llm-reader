import { showLibrary, enterReading, resizeWorkspace } from './support/workspace'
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
    expect(page.getByTestId('reader-search-result').first().locator('p > span')).toHaveCount(0)

    await page.getByTestId('reader-search-result').last().click()
    await expect.poll(() => currentChapter(page)).toBe('第二章')
    await expect(page.getByTestId('reader-return-button')).toBeEnabled()
    await expect.poll(() => page.getByTestId('reader-host').evaluate((host) => (
      host.querySelectorAll('.llm-reader-temporary-highlight').length
    ))).toBeGreaterThan(0)

    await page.getByTestId('reader-return-button').click()
    await expect.poll(() => currentChapter(page)).toBe('第一章')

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

async function setSearchProfile(application: ElectronApplication, page: Page, [theme, width, height, scale]: typeof searchProfiles[number]) {
  await resizeWorkspace(application, page, width, height)
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-nav-appearance').click()
  await page.getByTestId(`theme-${theme}`).click()
  await page.getByTestId(`scale-${scale}`).click()
  await page.getByTestId('settings-close').click()
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-theme', theme)
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-interface-scale', String(scale))
}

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
    await page.getByTestId('book-item').first().click()
    await expect(page.locator('.reader-document--txt')).toBeVisible()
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
    }
  } finally {
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
