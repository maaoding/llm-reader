/* global document, performance, requestAnimationFrame, console */
import { expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from '../tests/e2e/support/electron-app.ts'
import { setSearchProfile } from '../tests/e2e/support/workspace.ts'

// Run after build:app. The default book matches reader-scroll-benchmark.mjs.
// --varied adds different line lengths, punctuation and non-BMP text.
const varied = process.argv.includes('--varied')
const paragraph = '拐过石桥，河水从树影深处缓缓地流来。远岸的白帆渐渐接近码头，船上的人提起绳索，在晚风里轻声交谈。'
const chapters = 600
const text = Array.from({ length: chapters }, (_, i) => {
  const body = Array.from({ length: 12 }, (_, j) => {
    if (!varied) return paragraph
    const tail = ['灯火刚亮。', '🌙 月光穿过云层。', 'A note from the riverbank.', paragraph][(i + j) % 4]
    return '航程 ' + (i * 12 + j + 1) + '。' + paragraph.repeat((i * 13 + j * 7) % 4) + tail
  })
  return ['第' + (i + 1) + '章 归航', ...body].join('\n\n') + '\n\n'
}).join('')

const workspace = await createE2eWorkspace('reader-opening-')
let application
try {
  const fixture = join(workspace.root, '河岸札记.txt')
  await writeFile(fixture, text)
  const launched = await launchReader({ userData: workspace.userData, importPath: fixture, fixedDeviceScale: true })
  application = launched.application
  const { page } = launched
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const book = page.getByTestId('book-item')
  await expect(book).toBeVisible()
  await setSearchProfile(application, page, ['light', 1180, 800, 100])
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]))
  const article = page.locator('.reader-surface.is-ready article.reader-document--txt')
  for (const phase of ['first', 'reopen']) {
    await expect(article).toHaveCount(0)
    // Time the actual click through one paint opportunity after the reader is ready.
    // The two frames exclude Playwright's actionability and assertion delays.
    await book.evaluate(node => {
      performance.clearMeasures('reader-ready')
      node.addEventListener('click', () => {
        const start = performance.now()
        const check = () => {
          if (document.querySelector('.reader-surface.is-ready article.reader-document--txt')) {
            requestAnimationFrame(() => performance.measure('reader-ready', { start }))
          } else requestAnimationFrame(check)
        }
        requestAnimationFrame(check)
      }, { capture: true, once: true })
    })
    const before = await metrics()
    await book.click()
    const ready = await page.waitForFunction(() => performance.getEntriesByName('reader-ready')[0]?.duration)
    const after = await metrics()
    const ms = key => Math.round((after[key] - before[key]) * 1000)
    await expect(article).toBeVisible()
    await expect(article.locator('h2')).toHaveCount(chapters)
    await expect(article.locator('p')).toHaveCount(chapters * 12)
    await expect(page.getByTestId('workspace-reading-position').locator('span')).toHaveText('第1章 归航')
    const position = await page.getByTestId('reader-host').evaluate(host => ({
      scrollTop: host.scrollTop,
      height: host.scrollHeight,
      firstY: host.querySelector('h2').getBoundingClientRect().top,
      lastY: host.querySelector('p:last-child').getBoundingClientRect().top
    }))
    expect(position.scrollTop).toBe(0)
    if (process.env.LLM_READER_VISUAL_DIR) {
      await page.screenshot({ path: join(process.env.LLM_READER_VISUAL_DIR, phase + '.png') })
    }
    console.log(JSON.stringify({
      varied, phase, openMs: Math.round(await ready.jsonValue()),
      styleMs: ms('RecalcStyleDuration'), layoutMs: ms('LayoutDuration'), scriptMs: ms('ScriptDuration'),
      ...position
    }))
    if (phase === 'first') {
      await page.getByTestId('book-tab-close').click()
      await expect(book).toBeVisible()
    }
  }
} finally {
  await cleanupE2eWorkspace(application, workspace.root)
}
