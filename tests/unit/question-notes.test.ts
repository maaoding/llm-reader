import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { contextSnapshotSchema, llmRequestSchema } from '../../src/main/schemas'
import { notesFit, questionNote, sameQuestionNote } from '../../src/shared/question-notes'

const bookId = randomUUID()
const first = { bookId, id: randomUUID(), note: '主张需要核对', quote: '校对过的摘录' }
const second = { bookId, id: randomUUID(), note: '第二条', quote: '另一处摘录' }
const base = { scope: 'book', bookId, question: '是否矛盾？', requestId: randomUUID(), conversationId: randomUUID(),
  action: 'ask', history: [], personalNotes: [first, second] }

it('scopes note requests and stored snapshots to one book and rejects duplicates and incomplete pairs', () => {
  expect(llmRequestSchema.parse(base)).toEqual(base)
  const context = { bookId, scope: 'book', background: '', selection: null, passages: [], coverage: { covered: 0, total: 0 } }
  expect(contextSnapshotSchema.parse(context)).toEqual(context)
  for (const personalNotes of [[], [first, first], [first, { ...second, bookId: randomUUID() }],
    [{ ...first, note: '  ' }], [{ ...first, quote: '' }], [{ ...first, note: 'a'.repeat(10_001) }]]) {
    expect(llmRequestSchema.safeParse({ ...base, personalNotes }).success).toBe(false)
    expect(contextSnapshotSchema.safeParse({ ...context, personalNotes }).success).toBe(false)
  }
  const multi = { requestId: base.requestId, conversationId: base.conversationId, scope: 'books', bookIds: [bookId],
    action: 'ask', question: '比较观点', history: [] }
  expect(llmRequestSchema.safeParse(multi).success).toBe(true)
  expect(llmRequestSchema.safeParse({ ...multi, personalNotes: [first] }).success).toBe(false)
  expect(contextSnapshotSchema.safeParse({ ...context, scope: 'books', books: [{ id: bookId, title: '论文' }], personalNotes: [first] }).success).toBe(false)
  expect(llmRequestSchema.safeParse({ ...base, personalNotes: undefined, replayPersonalNotes: { turnId: randomUUID() } }).success).toBe(false)
})

it('accounts for escaped text, persona and mandatory original before any request is queued', () => {
  const large = { ...first, note: '测'.repeat(8_000) }
  expect(notesFit([large], '问题')).toBe(true)
  expect(notesFit([large], '问题', '角'.repeat(3_000))).toBe(false)
  expect(notesFit([large], '问题', '', { bookId, anchor: 'txt:0:3000', chapterTitle: '原文', quote: '选'.repeat(3_000), passages: [] })).toBe(false)
  expect(llmRequestSchema.safeParse({ ...base, personalNotes: [large], persona: '角'.repeat(3_000) }).success).toBe(false)
  expect(llmRequestSchema.safeParse({ ...base, personalNotes: [{ ...first, quote: '"'.repeat(6_000) }] }).success).toBe(false)
})

it('ignores tag and chapter edits but detects text edits, deletion and cross-book substitution', () => {
  const row = { ...first, tags: ['标签'], chapterTitle: '标题', anchor: 'txt:0:1' }
  expect(questionNote(row)).toEqual(first)
  expect(sameQuestionNote(first, row)).toBe(true)
  expect(sameQuestionNote(first, { ...row, quote: '修改' })).toBe(false)
  expect(sameQuestionNote(first, { ...row, bookId: randomUUID() })).toBe(false)
  expect(sameQuestionNote(first, undefined)).toBe(false)
})
