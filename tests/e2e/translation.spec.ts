import { expect, test, type ElectronApplication } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from './support/electron-app'
import { enterReading, setSearchProfile, showLibrary } from './support/workspace'

// Small, image-free pages. Only the local OCR fixture supplies the mock paper text.
function paper(count: number) {
  const pages = Array.from({ length: count }, (_, i) => (i + 3) + ' 0 R')
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + count + ' /Kids [' + pages.join(' ') + '] >>',
    ...pages.map(() => '<< /Type /Page /Parent 2 0 R /Resources << >> /MediaBox [0 0 180 240] >>')]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const start = pdf.length
    pdf += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'
    return String(start).padStart(10, '0') + ' 00000 n \n'
  })
  const start = pdf.length
  return pdf + 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + offsets.join('') +
    'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n'
}

test('prepares 18 OCR pages, explicitly translates only pages 4–8 and returns from the original page', async () => {
  test.setTimeout(210_000)
  const workspace = await createE2eWorkspace('reader-translation-')
  let application: ElectronApplication | undefined
  let images = 0
  const sent: { id: string; source: string; terms: { source: string; translation: string }[] }[] = []
  const server = createServer((request, response) => {
    let raw = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => { raw += chunk })
    request.on('end', () => {
      const body = JSON.parse(raw)
      const user = body.messages.at(-1).content
      let content = 'OK'
      if (Array.isArray(user)) {
        images++
        content = 'Source ' + images + (images === 8 ? '. Domination remains. Last reference.' : '. A ruler may interfere.')
        if (images === 6) content += ' Water levels were measured every fifteen minutes.'.repeat(48)
      } else if (typeof user === 'string' && user.startsWith('{')) {
        const input = JSON.parse(user)
        sent.push(input)
        const translation = input.id === 'ocr-p6-text'
          ? Array.from({ length: 48 }, (_, i) => '第' + (i + 1) + '号站每隔十五分钟测量一次水位。').join('')
          : '段落译文 ' + sent.length + (input.terms.length ? ' · 支配' : '')
        content = JSON.stringify({ id: input.id, translation })
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ model: 'actual-translation', choices: [{ message: { content }, finish_reason: 'stop' }] }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Mock service unavailable')
    const path = join(workspace.root, '综述.pdf')
    await writeFile(path, paper(18), 'ascii')
    const launched = await launchReader({ userData: workspace.userData, importPath: path, fixedDeviceScale: true })
    application = launched.application
    const page = launched.page
    await showLibrary(page)
    const id = await page.evaluate(async (baseUrl) => {
      const api = window.readerApi
      await api.saveKnowledgeSettings({ embedding: { enabled: false, baseUrl: '', model: '' },
        document: { processor: 'vision', baseUrl, model: 'ocr-test', ocr: true, language: 'en' } })
      const { profiles } = await api.createProviderProfile({ name: '本地模拟', baseUrl, model: 'translation-test', apiKey: 'test-only' })
      await api.activateProviderProfile(profiles[0].id)
      return (await api.listBooks())[0].id
    }, 'http://127.0.0.1:' + address.port + '/v1')
    await page.reload()
    await showLibrary(page)
    await setSearchProfile(application, page, ['light', 1180, 800, 100])
    await page.getByTestId('book-item').click()
    await enterReading(page)
    const panel = page.getByTestId('translation-panel')
    await page.getByTestId('translation-toggle').click()
    await expect(panel).toContainText('整份文件')
    expect(images).toBe(0)
    expect(sent).toEqual([])
    await page.evaluate((bookId) => window.readerApi.prepareBookDocument({ bookId }), id)
    await expect.poll(() => page.evaluate(async (bookId) => (await window.readerApi.getBookAnalysis(bookId)).document?.status, id),
      { timeout: 45_000 }).toBe('ready')
    expect(images).toBe(18)
    await panel.getByRole('spinbutton', { name: '从' }).fill('4')
    await panel.getByRole('spinbutton', { name: '到' }).fill('8')
    await page.screenshot({ path: test.info().outputPath('range-light.png'), animations: 'disabled' })
    await panel.getByText('查看范围').click()
    await panel.getByText('术语表').click()
    await panel.getByLabel('原词').fill('domination')
    await panel.getByLabel('指定译法').fill('支配')
    await panel.getByText('添加术语').click()
    await expect(panel).toContainText('domination → 支配')
    await panel.getByText('返回', { exact: true }).click()
    await panel.getByRole('button', { name: '预览发送内容' }).click()
    await expect(panel).toContainText('Last reference.')
    await expect(panel.getByRole('article')).toHaveCount(5)
    await expect(panel).toContainText('domination → 支配')
    expect(sent.length).toBe(0)
    await page.screenshot({ path: test.info().outputPath('preview-light.png'), animations: 'disabled' })
    await panel.getByText('确认并开始翻译').click()
    await expect(panel).toContainText('正文 5/5', { timeout: 12_000 })
    expect(sent.map((item) => item.id)).toEqual([4, 5, 6, 7, 8].map((n) => 'ocr-p' + n + '-text'))
    expect(sent.map((item) => item.terms.length)).toEqual([0, 0, 0, 0, 1])
    await expect(panel.getByRole('article').last()).toContainText('段落译文 5 · 支配')
    await expect(panel.getByRole('article').last()).toContainText('actual-translation')
    const natural = () => page.evaluate(async () => (await window.readerApi.listBooks())[0].lastLocator)
    const before = await natural()
    await setSearchProfile(application, page, ['dark', 940, 600, 125])
    // OCR can supply one very tall passage per page. A visible article
    // alone does not prove that the sentence being read has stayed in view.
    const sixth = panel.locator('[data-unit="ocr-p6-text"]')
    const sentenceY = (align = false) => sixth.locator('.is-result').evaluate((text, place) => {
      const body = text.closest('.translation-body')!
      const range = document.createRange()
      const start = text.textContent!.indexOf('第24号站')
      range.setStart(text.firstChild!, start)
      range.setEnd(text.firstChild!, start + 1)
      const top = () => range.getBoundingClientRect().top - body.getBoundingClientRect().top
      if (place) body.scrollTop += top() - 60
      return top()
    }, align)
    const originalY = await sentenceY(true)
    expect(Math.abs(originalY - 60)).toBeLessThan(2)
    await panel.getByRole('button', { name: '术语表', exact: true }).press('Enter')
    await expect(panel.getByLabel('原词')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sixth).toBeFocused()
    expect(Math.abs(await sentenceY() - originalY)).toBeLessThan(2)
    await panel.getByRole('button', { name: '译文', exact: true }).press('Enter')
    await expect(sixth.locator('.translation-text')).toHaveCount(1)
    // The translation loses its bilingual indent and may wrap differently.
    expect(Math.abs(await sentenceY() - originalY)).toBeLessThan(50)
    await panel.getByRole('button', { name: '双语', exact: true }).press('Enter')
    await expect(sixth.locator('.translation-text')).toHaveCount(2)
    expect(Math.abs(await sentenceY() - originalY)).toBeLessThan(2)

    const last = panel.getByRole('article').last()
    await last.scrollIntoViewIfNeeded()
    for (const mode of ['原文', '译文', '双语']) {
      await panel.getByRole('button', { name: mode, exact: true }).click()
      await expect(last).toBeInViewport()
    }
    await expect(last.locator('.translation-text')).toHaveText(['Source 8. Domination remains. Last reference.', '段落译文 5 · 支配'])
    await page.screenshot({ path: test.info().outputPath('bilingual-dark.png'), animations: 'disabled' })
    await last.getByText('查看 PDF 原页').click()
    await expect(panel).toBeHidden()
    await expect(page.locator('.pdf-page[data-page-number="8"]')).toBeInViewport()
    await page.getByText('返回译文', { exact: true }).click()
    await expect(last).toBeInViewport()
    await expect(last).toBeFocused()
    expect(await natural()).toBe(before)
    const action = panel.getByLabel('翻译任务')
    const displayed = action.locator('selectedcontent')
    await expect(displayed).toHaveText('补译未完成的 0 段')
    await panel.getByRole('button', { name: '关闭章节翻译' }).click()
    await page.getByTestId('translation-toggle').click()
    await expect(panel.getByRole('spinbutton', { name: '从' })).toHaveValue('4')
    await expect(panel.getByRole('spinbutton', { name: '到' })).toHaveValue('8')
    await panel.getByText('查看范围').click()
    await expect(panel).toContainText('正文 5/5')

    await panel.getByText('术语表').click()
    await panel.getByLabel('原词').fill('Source')
    await panel.getByLabel('指定译法').fill('来源')
    await panel.getByText('添加术语').click()
    await expect(panel).toContainText('Source → 来源')
    await panel.getByText('返回', { exact: true }).click()
    const choices = panel.getByRole('checkbox')
    await expect(choices).toHaveCount(5)
    await choices.nth(0).check()
    await expect(displayed).toHaveText('重译已选的 1 段')
    await choices.nth(4).check()
    await expect(action.locator('option:checked')).toHaveText('重译已选的 2 段')
    await expect(displayed).toHaveText('重译已选的 2 段')
    await panel.getByRole('button', { name: '预览发送内容' }).click()
    await expect(panel.getByRole('article')).toContainText(['Source 4.', 'Source 8.'])
    await expect(panel.getByRole('article')).toHaveCount(2)
    expect(sent).toHaveLength(5)
  } finally {
    server.closeAllConnections()
    server.close()
    await cleanupE2eWorkspace(application, workspace.root)
  }
})
