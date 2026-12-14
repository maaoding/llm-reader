// @vitest-environment jsdom

import React from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AnswerText } from '../../src/renderer/src/AnswerText'
import { createConversationIndex, recentConversationHit, type ConversationMatches } from '../../src/renderer/src/conversation-search'
import { MarkedExcerpt } from '../../src/renderer/src/MarkedText'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

it('counts visible quotes, questions, formatted text and code in reading order without control labels or citations', async () => {
  const { container } = render(<>
    <div className="source-card"><blockquote><span data-search-quote>灯塔</span></blockquote><button>灯塔</button></div>
    <article data-turn-id="one">
      <div className="question-bubble"><p>灯塔？</p></div>
      <details className="answer-sources" open><summary>灯塔</summary>灯塔</details>
      <AnswerText selection={null} text={'灯**塔**、灯塔 [P99] 还有 `灯塔`。\n\n- 灯塔\n\n```ts\n灯塔 [P99]\n```'} />
      <button>灯塔</button>
    </article>
    <article data-turn-id="two"><div className="answer-text"><p>灯<button className="citation">灯塔</button>塔</p>
      <p>灯</p><p>塔</p><p>🚢 A.B a.b axb 🌊🌊</p></div></article>
  </>)
  const search = createConversationIndex()
  const turns = [{}, {}]
  const find = (query: string) => new Promise<ConversationMatches>((resolve) => search(container, turns, query, resolve))
  const hits = await find('灯塔')
  expect(hits.count).toBe(7)
  expect(hits.indexOf({ query: '灯塔', field: 'quote' })).toBe(0)
  expect(hits.indexOf({ query: '灯塔', field: 'question', turnId: 'one' })).toBe(1)
  expect(hits.indexOf({ query: '灯塔', field: 'answer', turnId: 'one' })).toBe(2)
  expect(hits.indexOf({ query: '灯塔', field: 'answer', turnId: 'two' })).toBe(-1)
  expect(hits.indexOf({ query: '灯塔', field: 'answer', turnId: 'gone' })).toBe(-1)
  expect(hits.range(0)?.startContainer.parentElement?.hasAttribute('data-search-quote')).toBe(true)
  expect(hits.range(1)?.startContainer.parentElement?.closest('.question-bubble')).toBeTruthy()
  expect(hits.range(2)?.endContainer.parentElement?.tagName).toBe('STRONG')
  expect(hits.range(6)?.startContainer.parentElement?.closest('pre')).toBeTruthy()
  expect(Array.from({ length: hits.count }, (_, index) => hits.range(index)?.toString())).toEqual(Array(7).fill('灯塔'))
  expect(hits.range(-1)).toBeUndefined()
  expect(hits.range(7)).toBeUndefined()
  expect((await find('[P99]')).count).toBe(1)
  const mixed = await find('a.b')
  expect(mixed.count).toBe(2)
  expect(mixed.range(0)?.toString()).toBe('A.B')
  expect(mixed.range(1)?.toString()).toBe('a.b')
  expect((await find('🌊')).range(1)?.toString()).toBe('🌊')
  expect((await find('')).count).toBe(0)
  expect((await find('海岸')).count).toBe(0)
})

it('uses the newest matching source excerpt in the right field and ignores removed matches', () => {
  const turns = [
    { id: 'first', question: '为什么？', answer: '这里提到 **ABC** 和海岸。' },
    { id: 'second', question: '继续', answer: '后来又提到 **ABC** 和海岸。' },
    { id: 'third', question: '提到 **ABC** 和海岸了吗？', answer: '另一段 ABC。' }
  ]
  const hit = { query: 'abc', field: 'answer' as const, excerpt: '…提到 **ABC** 和海岸…' }
  expect(recentConversationHit(turns, hit)).toEqual({ query: 'abc', field: 'answer', turnId: 'second' })
  expect(recentConversationHit(turns, { ...hit, field: 'question' })?.turnId).toBe('third')
  expect(recentConversationHit(turns.slice(-1), hit)).toBeUndefined()
})

it('keeps long archive matches visible without splitting emoji or changing the full answer', () => {
  const label = '🌊'.repeat(100) + 'Signal42' + '🚢'.repeat(100)
  const { container, rerender } = render(<MarkedExcerpt value={label} needle="signal42" />)
  expect(container.textContent).toBe('…' + '🌊'.repeat(8) + 'Signal42' + '🚢'.repeat(60) + '…')
  expect(container.querySelector('mark')?.textContent).toBe('Signal42')
  const text = '代码 `Signal42`\n\n```txt\n' + label + '\n```\n\n' + '灯塔'.repeat(20_000)
  rerender(<AnswerText text={text} selection={null} readOnly highlight="signal42" />)
  expect(container.querySelectorAll('code mark')).toHaveLength(2)
  expect(container.querySelector('pre code')?.textContent?.length).toBeLessThan(label.length)
  rerender(<AnswerText text={text} selection={null} readOnly highlight="灯塔" />)
  expect(container.querySelectorAll('mark').length).toBeGreaterThan(0)
  expect(container.querySelectorAll('mark').length).toBeLessThan(100)
  rerender(<AnswerText text={text} selection={null} />)
  expect(container.querySelector('pre code')?.textContent).toBe(label)
  expect(container.textContent).toContain('灯塔'.repeat(20_000))
})

it('cancels stale slices and reuses history when a streaming turn grows, even for a million hits', () => {
  vi.useFakeTimers()
  vi.spyOn(performance, 'now').mockImplementation((() => { let time = 0; return () => time += 7 })())
  const view = (answer: string) => <>
    <article data-turn-id="history"><div className="answer-text"><p>{'海'.repeat(1_000_000)}</p></div></article>
    <article data-turn-id="stream"><div className="answer-text"><p>{answer}</p></div></article>
  </>
  const { container, rerender } = render(view('海面'))
  const history = {}
  const search = createConversationIndex()
  const obsolete = vi.fn()
  const cancel = search(container, [history, {}], '海面', obsolete)
  cancel()
  const scanned = vi.spyOn(container.querySelector('article')!, 'querySelectorAll')
  const ranges = vi.spyOn(document, 'createRange')
  const done = vi.fn<(matches: ConversationMatches) => void>()
  search(container, [history, {}], '海', done)
  expect(done).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(obsolete).not.toHaveBeenCalled()
  expect(ranges).not.toHaveBeenCalled()
  expect(done.mock.calls[0][0].count).toBe(1_000_001)
  expect(done.mock.calls[0][0].range(999_999)?.startOffset).toBe(999_999)
  rerender(view('海面与海浪'))
  search(container, [history, {}], '海', done)
  vi.runAllTimers()
  expect(done.mock.calls[1][0].count).toBe(1_000_002)
  expect(done.mock.calls[1][0].range(1_000_001)?.toString()).toBe('海')
  expect(scanned).toHaveBeenCalledTimes(1)
  expect(container.querySelector('mark')).toBeNull()
})
