import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { bookSessionSchema } from '../../src/main/schemas'
import { AppDatabase } from '../../src/main/database'
import { removeWebSearchSchema } from './support/legacy-web-search'
import { MAX_ANSWER_LENGTH, MAX_MODEL_ID_LENGTH, RECENT_BOOK_SESSION_SEARCH_LIMIT, type BookSessionRecord, type BookSessionTurn } from '../../src/shared/contracts'

function addBook(database: AppDatabase): string {
  const id = randomUUID()
  database.insertBook({ id, sha256: id.replaceAll('-', '').repeat(2), title: '会话样本', author: null, format: 'txt', sourceFormat: 'txt', originalName: 'sample.txt', storedName: id + '.txt', importedAt: '2026-01-01', lastOpenedAt: null, lastLocator: null, progress: 0 })
  return id
}
function session(bookId: string, index: number): BookSessionRecord {
  return { bookId, conversationId: randomUUID(), scope: 'book', selection: null, draft: `草稿 ${index}`, turns: [], updatedAt: new Date(1_800_000_000_000 + index * 1000).toISOString() }
}

function finishedTurn(question: string, answer: string): BookSessionTurn {
  return { id: randomUUID(), action: 'ask', actionLabel: '提问', question, answer, model: 'fixture', status: 'completed' }
}

it('round-trips complete and interrupted answers across the old UTF-16 boundary and rejects excess input', async () => {
  const root = mkdtempSync(join(tmpdir(), 'reader-session-limits-'))
  let database = new AppDatabase(join(root, 'reader.sqlite'))
  try {
    const bookId = addBook(database)
    const answer = '甲'.repeat(19_999) + '📚可检索尾部'
    const { updatedAt, ...input } = session(bookId, 1)
    const turn = { ...finishedTurn('长问题', answer), model: 'm'.repeat(MAX_MODEL_ID_LENGTH) }
    const record = { ...bookSessionSchema.parse({ ...input, turns: [turn, { ...turn, id: randomUUID(), status: 'error', error: '已停止' }] }), updatedAt }
    database.upsertBookSession(record)
    const atLimit = 'a'.repeat(MAX_ANSWER_LENGTH - 1) + '📚'
    expect(bookSessionSchema.safeParse({ ...input, turns: [{ ...turn, answer: atLimit }] }).success).toBe(true)
    expect(bookSessionSchema.safeParse({ ...input, turns: [{ ...turn, answer: 'a' + atLimit }] }).success).toBe(false)
    database.close()
    database = new AppDatabase(join(root, 'reader.sqlite'))
    expect(database.getBookSession(bookId)).toEqual(record)
    expect(database.getRecentBookSession(bookId, input.conversationId)).toEqual(record)
    expect((await database.searchRecentBookSessions('可检索尾部')).matches[0].excerpt).toContain('📚可检索尾部')
  } finally { database.close(); rmSync(root, { recursive: true, force: true }) }
})

it('searches retained questions, answers and identical book titles as literal text across restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'reader-session-search-'))
  let database = new AppDatabase(join(root, 'reader.sqlite'))
  try {
    const firstBook = addBook(database), secondBook = addBook(database)
    const question = { ...session(firstBook, 1), turns: [finishedTurn('中文 C++[编号]_%', '甲回答')] }
    const answer = { ...session(secondBook, 2), draft: '只在草稿里的字词',
      turns: [finishedTurn('乙问题', '开头😀'.repeat(100) + '中文 c++[编号]_%' + '末尾'.repeat(100))] }
    database.upsertBookSession(question)
    database.upsertBookSession(answer)
    database.close(); database = new AppDatabase(join(root, 'reader.sqlite'))
    const found = await database.searchRecentBookSessions('中文 C++[编号]_%')
    expect(found.hasMore).toBe(false)
    expect(found.matches).toMatchObject([
      { bookId: secondBook, conversationId: answer.conversationId, title: '乙问题', matchField: 'answer', updatedAt: answer.updatedAt },
      { bookId: firstBook, conversationId: question.conversationId, matchField: 'question', excerpt: question.turns[0].question }
    ])
    expect(found.matches[0].excerpt).toMatch(/^….*中文 c\+\+\[编号\]_%.*…$/u)
    expect(found.matches[0]).not.toHaveProperty('turns')
    expect((await database.searchRecentBookSessions('会话样本')).matches.map(({ bookId, matchField }) => [bookId, matchField]))
      .toEqual([[secondBook, 'book'], [firstBook, 'book']])
    expect((await database.searchRecentBookSessions('只在草稿里的字词')).matches).toEqual([])

    expect(database.deleteBookSession(secondBook, answer.conversationId)).toBe(true)
    expect((await database.searchRecentBookSessions('中文')).matches.map(({ bookId }) => bookId)).toEqual([firstBook])
    database.connection.prepare('DELETE FROM books WHERE id = ?').run(firstBook)
    expect((await database.searchRecentBookSessions('中文')).matches).toEqual([])
  } finally { database.close(); rmSync(root, { recursive: true, force: true }) }
})

it('keeps the latest literal hit and code point excerpt for both Chinese and mixed case queries', async () => {
  const database = new AppDatabase(':memory:')
  try {
    const bookId = addBook(database)
    const prefix = 'A😀'.repeat(15_000)
    const suffix = '远方'.repeat(30)
    const needle = '回程「灯塔」_%'
    database.upsertBookSession({ ...session(bookId, 1), turns: [
      finishedTurn(needle, '旧回答'),
      finishedTurn('最后一章', prefix + needle + suffix + '甲aBc乙')
    ] })
    const result = await database.searchRecentBookSessions(needle)
    expect(result.matches).toMatchObject([{
      matchField: 'answer', excerpt: '…' + 'A😀'.repeat(14) + needle + '远方'.repeat(24) + '…'
    }])
    const mixed = await database.searchRecentBookSessions('甲AbC乙')
    expect(mixed.matches).toMatchObject([{ matchField: 'answer', excerpt: '…' + '远方'.repeat(14) + '甲aBc乙' }])
    expect((await database.searchRecentBookSessions('最后一章')).matches[0].matchField).toBe('question')
    expect((await database.searchRecentBookSessions('不存在')).matches).toEqual([])
  } finally { database.close() }
})

it('cancels an in-progress history scan and rechecks hits when a book is removed between batches', async () => {
  const database = new AppDatabase(':memory:')
  try {
    const books = Array.from({ length: 5 }, () => addBook(database))
    for (const [index, id] of books.entries()) {
      for (let i = 0; i < 20; i++) {
        database.upsertBookSession({ ...session(id, index * 20 + i), turns: [
          finishedTurn('旧问题', '共同词'), finishedTurn('新问题', '共同词'), finishedTurn('共同词', '末轮')
        ] })
      }
    }
    const controller = new AbortController()
    const canceled = database.searchRecentBookSessions('共同词', controller.signal)
    controller.abort()
    expect(await canceled).toEqual({ matches: [], hasMore: false })
    const pending = database.searchRecentBookSessions('共同词')
    expect(database.deleteBook(books[4])).toBe(true)
    const current = await pending
    expect(current.hasMore).toBe(true)
    expect(current.matches).toHaveLength(RECENT_BOOK_SESSION_SEARCH_LIMIT)
    expect(current.matches.every((match) => match.bookId !== books[4] && match.matchField === 'question')).toBe(true)
  } finally { database.close() }
})

it('caps search results by recency and never includes evicted conversations', async () => {
  const root = mkdtempSync(join(tmpdir(), 'reader-session-search-limit-'))
  const database = new AppDatabase(join(root, 'reader.sqlite'))
  try {
    const books = Array.from({ length: 3 }, () => addBook(database))
    const records = books.flatMap((book, bookIndex) => Array.from({ length: 22 }, (_, index) => ({
      ...session(book, bookIndex * 22 + index),
      turns: [finishedTurn('共同词', index === 0 ? '只有淘汰记录里的字词' : '回答')]
    })))
    records.forEach((record) => database.upsertBookSession(record))
    const result = await database.searchRecentBookSessions('共同词')
    const retainedIds = records.filter((_, index) => index % 22 >= 2).reverse()
      .slice(0, RECENT_BOOK_SESSION_SEARCH_LIMIT).map((record) => record.conversationId)
    expect(result.hasMore).toBe(true)
    expect(result.matches.map((item) => item.conversationId)).toEqual(retainedIds)
    expect((await database.searchRecentBookSessions('只有淘汰记录里的字词')).matches).toEqual([])
  } finally { database.close(); rmSync(root, { recursive: true, force: true }) }
})

it('keeps bounded per-book history across restart, preserves IDs and deletes only the requested session', () => {
  const root = mkdtempSync(join(tmpdir(), 'reader-session-history-'))
  let database = new AppDatabase(join(root, 'reader.sqlite'))
  try {
    const firstBook = addBook(database), secondBook = addBook(database)
    const records = Array.from({ length: 23 }, (_, i) => session(firstBook, i))
    records.forEach((record) => database.upsertBookSession(record))
    const other = session(secondBook, 50); database.upsertBookSession(other)
    expect(database.listRecentBookSessions(firstBook)).toHaveLength(20)
    expect(database.getRecentBookSession(firstBook, records[0].conversationId)).toBeNull()
    expect(database.getRecentBookSession(secondBook, records[22].conversationId)).toBeNull()
    const resumed = { ...records[3], draft: '恢复后续写', updatedAt: records[22].updatedAt }
    database.upsertBookSession(resumed)
    database.close(); database = new AppDatabase(join(root, 'reader.sqlite'))
    expect(database.getBookSession(firstBook)).toEqual(resumed)
    expect(database.getRecentBookSession(firstBook, records[22].conversationId)).toEqual(records[22])
    // Clearing an older conversation must not delete a newer current conversation.
    expect(database.deleteBookSession(firstBook, records[22].conversationId)).toBe(true)
    expect(database.getBookSession(firstBook)).toEqual(resumed)
    expect(database.deleteBookSession(firstBook, resumed.conversationId)).toBe(true)
    expect(database.getBookSession(firstBook)).toBeNull()
    expect(database.getRecentBookSession(firstBook, resumed.conversationId)).toBeNull()
    expect(database.listRecentBookSessions(firstBook)).toHaveLength(18)
    expect(database.getBookSession(secondBook)).toEqual(other)
    database.connection.prepare('DELETE FROM books WHERE id = ?').run(firstBook)
    expect(database.listRecentBookSessions(firstBook)).toEqual([])
    expect(database.listRecentBookSessions(secondBook)).toHaveLength(1)
  } finally { database.close(); rmSync(root, { recursive: true, force: true }) }
})

it('migrates the existing current conversation without losing its draft, answers or identifier', () => {
  const root = mkdtempSync(join(tmpdir(), 'reader-session-upgrade-'))
  let database = new AppDatabase(join(root, 'reader.sqlite'))
  try {
    const bookId = addBook(database)
    const record = { ...session(bookId, 1), turns: [{ id: randomUUID(), action: 'ask' as const, actionLabel: '提问', question: '旧问题', answer: '旧回答', model: 'fixture', status: 'completed' as const }] }
    database.upsertBookSession(record)
    removeWebSearchSchema(database)
    database.connection.exec('DROP TABLE book_session_history; DROP TABLE ocr_page_previews; ALTER TABLE book_sessions DROP COLUMN persona_json; ALTER TABLE insights DROP COLUMN persona_json; DELETE FROM schema_migrations WHERE version >= 18')
    database.close(); database = new AppDatabase(join(root, 'reader.sqlite'))
    expect(database.getBookSession(bookId)).toEqual(record)
    expect(database.getRecentBookSession(bookId, record.conversationId)).toEqual(record)
    expect(database.listRecentBookSessions(bookId)).toEqual([{ conversationId: record.conversationId, scope: 'book', title: '旧问题', turnCount: 1, updatedAt: record.updatedAt }])
  } finally { database.close(); rmSync(root, { recursive: true, force: true }) }
})

it('keeps session and archived-answer persona snapshots after preset changes and restart', () => {
  const root = mkdtempSync(join(tmpdir(), 'reader-persona-history-'))
  let database = new AppDatabase(join(root, 'reader.sqlite'))
  try {
    const bookId = addBook(database)
    const first = { presetId: randomUUID(), name: '社科导师', prompt: '先解释概念。' }
    const second = { presetId: first.presetId, name: '社科导师', prompt: '先解释论证。' }
    const old = { ...session(bookId, 1), persona: first, turns: [{ id: randomUUID(), action: 'ask' as const, actionLabel: '提问', question: '问题', answer: '回答', model: 'fixture', status: 'completed' as const, persona: first }] }
    database.upsertBookSession(old)
    const current = { ...old, persona: second, updatedAt: session(bookId, 2).updatedAt }
    database.upsertBookSession(current)
    const archived = database.insertInsight(randomUUID(), { bookId, selection: null, question: '问题', answer: '回答', model: 'fixture', persona: first }, new Date().toISOString())
    database.close(); database = new AppDatabase(join(root, 'reader.sqlite'))
    expect(database.getBookSession(bookId)?.persona).toEqual(second)
    expect(database.getRecentBookSession(bookId, old.conversationId)?.turns[0].persona).toEqual(first)
    expect(database.listInsights(bookId)[0]).toMatchObject({ id: archived.id, persona: first, history: [{ role: 'user' }, { role: 'assistant', persona: first }] })
    const history = database.listInsights(bookId)[0].history
    const updated = database.updateInsightHistory(archived.id, { bookId, id: archived.id, history, persona: second })
    expect(updated?.persona).toEqual(second)
    expect(updated?.history[1].persona).toEqual(first)
  } finally { database.close(); rmSync(root, { recursive: true, force: true }) }
})
