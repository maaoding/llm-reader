import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'

export async function jumpToPassage(reference: Locator): Promise<void> {
  await reference.click()
  await reference.page().getByTestId('source-preview-jump').click()
}

export async function setSearchProfile(application: ElectronApplication, page: Page, [theme, width, height, scale]: readonly ['light' | 'dark', number, number, 100 | 125]) {
  await resizeWorkspace(application, page, width, height)
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-nav-appearance').click()
  await page.getByTestId(`theme-${theme}`).click()
  await page.getByTestId(`scale-${scale}`).click()
  await page.getByTestId('settings-close').click()
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-theme', theme)
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-interface-scale', String(scale))
}

export function currentConversationHit(page: Page, scope = '.assistant-scroll, .workbench-turns'): Promise<string> {
  return page.evaluate((selector) => {
    const range = CSS.highlights.get('conversation-current')?.values().next().value
    if (!(range instanceof Range)) return ''
    const parent = range.startContainer.parentElement
    const list = parent?.closest('.assistant-scroll, .workbench-turns')?.getBoundingClientRect()
    const hit = range.getClientRects()[0]
    return parent?.closest(selector) && hit && list && hit.top >= list.top - 1 && hit.bottom <= list.bottom + 1 ? range.toString() : ''
  }, scope)
}

export async function resizeWorkspace(application: ElectronApplication, page: Page, width: number, height: number): Promise<void> {
  await application.evaluate(({ BrowserWindow }, size) => {
    const window = BrowserWindow.getAllWindows()[0]
    window.unmaximize()
    window.setSize(size[0], size[1])
  }, [width, height])
  // setSize resolves before Windows delivers the renderer resize and media-query events.
  await expect.poll(() => page.evaluate(([w, h]) => Math.abs(innerWidth - w) <= 2 && Math.abs(innerHeight - h) <= 2, [width, height])).toBe(true)
  // 助手区在阅读页常驻，不再随窗口宽度收起。
  if (await page.locator('.workspace-shell').getAttribute('data-page') === 'reading') {
    await expect(page.locator('.right-sidebar')).toBeVisible()
  }
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}

export async function showLibrary(page: Page): Promise<void> {
  await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
  await page.getByTestId('nav-library').click()
}

export async function enterReading(page: Page): Promise<void> {
  await page.getByTestId('workspace-tab-reading').click()
  await expect(page.locator('.workspace-shell')).toHaveAttribute('data-page', 'reading')
}

export async function showAssistant(page: Page): Promise<void> {
  if (await page.locator('.right-sidebar').isVisible()) return
  await page.getByTestId('workspace-tab-conversation').click()
  await expect(page.getByTestId('assistant-dialog')).toBeVisible()
}

export async function showReferences(page: Page): Promise<void> {
  const references = page.locator('.answer-sources').last()
  if (await references.getAttribute('open') === null) await references.locator('summary').click()
}

export async function showPreparation(page: Page): Promise<void> {
  if (!await page.getByTestId('book-preparation-dialog').isVisible()) await page.getByTestId('workspace-prepare').click()
}

export async function hidePreparation(page: Page): Promise<void> {
  if (await page.getByTestId('book-preparation-dialog').isVisible()) await page.getByTestId('preparation-close').click()
}

export async function togglePreparation(page: Page): Promise<void> {
  if (await page.getByTestId('book-preparation-dialog').isVisible()) await page.getByTestId('preparation-close').click()
  else await page.getByTestId('workspace-prepare').click()
}

export async function showContents(page: Page): Promise<void> {
  await enterReading(page)
  if (await page.getByTestId('reader-contents-button').getAttribute('aria-pressed') !== 'true') await page.getByTestId('reader-contents-button').click()
}
