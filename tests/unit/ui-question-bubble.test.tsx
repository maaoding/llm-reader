// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QuestionBubble } from '../../src/renderer/src/QuestionBubble'
import { AnswerScroll } from '../../src/renderer/src/AnswerScroll'
import { createConversationIndex, type ConversationMatches } from '../../src/renderer/src/conversation-search'
import { copy } from '../../src/shared/copy'

beforeEach(() => vi.stubGlobal('React', React))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('collapses fixed actions while preserving the complete custom prompt', () => {
  const prompt = '请保留公式并解释论证条件。'.repeat(30)
  const { container } = render(<QuestionBubble action="explain" label="我的解释" question={prompt} />)
  expect(container.querySelector('details')?.open).toBe(false)
  expect(container.querySelector('p')?.textContent).toBe(prompt)
  expect(container.querySelector('.question-bubble > span')?.textContent).toBe('我的解释')
})

it('shows free questions directly and recognizes exact default prompts in older archives', () => {
  const question = '请解释这个概念，尤其是它的适用条件。'.repeat(20)
  const { container, rerender } = render(<QuestionBubble action="ask" label="自由提问" question={question} />)
  expect(container.querySelector('details')).toBeNull()
  expect(container.querySelector('p')?.textContent).toBe(question)
  rerender(<QuestionBubble action="ask" label="已归档的回答" question={copy('assistant.questionExplain')} />)
  expect(container.querySelector('details')?.open).toBe(false)
})

it('opens matching prompts and closes only prompts opened by search', async () => {
  const target = document.createElement('div')
  const turns = [{ id: 'one', status: 'completed' as const, question: 'Check ABC 和引用' }]
  const { container } = render(<AnswerScroll className="assistant-scroll" turns={turns} search={{ session: 'single', target }}>
    <article data-turn-id="one"><QuestionBubble action="context" label="联系上下文" question="Check ABC 和引用" /></article>
  </AnswerScroll>)
  const prompt = container.querySelector('details')!
  const find = (value: string) => fireEvent.change(target.querySelector('input')!, { target: { value } })
  find('abc')
  await waitFor(() => expect(prompt.open).toBe(true))
  const hits = await new Promise<ConversationMatches>((resolve) => createConversationIndex()(container, turns, 'abc', resolve))
  expect(hits.range(0)?.toString()).toBe('ABC')
  find('')
  await waitFor(() => expect(prompt.open).toBe(false))
  prompt.open = true
  find('abc')
  await waitFor(() => expect(target.querySelector('small')?.textContent).toBe('1/1'))
  find('')
  expect(prompt.open).toBe(true)
})
