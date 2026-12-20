import { describe, expect, it } from 'vitest'
import { createArchiveTab, historyFromTurns } from '../../src/renderer/src/conversation-session'
import type { InsightArchiveRecord, InsightBookRef } from '../../src/shared/contracts'
import {
  buildInsightExportDefaultName,
  buildInsightExportMarkdown,
  ensureMarkdownExtension,
  sanitizeExportFileName
} from '../../src/main/insight-export'

const firstBook: InsightBookRef = {
  id: '00000000-0000-4000-8000-000000000001',
  title: '复杂系统',
  author: '测试作者',
  format: 'epub'
}

const secondBook: InsightBookRef = {
  id: '00000000-0000-4000-8000-000000000002',
  title: '设计模式',
  author: null,
  format: 'txt'
}

function makeInsight(book: InsightBookRef, id: string, question: string, answer: string): InsightArchiveRecord {
  return {
    id,
    conversationId: '00000000-0000-4000-8000-000000000003',
    bookId: book.id,
    book,
    selection: {
      bookId: book.id,
      quote: `${book.title}中的原文`,
      anchor: 'txt:0:8',
      chapterTitle: '第一章',
      passages: [{ id: 'p-1', text: `${book.title}的正文`, anchor: 'txt:0:12' }]
    },
    question,
    answer,
    model: 'test-model',
    createdAt: '2026-08-30T08:00:00.000Z',
    history: [
      { role: 'user', content: question },
      { role: 'assistant', content: answer, model: 'test-model' },
      { role: 'user', content: '追问一' },
      { role: 'assistant', content: '追问回答一', model: 'test-model' }
    ]
  }
}

const records = [
  makeInsight(secondBook, '00000000-0000-4000-8000-000000000101', '设计模式是什么？', '一组可复用的结构。'),
  makeInsight(firstBook, '00000000-0000-4000-8000-000000000102', '复杂系统如何理解？', '关注关系与边界。')
]

describe('insight markdown export', () => {
  it('never carries the first note into a legacy follow-up without context, including after re-saving', () => {
    const insight = makeInsight(firstBook, 'note', '提问', '回答中转述的判断')
    const note = { bookId: firstBook.id, id: 'saved', note: '当时的批注', quote: '校对的摘录' }
    insight.context = { scope: 'selection', bookId: firstBook.id, selection: insight.selection, passages: [],
      coverage: { covered: 0, total: 0 }, background: '', personalNotes: [note] }
    const tab = createArchiveTab(insight)
    expect(tab.turns[0].context?.personalNotes).toEqual([note])
    expect(tab.turns[1].context?.personalNotes).toBeUndefined()
    expect(tab.turns[1].selection).toBeNull()
    expect(tab.selection).toBeNull()
    expect(tab.scope).toBe('book')
    insight.history = historyFromTurns(tab.turns)
    expect(insight.history[3].context?.personalNotes).toBeUndefined()
    const plain = buildInsightExportMarkdown([insight])
    expect(plain).toContain('回答中转述的判断')
    expect(plain).not.toContain(note.quote)
    expect(plain).not.toContain(note.note)
    expect(buildInsightExportMarkdown([insight], true).split(note.note)).toHaveLength(2)
    expect(insight.history[3].context).toBeUndefined()
    insight.history[3].context = { ...insight.context, personalNotes: [{ ...note, note: '第二轮批注' }] }
    expect(buildInsightExportMarkdown([insight], true)).toMatch(/当时的批注[\s\S]+追问回答一[\s\S]+第二轮批注/u)
  })

  it('exports whole-book answers and each turn with its own original evidence after analysis is rebuilt', () => {
    const insight = makeInsight(firstBook, 'whole-book', '全书比较', '首轮答案 [P1]')
    insight.selection = null
    insight.context = { scope: 'book', bookId: firstBook.id, selection: null, passages: [{ id: 'P1', text: '第一章旧原文', anchor: 'epubcfi(/6/2!/4/2)', chapterTitle: '第一章' }], background: '旧笔记', coverage: { covered: 2, total: 2 } }
    insight.history[3] = { role: 'assistant', content: '第二轮答案 [P1]', context: { ...insight.context, passages: [{ id: 'P1', text: '第二章原文', anchor: 'epubcfi(/6/4!/4/2)', chapterTitle: '第二章' }] } }
    const markdown = buildInsightExportMarkdown([insight])
    expect(markdown).toContain('全书问答')
    expect(markdown).toContain('[P1] 第一章：第一章旧原文')
    expect(markdown).toContain('[P1] 第二章：第二章原文')
    expect(markdown).not.toContain('旧笔记')
  })
  it('groups records by book and preserves answers, questions and follow-ups', () => {
    const markdown = buildInsightExportMarkdown(records)
    expect(markdown).toContain('# LLM Reader 问答集')
    expect(markdown).toContain('## 复杂系统')
    expect(markdown).toContain('## 设计模式')
    expect(markdown).toContain('复杂系统如何理解？')
    expect(markdown).toContain('关注关系与边界。')
    expect(markdown).toContain('> 复杂系统中的原文')
    expect(markdown).toContain('追问一')
    expect(markdown).toContain('追问回答一')
  })

  it('builds a book-specific default name when only one book is exported', () => {
    const name = buildInsightExportDefaultName(records[1].book.title)
    expect(name).toMatch(/^LLM-Reader-复杂系统-问答集-\d{8}-\d{4}\.md$/u)
    expect(buildInsightExportDefaultName()).toMatch(/^LLM-Reader-全部问答集-\d{8}-\d{4}\.md$/u)
  })

  it('sanitizes illegal Windows filename characters', () => {
    expect(sanitizeExportFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a_b_c_d_e_f_g_h_i_j')
    expect(ensureMarkdownExtension('notes')).toBe('notes.md')
    expect(ensureMarkdownExtension('notes.MD')).toBe('notes.MD')
    expect(ensureMarkdownExtension('notes.md')).toBe('notes.md')
  })
})
