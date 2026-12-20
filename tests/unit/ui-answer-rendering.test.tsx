// @vitest-environment jsdom

import React, { createRef, type ComponentProps } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BookRecord, ContextSnapshot, ProviderSettings, WorkbenchRecord } from '../../src/shared/contracts'
import { copyIn, setCopyLanguage } from '../../src/shared/copy'
import { ConversationPane } from '../../src/renderer/src/ConversationPane'
import { AnswerScroll } from '../../src/renderer/src/AnswerScroll'
import WorkbenchesView from '../../src/renderer/src/WorkbenchesView'
import type { ConversationTurn } from '../../src/renderer/src/conversation-session'

const { answerRenders } = vi.hoisted(() => ({ answerRenders: vi.fn() }))
vi.mock('../../src/renderer/src/AnswerText', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/renderer/src/AnswerText')>()
  return { ...actual, AnswerText: (props: ComponentProps<typeof actual.AnswerText>) => {
    answerRenders(props.text)
    return <actual.AnswerText {...props} />
  } }
})
vi.mock('../../src/renderer/src/BookCover', () => ({ BookCover: () => null }))

const provider: ProviderSettings = { baseUrl: 'https://synthetic.invalid/v1', model: 'mock', hasApiKey: true, compatibility: 'auto' }
const books: BookRecord[] = ['first', 'second'].map((id) => ({
  id, title: id, author: null, format: 'txt', sourceFormat: 'txt', originalName: `${id}.txt`,
  importedAt: '', lastOpenedAt: null, lastLocator: null, progress: 0
}))
function context(bookId = 'first', read = () => '历史证据'): ContextSnapshot {
  return { scope: 'book', bookId, selection: null, background: '', coverage: { covered: 0, total: 1 },
    passages: [{ id: 'P1', anchor: 'txt:0:6', chapterTitle: '第一章', bookId, get text() { return read() } }] }
}
function turn(index: number, evidence = context()): ConversationTurn {
  return { id: String(index), requestId: String(index), selection: null, context: evidence, action: 'ask', actionLabel: '提问',
    question: `问题 ${index}`, answer: `历史回答 ${index} [P1] [P99]`, model: 'mock', status: 'completed' }
}
function toggleDetails(details: Element, open: boolean): void {
  const element = details as HTMLDetailsElement
  element.open = open
  fireEvent(details, new Event('toggle'))
}
function singleProps(turns: ConversationTurn[]): ComponentProps<typeof ConversationPane> {
  return { turns, scope: 'book', conversationSelection: null, provider, activeRequestId: null, draft: '', canAsk: true,
    followupRef: createRef<HTMLTextAreaElement>(), onDraftChange: vi.fn(), onNavigate: vi.fn(), onCancel: vi.fn(), onSubmit: vi.fn() }
}
function workbenchProps(turns: ConversationTurn[]): ComponentProps<typeof WorkbenchesView> {
  const record: WorkbenchRecord = { id: 'workbench', name: '工作台', bookIds: books.map((book) => book.id), draft: '',
    turns: turns.map((item) => ({ ...item, bookIds: ['first'] })), webSearch: 'off', persona: null, createdAt: '', updatedAt: '' }
  return {
    books, provider, states: {}, personas: { presets: [], defaultId: null }, webSearchEnabled: false,
    coverCache: {} as ComponentProps<typeof WorkbenchesView>['coverCache'], refresh: vi.fn(async () => undefined), settingsVersion: 0,
    onPrepare: vi.fn(), onNavigate: vi.fn(), onConfigure: vi.fn(), onSavePersonaAs: vi.fn(), onArchiveViewChange: vi.fn(),
    controller: { records: [record], summaries: [], selectedId: record.id, active: record, activate: vi.fn(), create: vi.fn(), branch: vi.fn(), remove: vi.fn(),
      update: vi.fn(), submit: vi.fn(), cancel: vi.fn(), flush: vi.fn(), beforeClose: vi.fn(), resumeAfterClose: vi.fn(),
      retrySaves: vi.fn(), loading: false, loadError: '', retryLoad: vi.fn(), errors: {}, dirty: [] }
  }
}

beforeEach(() => { answerRenders.mockClear(); setCopyLanguage('zh') })
afterEach(() => { cleanup(); setCopyLanguage('zh') })

it.each(['single', 'workbench'])('pauses follow beyond 60px in %s and resumes on jump, scroll or submit', (surface) => {
  const renderTurns = (...turns: ConversationTurn[]) => surface === 'single'
    ? <ConversationPane {...singleProps(turns)} />
    : <WorkbenchesView {...workbenchProps(turns)} />
  const stream = { ...turn(1), status: 'streaming' as const }
  const view = render(renderTurns(stream))
  const list = view.container.querySelector<HTMLElement>('.assistant-scroll, .workbench-turns')!
  Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { value: 1000 } })
  const scroll = (value: number) => { list.scrollTop = value; fireEvent.scroll(list) }
  const jump = () => screen.getByTestId('jump-to-latest')
  scroll(639)
  view.rerender(renderTurns({ ...stream, answer: '继续生成' }))
  expect(jump().textContent).toBe('有新内容')
  expect(list.scrollTop).toBe(639)
  view.rerender(renderTurns(turn(1)))
  expect(list.scrollTop).toBe(639)
  expect(jump().textContent).toBe('回到最新')
  fireEvent.click(jump())
  expect(list.scrollTop).toBe(1000)
  expect(screen.queryByTestId('jump-to-latest')).toBeNull()
  scroll(0)
  scroll(640)
  view.rerender(renderTurns(turn(1)))
  expect(list.scrollTop).toBe(1000)
  scroll(0)
  view.rerender(renderTurns(turn(1), { ...turn(2), status: 'queued' }))
  expect(list.scrollTop).toBe(1000)
  expect(screen.queryByTestId('jump-to-latest')).toBeNull()
})

it('locates a delayed first match once and leaves subsequent scrolling to the reader', async () => {
  const search = { session: 'single', target: document.createElement('div') }
  const pane = (answer: string) => <ConversationPane
    {...singleProps([{ ...turn(1), answer, status: 'streaming' }])} search={search} />
  const view = render(pane('海上'))
  const input = search.target.querySelector('input')!
  fireEvent.change(input, { target: { value: '航线' } })
  await waitFor(() => expect(search.target.querySelector('small')?.textContent).toBe('未找到'))
  const list = view.container.querySelector<HTMLElement>('.assistant-scroll')!
  Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { value: 1000 } })
  list.scrollTop = 500
  fireEvent.scroll(list)
  view.rerender(pane('海上航线'))
  await waitFor(() => expect(search.target.querySelector('small')?.textContent).toBe('1/1'))
  expect(list.scrollTop).toBeLessThan(500)
  list.scrollTop = 260
  fireEvent.scroll(list)
  view.rerender(pane('海上航线的变化'))
  expect(list.scrollTop).toBe(260)
  fireEvent.change(input, { target: { value: '变化' } })
  await waitFor(() => expect(list.scrollTop).toBeLessThan(260))
})

it('keeps an explicit outline jump above an incoming first search hit and respects the draft', async () => {
  const search = { session: 'single', target: document.createElement('div') }
  const first: ConversationTurn = { ...turn(1), action: 'explain', actionLabel: '理清思路', question: '很长的固定提示词' }
  const pane = (answer: string) => <ConversationPane {...singleProps([first, { ...turn(2), answer, status: 'streaming' }])}
    draft="草稿" search={search} />
  const view = render(pane('海上'))
  const input = search.target.querySelector('input')!
  fireEvent.change(input, { target: { value: '新航线' } })
  await waitFor(() => expect(search.target.querySelector('small')?.textContent).toBe('未找到'))
  const list = view.container.querySelector<HTMLElement>('.assistant-scroll')!
  Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { value: 1600 } })
  list.scrollTop = 1300
  fireEvent.scroll(list)
  const card = list.querySelector<HTMLElement>('[data-turn-id="1"]')!
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({ top: -1000 } as DOMRect)
  vi.spyOn(card.querySelector('.answer-card')!, 'getBoundingClientRect').mockReturnValue({ top: -940 } as DOMRect)
  fireEvent.click(search.target.querySelector('[data-testid="conversation-outline-open"]')!)
  const items = search.target.querySelectorAll('nav button')
  expect(items[0].textContent).toContain('理清思路')
  expect(items[0].textContent).not.toContain(first.question)
  expect(items[1].getAttribute('aria-current')).toBe('location')
  fireEvent.click(items[0])
  expect(list.scrollTop).toBe(284)
  view.rerender(pane('海上的新航线'))
  await waitFor(() => expect(search.target.querySelector('small')?.textContent).toBe('1/1'))
  expect(list.scrollTop).toBe(284)
  expect(screen.getByTestId('jump-to-latest').textContent).toBe('有新内容')
  expect(view.container.querySelector('textarea')?.value).toBe('草稿')
  view.rerender(<ConversationPane {...singleProps([first])} search={search} />)
  expect(search.target.querySelector('[data-testid="conversation-outline-open"]')).toBeNull()
})

it('prioritizes a returned citation over search and subsequent streaming, even when initially near the bottom', async () => {
  const target = document.createElement('div')
  const search = { session: 'same', target }
  const initial = { session: 'same', anchor: 'citation' as const, ordinal: 0, turnId: 'one', sourceOpen: false,
    top: 0, query: '海', index: 1, expanded: true }
  const pane = (answer: string) => <AnswerScroll search={search} initial={initial} className="assistant-scroll"
    turns={[{ id: 'one', status: 'streaming', question: '海景' }]}>
    <article data-turn-id="one"><div className="answer-text"><p>{answer}<button className="citation-valid">来源</button></p></div></article>
  </AnswerScroll>
  const view = render(pane('海浪与海风'))
  await waitFor(() => expect(target.querySelector('small')?.textContent).toBe('2/2'))
  const list = view.container.querySelector<HTMLElement>('.assistant-scroll')!
  let height = 320
  Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { get: () => height } })
  fireEvent.scroll(list)
  expect(screen.queryByTestId('jump-to-latest')).toBeNull()
  height = 1200
  view.rerender(pane('海浪与海风，还有海鸟。'))
  await waitFor(() => expect(target.querySelector('small')?.textContent).toBe('2/3'))
  expect(list.scrollTop).toBe(0)
  fireEvent.click(screen.getByTestId('jump-to-latest'))
  expect(list.scrollTop).toBe(1200)
})

it('keeps 20 historical single-book answers and current sources idle while text and drafts change', () => {
  const read = vi.fn(() => '活动证据')
  const history = Array.from({ length: 20 }, (_, index) => turn(index))
  const active = { ...turn(20, context('first', read)), status: 'streaming' as const, answer: '活动回答 0 [P1]' }
  const props = singleProps([...history, active])
  const view = render(<ConversationPane {...props} />)
  answerRenders.mockClear(); read.mockClear()
  for (let index = 1; index <= 10; index++) {
    view.rerender(<ConversationPane {...props} turns={[...history, { ...active, answer: `活动回答 ${index} [P1]` }]} draft={`草稿 ${index}`} />)
  }
  expect(answerRenders.mock.calls.map(([text]) => text)).toEqual(Array.from({ length: 10 }, (_, index) => `活动回答 ${index + 1} [P1]`))
  expect(read).not.toHaveBeenCalled()
  expect(screen.getByTestId('answer-current').textContent).toContain('活动回答 10')
})

it('refreshes single-book navigation, search, language and replaced evidence without stale callbacks', async () => {
  const props = singleProps([turn(1)])
  const view = render(<ConversationPane {...props} />)
  const latestNavigate = vi.fn()
  const search = { session: 'single', target: document.createElement('div') }
  view.rerender(<ConversationPane {...props} onNavigate={latestNavigate} search={search} />)
  fireEvent.change(search.target.querySelector('input')!, { target: { value: '历史回答' } })
  await waitFor(() => expect(search.target.querySelector('small')?.textContent).toBe('1/1'))
  fireEvent.click(screen.getByTestId('citation-valid'))
  fireEvent.click(screen.getByTestId('source-preview-jump'))
  expect(latestNavigate).toHaveBeenLastCalledWith('txt:0:6', '第一章')
  expect(props.onNavigate).not.toHaveBeenCalled()
  setCopyLanguage('en')
  view.rerender(<ConversationPane {...props} onNavigate={latestNavigate} search={search} />)
  expect(screen.getByTestId('citation-unverified').textContent).toBe(copyIn('en', 'assistant.citationUnverified'))
  const changed = context('first', () => '替换后的证据')
  changed.passages[0].anchor = 'txt:10:16'
  view.rerender(<ConversationPane {...props} turns={[{ ...props.turns[0], context: changed }]} onNavigate={latestNavigate} />)
  fireEvent.click(screen.getByTestId('citation-valid'))
  fireEvent.click(screen.getByTestId('source-preview-jump'))
  expect(latestNavigate).toHaveBeenLastCalledWith('txt:10:16', '第一章')
  expect(screen.getByTestId('citation-valid').textContent).toContain('替换后的证据')
})

it('keeps 20 historical workbench answers and current sources idle during streaming', () => {
  const read = vi.fn(() => '活动证据')
  const props = workbenchProps([...Array.from({ length: 20 }, (_, index) => turn(index)), turn(20, context('first', read))])
  const record = props.controller.active!
  const history = record.turns.slice(0, -1)
  const active = { ...record.turns.at(-1)!, status: 'streaming' as const }
  const view = render(<WorkbenchesView {...props} />)
  answerRenders.mockClear(); read.mockClear()
  for (let index = 1; index <= 10; index++) {
    view.rerender(<WorkbenchesView {...props} controller={{ ...props.controller,
      active: { ...record, draft: `草稿 ${index}`, turns: [...history, { ...active, answer: `活动回答 ${index} [P1]` }] } }} />)
  }
  expect(answerRenders.mock.calls.map(([text]) => text)).toEqual(Array.from({ length: 10 }, (_, index) => `活动回答 ${index + 1} [P1]`))
  expect(read).not.toHaveBeenCalled()
})

it('refreshes workbench book identities, deleted sources, language and the latest navigation callback', () => {
  const evidence = context()
  evidence.scope = 'books'
  evidence.books = books.map(({ id, title }) => ({ id, title }))
  evidence.passages.push({ ...evidence.passages[0], id: 'P2', bookId: 'second', bookTitle: 'second', text: '第二本证据' })
  const props = workbenchProps([{ ...turn(1, evidence), answer: '对照 [P1] [P2] [P99]' }])
  const view = render(<WorkbenchesView {...props} />)
  const latestNavigate = vi.fn()
  view.rerender(<WorkbenchesView {...props} onNavigate={latestNavigate} />)
  fireEvent.click(screen.getAllByTestId('citation-valid')[1])
  fireEvent.click(screen.getByTestId('source-preview-jump'))
  expect(latestNavigate).toHaveBeenLastCalledWith('second', 'txt:0:6', '第一章')
  expect(props.onNavigate).not.toHaveBeenCalled()
  const remainingBooks = [books[0]]
  view.rerender(<WorkbenchesView {...props} onNavigate={latestNavigate} books={remainingBooks} />)
  expect(screen.getAllByTestId('citation-valid')).toHaveLength(2)
  toggleDetails(view.container.querySelector('details.answer-sources')!, true)
  fireEvent.click(screen.getAllByTestId('source-preview-trigger')[1])
  expect(screen.getByTestId('source-preview-text').textContent).toBe('第二本证据')
  expect(screen.queryByTestId('source-preview-jump')).toBeNull()
  setCopyLanguage('en')
  view.rerender(<WorkbenchesView {...props} onNavigate={latestNavigate} books={remainingBooks} />)
  expect(screen.getByTestId('citation-unverified').textContent).toBe(copyIn('en', 'assistant.citationUnverified'))
  expect(view.container.textContent).toContain(copyIn('en', 'workbench.deletedBook'))
  expect(view.container.textContent).toContain(copyIn('en', 'workbench.missingSource'))

  setCopyLanguage('zh')
  const parent = props.controller.active!
  const branch: WorkbenchRecord = {
    ...parent, id: 'branch', bookIds: ['first'], branch: { at: 1, question: parent.turns[0].question, inherited: 1 },
    turns: [{ ...parent.turns[0], bookIds: ['first', 'second'] }]
  }
  view.rerender(<WorkbenchesView {...props} key={branch.id} books={remainingBooks}
    controller={{ ...props.controller, records: [branch], active: branch, selectedId: branch.id }} />)
  expect(view.container.textContent).toContain('还可提问 200 轮')
  fireEvent.click(screen.getAllByTestId('citation-valid')[1])
  expect(screen.getByTestId('source-preview-text').textContent).toBe('第二本证据')
  expect(screen.queryByTestId('source-preview-jump')).toBeNull()
  expect(props.onNavigate).not.toHaveBeenCalled()
})

it.each(['single', 'workbench'])('does not read uncited %s sources until their details are expanded', (kind) => {
  const read = vi.fn(() => '未引用的原文')
  const evidence = context()
  evidence.passages.push({ id: 'P2', anchor: 'txt:10:20', get text() { return read() } })
  const turns = [turn(1, evidence)]
  const view = kind === 'single' ? render(<ConversationPane {...singleProps(turns)} />) : render(<WorkbenchesView {...workbenchProps(turns)} />)
  expect(read).not.toHaveBeenCalled()
  expect(view.container.querySelector('.answer-source-item')).toBeNull()
  toggleDetails(view.container.querySelector('details.answer-sources')!, true)
  expect(read).toHaveBeenCalledOnce()
  expect(view.container.querySelectorAll('.answer-source-item')).toHaveLength(2)
})

it('does not filter or mount a closed workbench picker and restores its query when reopened', () => {
  const readAuthor = vi.fn(() => 'writer')
  const extra: BookRecord[] = Array.from({ length: 150 }, (_, index) => ({ ...books[0], id: `extra-${index}`, title: `extra-${index}`, get author() { return readAuthor() } }))
  const props = { ...workbenchProps([]), books: [...books, ...extra] }
  const view = render(<WorkbenchesView {...props} />)
  const details = view.container.querySelector('.workbench-book-selection')!
  expect(readAuthor).not.toHaveBeenCalled()
  expect(view.container.querySelector('.workbench-book-picker')).toBeNull()
  toggleDetails(details, true)
  expect(view.container.querySelectorAll('.workbench-book-picker label')).toHaveLength(100)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'extra-149' } })
  expect(view.container.querySelectorAll('.workbench-book-picker label')).toHaveLength(1)
  toggleDetails(details, false)
  readAuthor.mockClear()
  view.rerender(<WorkbenchesView {...props} controller={{ ...props.controller, active: { ...props.controller.active!, draft: 'new draft' } }} />)
  expect(readAuthor).not.toHaveBeenCalled()
  expect(view.container.querySelector('.workbench-book-picker')).toBeNull()
  toggleDetails(details, true)
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('extra-149')
  expect(view.container.querySelectorAll('.workbench-book-picker label')).toHaveLength(1)
})
