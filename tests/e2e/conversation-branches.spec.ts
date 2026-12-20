import { expect, test, type ElectronApplication } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cleanupE2eWorkspace, createE2eWorkspace, launchReader, restartReader } from './support/electron-app'
import { enterReading, setSearchProfile, showLibrary } from './support/workspace'

test('keeps the saved prefix and independent drafts in all three kinds of branches across restart', async () => {
  test.setTimeout(180_000)
  const workspace = await createE2eWorkspace('reader-branches-')
  let application: ElectronApplication | undefined
  const launch = { userData: workspace.userData, fixedDeviceScale: true }
  try {
    const path = join(workspace.root, '论证.txt')
    await writeFile(path, '第一章 观点\n\n原文论证。')
    const session = await launchReader({ ...launch, importPath: path })
    application = session.application
    let page = session.page
    await showLibrary(page)
    const source = await page.evaluate(async () => {
      const api = window.readerApi
      const { id: bookId } = (await api.listBooks())[0]
      const context = { scope: 'book' as const, bookId, selection: null, passages: [], background: '', coverage: { covered: 0, total: 0 } }
      const turns = Array.from({ length: 5 }, (_, i) => ({ id: crypto.randomUUID(), question: '论点 ' + (i + 1),
        answer: i === 2 ? '后加的反驳' : '论据 ' + (i + 1), status: 'completed' as const, model: 'fixture',
        action: 'ask' as const, actionLabel: '提问', context: i ? context : { ...context,
          personalNotes: [{ bookId, id: crypto.randomUUID(), quote: '原文论证。', note: '曾经的批注' }] } }))
      const conversationId = crypto.randomUUID()
      await api.saveBookSession({ bookId, conversationId, selection: null, scope: 'book', draft: '原草稿', turns })
      const insight = await api.saveInsight({ bookId, conversationId, selection: null, question: turns[0].question,
        answer: turns[0].answer, context: turns[0].context, model: 'fixture' })
      await api.updateInsightHistory({ bookId, id: insight.id, history: turns.slice(0, 3).flatMap((item) => [
        { role: 'user' as const, content: item.question }, { role: 'assistant' as const, content: item.answer, context: item.context }
      ]) })
      const record = await api.createWorkbench({ name: '跨文献', bookIds: [bookId] })
      await api.saveWorkbench({ id: record.id, name: record.name, bookIds: [bookId], draft: '原工作台草稿', webSearch: 'off', persona: null,
        turns: turns.map(({ question, answer, status, id, model }) => ({ question, answer, id, status, model, bookIds: [bookId] })) })
      return { bookId, conversationId }
    })
    await page.reload()
    await showLibrary(page)
    await setSearchProfile(application, page, ['light', 1180, 800, 100])
    await page.getByTestId('book-item').click()
    await enterReading(page)
    await page.getByTestId('workspace-tab-conversation').click()
    const fork = async (name: string, count: number) => {
      const panel = page.getByTestId('assistant-dialog')
      await expect(panel.getByTestId('branch-open')).toHaveCount(count)
      await panel.getByTestId('branch-open').nth(1).click()
      const dialog = page.getByRole('dialog', { name: '会话分支' })
      await expect(dialog).toContainText('论点 2')
      await page.screenshot({ path: test.info().outputPath(name + '-confirm.png'), animations: 'disabled' })
      await dialog.getByTestId('branch-confirm').click()
      await expect(dialog).toHaveCount(0)
      await expect(panel.getByTestId('branch-open')).toHaveCount(2)
      await expect(panel).not.toContainText('后加的反驳')
      await expect(panel).toContainText('从第 2 轮分支')
      const input = panel.getByTestId(name === 'workbench' ? 'workbench-question' : 'followup-input')
      await expect(input).toHaveValue('')
      await input.fill(name + ' 新草稿')
      await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
    }
    await fork('live', 5)
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('insight-item').locator('.insight-content').click()
    await setSearchProfile(application, page, ['dark', 940, 600, 125])
    await fork('archive', 3)
    await expect(page.getByTestId('assistant-dialog')).toContainText('还可提问 100 轮')
    await page.getByTestId('nav-archives').click()
    await page.getByTestId('nav-workbenches').click()
    await page.locator('.workbench-card').click()
    await fork('workbench', 5)
    await expect(page.getByTestId('assistant-dialog')).toContainText('还可提问 200 轮')
    const resumed = await restartReader(application, launch)
    application = resumed.application
    page = resumed.page
    await expect(page.locator('.workspace-shell')).toHaveAttribute('data-workspace-ready', 'true')
    const records = await page.evaluate(async (key) => {
      const api = window.readerApi
      const parent = await api.getRecentBookSession(key)
      const child = await api.getBookSession(key.bookId)
      const archives = await api.listInsights(key.bookId)
      const tabs = await api.listSessionTabs()
      const benches = await api.listWorkbenches()
      return {
        parent: [parent?.draft, parent?.turns.length],
        child: [child?.draft, child?.turns.length, child?.turns[0].context?.personalNotes?.[0].note],
        archives: archives.map((item) => item.history.length).sort(),
        archiveDraft: tabs.tabs.find((item) => item.insightId === archives.find((entry) => entry.branch)?.id)?.draft,
        benches: benches.map((item) => [item.turns.length, item.draft]).sort()
      }
    }, source)
    expect(records).toEqual({ parent: ['原草稿', 5], child: ['live 新草稿', 2, '曾经的批注'],
      archives: [4, 6], archiveDraft: 'archive 新草稿', benches: [[2, 'workbench 新草稿'], [5, '原工作台草稿']] })
  } finally { await cleanupE2eWorkspace(application, workspace.root) }
})
