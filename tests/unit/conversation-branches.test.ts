import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { ArchivedChatMessage, ContextSnapshot, WorkbenchRecord, WorkbenchTurn } from '../../src/shared/contracts'
import { archiveAtLimit, branchVictim, newTurnCount } from '../../src/shared/conversation-branch'
import { AppDatabase } from '../../src/main/database'
import { LibraryService } from '../../src/main/library-service'
import { LlmService } from '../../src/main/llm-service'
import { createBackupPackage, inspectBackup, stageBackup } from '../../src/main/library-backup-files'
import { branchRequestSchema, insightHistorySchema, workbenchSchema } from '../../src/main/schemas'
import { buildInsightExportMarkdown } from '../../src/main/insight-export'
import { buildWorkbenchMarkdown } from '../../src/main/workbench-export'
import { createArchiveTab, followupHistory, savedSessionFields, workbenchHistory } from '../../src/renderer/src/conversation-session'
import { buildConversationMarkdown } from '../../src/renderer/src/conversation-markdown'
import { workbenchInput } from '../../src/renderer/src/use-workbenches'

let root: string, directory: string, db: AppDatabase, service: LibraryService, bookId: string
async function importFixture(title: string) {
  const path = join(root, title + '.txt')
  await writeFile(path, title + '\n\n原文', 'utf8')
  return (await service.importFromPath(path)).book.id
}
function restart(path = directory) {
  db?.close()
  db = new AppDatabase(join(path, 'reader.sqlite3'))
  service = new LibraryService(db, join(path, 'library'))
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'reader-branches-'))
  directory = join(root, 'isolated')
  db = new AppDatabase(join(directory, 'reader.sqlite3'))
  service = new LibraryService(db, join(directory, 'library'))
  bookId = await importFixture('论证')
})
afterEach(async () => {
  db.close()
  await rm(root, { recursive: true, force: true })
})
const persona = { name: '审稿人', presetId: null, prompt: '只核对当时依据' }
const snapshot = (index: number): ContextSnapshot => ({
  bookId, scope: 'book', selection: null, background: '背景' + index, coverage: { covered: 1, total: 1 },
  passages: [{ id: 'P1', text: '原文' + index, anchor: 'txt:0:2' }],
  ...(index === 1 ? { personalNotes: [{ id: randomUUID(), bookId, quote: '原摘录', note: '首轮私注' }] } : {})
})
const turn = (i: number) => ({ id: randomUUID(), action: 'ask' as const, actionLabel: '提问', model: 'mock',
  status: 'completed' as const, question: '第' + i + '问', answer: '第' + i + '答', persona, context: snapshot(i) })

it('forks the two visible turns only, preserves the source and historical note, and refuses stale or failed turns', async () => {
  const turns = Array.from({ length: 5 }, (_, i) => turn(i + 1))
  turns[2].answer = '仅原会话可见的反驳'
  turns[3].context.background = '事后加入的摘要'
  const conversationId = randomUUID()
  const base = { bookId, scope: 'book' as const, selection: null, draft: '原稿', conversationId, turns }
  service.saveBookSession({ ...base, persona: { ...persona, prompt: '后面的设定' } })
  const request = { kind: 'live' as const, bookId, conversationId, turnId: turns[1].id, at: 2, evictId: null }
  expect(() => service.createBranch({ ...request, turnId: randomUUID() })).toThrow()
  const result = service.createBranch(branchRequestSchema.parse(request))
  if (result.kind !== 'live') throw new Error()
  const child = result.record
  expect(child.turns).toEqual(turns.slice(0, 2))
  expect(child.persona).toEqual(persona)
  expect(child.draft).toBe('')
  expect(service.getRecentBookSession({ bookId, conversationId })).toMatchObject({ draft: '原稿', turns })
  const own = { bookId, scope: 'book' as const, selection: null, draft: '新草稿', conversationId: child.conversationId }
  service.saveBookSession({ ...own, turns: [...child.turns, { ...turn(3), status: 'error' }] })
  const latest = service.getBookSession(bookId)!
  expect(() => service.createBranch({ ...request, conversationId: own.conversationId, turnId: latest.turns[2].id })).toThrow()
  service.deleteBookSession(bookId, conversationId)
  restart()
  const saved = service.getBookSession(bookId)!
  expect(saved.draft).toBe('新草稿')
  const restored = savedSessionFields(saved)
  expect(restored.branch?.at).toBe(2)
  expect(restored.turns.map((item) => item.context?.personalNotes?.length)).toEqual([1, undefined, undefined])
  const sent = followupHistory(restored.turns.slice(0, 2)).history
  expect(sent.map((item) => item.content)).toEqual(['第1问', '第1答', '第2问', '第2答'])
  const requests: string[] = []
  const llm = new LlmService({ getCredentials: () => ({
    baseUrl: 'https://mock.invalid', model: 'mock', apiKey: 'fixture', compatibility: 'auto' as const
  }) }, async (_url, init) => {
    requests.push(String(init?.body))
    return Response.json({ choices: [{ message: { content: '分支回答' }, finish_reason: 'stop' }] })
  })
  llm.contextProvider = async () => snapshot(6)
  await new Promise<void>((resolve, reject) => {
    llm.start({ requestId: randomUUID(), conversationId: child.conversationId, bookId, action: 'ask', scope: 'book',
      question: '下一问', ...followupHistory([...restored.turns.slice(0, 2), { question: '分支新问', answer: '分支新答' }])
    }, (event) => {
      if (event.type === 'completed') resolve()
      if (event.type === 'error') reject(new Error('分支模拟服务请求失败'))
    })
  })
  expect(requests).toHaveLength(1)
  expect(requests[0]).not.toMatch(/仅原会话可见的反驳|事后加入的摘要|首轮私注|后面的设定/)
  expect(JSON.parse(requests[0]).messages.slice(1, -1)).toEqual([...sent,
    { role: 'user', content: '分支新问' }, { role: 'assistant', content: '分支新答' }])
  const markdown = buildConversationMarkdown({ title: '论证', author: null }, restored.turns).markdown
  expect(markdown).toContain('从第 2 轮分支')
  expect(markdown).not.toContain('首轮私注')
  expect((await db.searchRecentBookSessions('第2问')).matches[0].branch?.at).toBe(2)
})

it('requires confirmation of the actual eviction and rolls back an aborted branch without losing the parent', () => {
  const turns = [turn(1)]
  for (let i = 0; i < 20; i++) service.saveBookSession({ bookId, conversationId: randomUUID(), turns, draft: String(i), scope: 'book', selection: null })
  const parent = service.getBookSession(bookId)!
  const before = db.listRecentBookSessions(bookId)
  const victim = branchVictim(before, parent.conversationId)!
  const request = { kind: 'live' as const, bookId, conversationId: parent.conversationId, turnId: turns[0].id, at: 1, evictId: victim.conversationId }
  expect(() => service.createBranch({ ...request, evictId: parent.conversationId })).toThrow()
  db.connection.exec("CREATE TRIGGER fail_branch BEFORE INSERT ON book_session_history BEGIN SELECT RAISE(ABORT, 'fixture'); END")
  expect(() => service.createBranch(request)).toThrow()
  expect(db.listRecentBookSessions(bookId)).toEqual(before)
  expect(service.getBookSession(bookId)).toEqual(parent)
  db.connection.exec('DROP TRIGGER fail_branch')
  service.createBranch(request)
  expect(db.listRecentBookSessions(bookId)).toHaveLength(20)
  expect(db.getRecentBookSession(bookId, victim.conversationId)).toBeNull()
  expect(db.getRecentBookSession(bookId, parent.conversationId)).toEqual(parent)
})

function messages(start: number, count: number): ArchivedChatMessage[] {
  return Array.from({ length: count }, (_, index) => {
    const item = turn(index + start)
    return [{ role: 'user' as const, content: item.question },
      { role: 'assistant' as const, content: item.answer, context: item.context, persona, model: 'mock' }]
  }).flat()
}
function archive(size: number) {
  const history = messages(1, size)
  const record = service.saveInsight({ bookId, selection: null, question: history[0].content, answer: history[1].content, context: history[1].context, model: 'mock' })
  db.updateInsightHistory(record.id, { id: record.id, bookId, history })
  return record.id
}
function forkArchive(insightId: string, at: number) {
  const history = db.readInsightArchives([insightId])[0].history
  const result = service.createBranch({ kind: 'archive', insightId, at, question: history[2 * at - 2].content, answer: history[2 * at - 1].content })
  if (result.kind !== 'archive') throw new Error()
  return result.record
}
function benchTurn(i: number, bookIds = [bookId]): WorkbenchTurn {
  return { id: randomUUID(), status: 'completed', question: '工作台问题' + i, answer: '工作台回答' + i, model: 'mock', persona, bookIds,
    context: { ...snapshot(i + 2), scope: 'books', bookId: bookIds[0], books: bookIds.map((id) => ({ id, title: '文献' + id })),
      passages: [{ id: 'P1', bookId: bookIds.at(-1), text: '第' + i + '条证据', anchor: 'txt:0:2' }] } }
}
function bench(turns: WorkbenchTurn[]) {
  const seed = db.createWorkbench('比较', [bookId])
  return db.saveWorkbench({ ...seed, draft: '父稿', turns })!
}
function forkBench(record: WorkbenchRecord, at: number, missingBookIds: string[] = []) {
  const result = service.createBranch({ kind: 'workbench', id: record.id, turnId: record.turns[at - 1].id, missingBookIds })
  if (result.kind !== 'workbench') throw new Error()
  return result.record
}

it.each([[3, 2], [35, 30]])('keeps a %i turn original separate from a %i turn branch across restart and export', (size, at) => {
  const id = archive(size)
  const child = forkArchive(id, at)
  const original = db.readInsightArchives([id])[0]
  expect(child.history).toEqual(original.history.slice(0, at * 2))
  const before = original.history.map((item) => item.content)
  service.updateInsightHistory({ bookId, id, history: [...original.history, ...messages(99, 1)] })
  service.updateInsightHistory({ bookId, id: child.id, inherited: at, history: messages(88, 1) })
  restart()
  const parentText = buildInsightExportMarkdown(db.readInsightArchives([id]))
  const childText = buildInsightExportMarkdown(db.readInsightArchives([child.id]))
  expect(parentText).toContain('第99问')
  expect(parentText).not.toContain('第88问')
  expect(childText).toContain('第88问')
  expect(childText).not.toContain('第99问')
  expect(childText).not.toContain(before[at * 2])
  expect(childText.split(before[at * 2 - 1])).toHaveLength(2)
  expect(db.listInsightPreviews().find((item) => item.id === child.id)?.branch?.at).toBe(at)
  expect(db.listRecentBookSessions(bookId)).toHaveLength(0)
})

it.each([95, 100])('counts 100 new archive pairs independently from %i inherited turns', (at) => {
  const original = archive(100)
  const child = forkArchive(original, at)
  expect(child.history).toHaveLength(2 * at)
  const input = { id: child.id, bookId, inherited: at, history: messages(101, 100) }
  expect(insightHistorySchema.safeParse({ ...input, history: messages(101, 101) }).success).toBe(false)
  service.updateInsightHistory(insightHistorySchema.parse(input))
  restart()
  const tab = createArchiveTab(db.readInsightArchives([child.id])[0])
  expect(archiveAtLimit(tab)).toBe(true)
  expect(archiveAtLimit({ ...tab, turns: tab.turns.slice(0, -1) })).toBe(false)
  expect(tab.turns).toHaveLength(at + 100)
  expect(db.readInsightArchives([original])[0].history).toHaveLength(200)
  expect(db.listRecentBookSessions(bookId)).toEqual([])
})

it.each([195, 200])('counts 200 new workbench turns after %i inherited turns', (at) => {
  const root = bench(Array.from({ length: 200 }, (_, i) => benchTurn(i)))
  const child = forkBench(root, at)
  const input = workbenchInput({ ...child, turns: [...child.turns, ...Array.from({ length: 200 }, (_, i) => benchTurn(i + 201))] })
  expect(input.turns).toHaveLength(200)
  expect(workbenchSchema.safeParse({ ...input, turns: [...input.turns, benchTurn(401)] }).success).toBe(false)
  service.saveWorkbench(workbenchSchema.parse(input))
  restart()
  const result = service.getWorkbench(child.id)!
  expect(newTurnCount(result)).toBe(200)
  expect(result.turns).toHaveLength(at + 200)
  expect(workbenchHistory(result.turns, result.bookIds).history).toHaveLength(30)
})

it('uses the branch scope and excludes removed-book turns entirely while retaining their evidence', async () => {
  const b = await importFixture('乙'), c = await importFixture('丙')
  const source = bench([benchTurn(1), benchTurn(2, [bookId, b]), benchTurn(3, [bookId, b, c])])
  expect(forkBench(source, 2).bookIds).toEqual([bookId, b])
  db.deleteBook(b)
  expect(() => forkBench(source, 2)).toThrow()
  const child = forkBench(source, 2, [b])
  expect(child.bookIds).toEqual([bookId])
  expect(child.turns[1]).toEqual(source.turns[1])
  expect(workbenchHistory(child.turns, child.bookIds).history.map((item) => item.content)).toEqual(['工作台问题1', '工作台回答1'])
  db.deleteBook(bookId)
  expect(forkBench(source, 2, [b, bookId]).bookIds).toEqual([])
})

it('preserves nested branches and independent drafts after deleting ancestors and staging a verified backup', async () => {
  const original = archive(5)
  const middle = forkArchive(original, 2)
  service.updateInsightHistory({ id: middle.id, bookId, inherited: 2, history: messages(6, 2) })
  const child = forkArchive(middle.id, 3)
  service.updateInsightHistory({ id: child.id, bookId, inherited: 3, history: messages(8, 1) })
  db.deleteInsight(original)
  db.deleteInsight(middle.id)
  db.replaceSessionTabs({ activeIndex: 0, tabs: [{ kind: 'archive', bookId, insightId: child.id, draft: '归档新稿' }] })
  const wb = bench(Array.from({ length: 5 }, (_, i) => benchTurn(i + 1)))
  const mid = forkBench(wb, 2)
  const updated = service.saveWorkbench(workbenchInput({ ...mid, turns: [...mid.turns, benchTurn(6), benchTurn(7)] }))
  const end = forkBench(updated, 3)
  service.saveWorkbench(workbenchInput({ ...end, turns: [...end.turns, benchTurn(8)], draft: '工作台新稿' }))
  db.deleteWorkbench(wb.id)
  db.deleteWorkbench(mid.id)
  const backups = join(root, 'backups')
  await mkdir(backups)
  const result = await createBackupPackage(db, directory, backups, {}, 'test')
  const path = join(backups, result.name)
  const restored = join(root, 'restored')
  await stageBackup(path, restored, (await inspectBackup(path)).fingerprint)
  restart(restored)
  const [record] = db.readInsightArchives([child.id])
  expect(db.listSessionTabs().tabs[0].draft).toBe('归档新稿')
  expect(record.history.filter((item) => item.role === 'assistant').map((item) => item.content)).toEqual(['第1答', '第2答', '第6答', '第8答'])
  expect(record.branch?.inherited).toBe(3)
  const text = buildInsightExportMarkdown([record], true)
  expect(text.split('首轮私注')).toHaveLength(2)
  expect(buildInsightExportMarkdown([record])).not.toContain('首轮私注')
  const workbench = service.getWorkbench(end.id)!
  expect(workbench.draft).toBe('工作台新稿')
  expect(newTurnCount(workbench)).toBe(1)
  const multi = buildWorkbenchMarkdown(workbench, db.listBooks())
  for (const i of [1, 2, 6, 8]) {
    expect(text.split('第' + i + '答')).toHaveLength(2)
    expect(multi.split('工作台回答' + i)).toHaveLength(2)
  }
  expect(multi).not.toContain('工作台问题7')
  expect(text).not.toContain('第7问')
})

it('does not backfill later selections or allow an older visible window to replace saved turns', () => {
  const conversationId = randomUUID()
  const turns = Array.from({ length: 22 }, (_, index) => turn(index + 1))
  const selection = { bookId, quote: '后续选区', anchor: 'txt:0:4', chapterTitle: '后文', passages: [] }
  const base = { bookId, draft: '', conversationId, scope: 'selection' as const, selection }
  const legacy = { ...turns[3], context: null, selection: null }
  const saved = [turns[2], legacy, ...turns.slice(4)]
  service.saveBookSession({ ...base, turns: saved })
  const request = { kind: 'live' as const, bookId, conversationId, turnId: legacy.id, at: 4, evictId: null }
  expect(() => service.createBranch(request)).toThrow()
  const earlier = { ...base, turns: turns.slice(0, 4) }
  expect(() => service.createBranch({ ...request, earlier: { ...earlier, turns: [turns[0], turns[1], turn(3), legacy] } })).toThrow()
  const result = service.createBranch({ ...request, earlier })
  if (result.kind !== 'live') throw new Error()
  expect(result.record.turns).toEqual([turns[0], turns[1], turns[2], legacy])
  expect(result.record.selection).toBeNull()
  expect(result.record.scope).toBe('book')
})
