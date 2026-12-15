/* global document, performance, requestAnimationFrame, console */
import { expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader } from '../tests/e2e/support/electron-app.ts'
import { setSearchProfile } from '../tests/e2e/support/workspace.ts'

// Run after build:app. Fixed-distance scrolling in the actual Electron reader,
// including the chapter progress indicator and the reading assistant.
const chapters = 600
const steps = 90
const samples = 5
const paragraph = '拐过石桥，河水从树影深处缓缓地流来。远岸的白帆渐渐接近码头，船上的人提起绳索，在晚风里轻声交谈。'
const text = Array.from({ length: chapters }, (_, i) =>
  '第' + (i + 1) + '章 归航\n\n' + (paragraph + '\n\n').repeat(12)).join('')

const workspace = await createE2eWorkspace('reader-scroll-')
let application
try {
  const fixture = join(workspace.root, '河岸札记.txt')
  await writeFile(fixture, text)
  const launched = await launchReader({ userData: workspace.userData, importPath: fixture, fixedDeviceScale: true })
  application = launched.application
  const page = launched.page
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(page.getByTestId('book-item')).toBeVisible()
  await setSearchProfile(application, page, ['light', 1180, 800, 100])
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]))
  // Start on the actual click. Allow a paint opportunity with the document ready,
  // independent of Playwright's actionability checks and assertion polling.
  const book = page.getByTestId('book-item')
  await book.evaluate(node => node.addEventListener('click', () => {
    const start = performance.now()
    const check = () => {
      if (document.querySelector('.reader-surface.is-ready article.reader-document--txt')) {
        requestAnimationFrame(() => performance.measure('reader-ready', { start }))
      } else {
        requestAnimationFrame(check)
      }
    }
    requestAnimationFrame(check)
  }, { capture: true, once: true }))
  await book.click()
  const host = page.getByTestId('reader-host')
  await expect(host.locator('article.reader-document--txt')).toBeVisible()
  const timing = await page.waitForFunction(() => performance.getEntriesByName('reader-ready')[0]?.duration)
  const openMs = await timing.jsonValue()
  await host.hover()
  await page.mouse.wheel(0, 300)
  await expect.poll(() => host.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
  const summary = { chapters, steps, samples, openMs: Math.round(openMs) }
  for (const open of [false, true]) {
    const toggle = page.getByTestId('reader-contents-button')
    if ((await toggle.getAttribute('aria-pressed') === 'true') !== open) await toggle.click()
    if (open) await expect(page.getByTestId('toc-item')).toHaveCount(chapters)
    const runs = []
    for (let trial = 0; trial <= samples; trial++) {
      // Start each pass at the same position. Let resize and progress animations settle outside the sample.
      await host.evaluate(async node => {
        node.scrollTop = 0
        for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame)
      })
      const before = await metrics()
      const result = await host.evaluate(async (node, count) => {
        const frame = () => new Promise(requestAnimationFrame)
        const times = []
        let prev = await frame()
        for (let i = 0; i < count; i++) {
          node.scrollTop = (i + 1) * 80
          const tick = await frame()
          times.push(tick - prev)
          prev = tick
        }
        await frame()
        await frame()
        const progress = document.querySelector('.workspace-reading-position')
        return { frameP95: times.sort((a, b) => a - b)[Math.ceil(count * 0.95) - 1],
          top: node.scrollTop, chapter: progress.querySelector('span').textContent, percent: progress.querySelector('strong').textContent }
      }, steps)
      const after = await metrics()
      expect(result.top).toBe(steps * 80)
      expect(result.chapter).not.toContain('第1章 ')
      if (trial === 0) continue
      if (runs.length) {
        expect(result.chapter).toBe(runs[0].chapter)
        expect(result.percent).toBe(runs[0].percent)
      }
      runs.push({
        ...result,
        scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000,
        layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000,
        layouts: after.LayoutCount - before.LayoutCount,
        taskMs: (after.TaskDuration - before.TaskDuration) * 1000
      })
    }
    const median = key => Math.round(runs.map(r => r[key]).sort((a, b) => a - b)[Math.floor(samples / 2)] * 10) / 10
    summary[open ? 'open' : 'closed'] = {
      chapter: runs[0].chapter, percent: runs[0].percent,
      scriptMs: median('scriptMs'), layoutMs: median('layoutMs'), layouts: median('layouts'),
      taskMs: median('taskMs'), frameP95: median('frameP95'),
      scriptSamplesMs: runs.map(run => Math.round(run.scriptMs * 10) / 10)
    }
  }
  // Follow the current section with the keyboard and count layouts until the bar settles.
  const current = page.locator('.toc-item[aria-current="true"]')
  await current.focus()
  await page.keyboard.press('Tab')
  await page.evaluate(async () => { for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame) })
  const before = await metrics()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('workspace-reading-position').locator('span')).not.toHaveText(summary.open.chapter)
  const jump = await page.getByTestId('workspace-reading-progress').evaluate(async bar => {
    const percent = () => Math.round(100 * bar.firstElementChild.getBoundingClientRect().width / bar.getBoundingClientRect().width)
    const first = percent()
    for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame)
    return { first, settled: percent() }
  })
  summary.jump = { ...jump, layouts: (await metrics()).LayoutCount - before.LayoutCount }
  console.log(JSON.stringify(summary))
} finally {
  await cleanupE2eWorkspace(application, workspace.root)
}
