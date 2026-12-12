// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MAX_HISTORY_MESSAGE_LENGTH, type BookRecord, type BookSessionRecord, type LlmEvent, type ReaderApi } from '../../src/shared/contracts'
import { followupHistory } from '../../src/renderer/src/conversation-session'
import { useConversationRequests } from '../../src/renderer/src/use-conversation-requests'
import { useConversationSessions } from '../../src/renderer/src/use-conversation-sessions'
import { deferred } from './support/deferred'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function setup() {
  const book: BookRecord = { id: 'a', title: 'A', author: null, format: 'txt', sourceFormat: 'txt',
    originalName: 'a.txt', importedAt: '2026-01-01', lastOpenedAt: null, lastLocator: null, progress: 0 }
  const reading = { ...book, id: 'b', title: 'B' }
  const activeBookRef = { current: reading }
  const options = {
    books: [book, reading], activeBookRef, activeBookId: undefined, libraryReady: false, workspaceReady: false,
    personaSettings: { presets: [], defaultId: null }, webSearchEnabled: false, closingRef: { current: false },
    deletingBooksRef: { current: new Set<string>() }, deletingInsightsRef: { current: new Set<string>() }, onRestoreError: vi.fn()
  }
  let saved: BookSessionRecord | null = null
  let listener: (event: LlmEvent) => void
  const save = vi.fn<ReaderApi['saveBookSession']>(async input => {
    saved = { ...input, updatedAt: '2026-01-01' }
    return saved
  })
  const get = vi.fn<ReaderApi['getBookSession']>(async () => saved)
  const archive = vi.fn().mockResolvedValue(undefined)
  const cancel = vi.fn<ReaderApi['cancelLlm']>().mockResolvedValue(undefined)
  Object.defineProperty(window, 'readerApi', { configurable: true, value: {
    getBookSession: get, saveBookSession: save, updateInsightHistory: archive, getKnowledgeSettings: async () => ({ webSearch: { enabled: false } }),
    startLlm: async () => undefined, cancelLlm: cancel,
    onLlmEvent: (next: typeof listener) => { listener = next; return () => undefined }
  } })
  const reportProviderResult = vi.fn()
  const { result } = renderHook(() => {
    const sessions = useConversationSessions(options)
    const requests = useConversationRequests({ ...sessions, closingRef: options.closingRef, reportProviderResult })
    return { ...sessions, ...requests }
  })
  const tabId = 'live-a', requestId = 'request-a'
  const open = async () => act(async () => { result.current.focusConversationTab(result.current.ensureLiveTab(book)) })
  const tab = () => result.current.conversationTabsRef.current.find(item => item.id === tabId)
  const close = () => result.current.closeConversationTab(tabId)
  const start = (queued = false) => act(() => {
    result.current.updateConversationTab(tabId, item => ({ ...item, turns: [{
      id: crypto.randomUUID(), requestId, selection: null, action: 'ask', actionLabel: 'Ask', question: '问', answer: '', model: '', status: 'queued'
    }] }))
    if (!queued) result.current.enqueueConversationRequest(tabId, {
      requestId, bookId: book.id, scope: 'book', conversationId: tab()!.conversationId, action: 'ask', question: '问', history: []
    }, 1)
  })
  const delta = (text: string) => listener({ requestId, type: 'delta', delta: text })
  const complete = () => listener({ requestId, type: 'completed', model: 'model' })
  return { result, open, close, start, delta, complete, save, get, tab, cancel, archive, book, activeBookRef, requestId, tabId }
}

it('guards queued work even when called directly from an earlier render', async () => {
  const view = setup()
  await view.open()
  const close = view.result.current.closeConversationTab
  view.start(true)
  await act(async () => close(view.tabId))
  expect(view.tab()?.turns[0].status).toBe('queued')
  expect(view.save).not.toHaveBeenCalled()
})

it('blocks an early close, flushes the final buffered delta, waits for storage and restores on reopen', async () => {
  const view = setup()
  await view.open()
  view.start()
  const answer = '甲'.repeat(19_999) + '📚结尾'
  await act(async () => {
    view.delta(answer.slice(0, 10))
    view.delta(answer.slice(10))
    await view.close()
  })
  expect(view.result.current.hasConversationRequest(view.tabId)).toBe(true)
  expect(view.save).not.toHaveBeenCalled()
  const gate = deferred<void>()
  const persist = view.save.getMockImplementation()!
  view.save.mockImplementationOnce(async input => { await gate.promise; return persist(input) })
  let closing!: Promise<void>
  await act(async () => {
    view.complete()
    closing = view.close()
    await view.close()
  })
  expect(view.tab()?.turns[0]).toMatchObject({ answer, status: 'completed' })
  expect(view.save).toHaveBeenCalledTimes(1)
  expect(view.result.current.hasConversationRequest(view.tabId)).toBe(false)
  await act(async () => { gate.resolve(); await closing })
  expect(view.tab()).toBeUndefined()
  expect(view.cancel).not.toHaveBeenCalled()
  await view.open()
  expect(view.get).toHaveBeenCalledTimes(2)
  expect(view.tab()?.turns[0]).toMatchObject({ answer, status: 'completed' })
})

it('joins the in-flight archive write on completion and retains the tab until a failed write is retried', async () => {
  const view = setup()
  await view.open()
  act(() => view.result.current.updateConversationTab(view.tabId, tab => ({ ...tab, kind: 'archive', insightId: 'archive-a' })))
  view.start()
  await act(view.close)
  expect(view.tab()).toBeDefined()
  view.archive.mockRejectedValueOnce(new Error('disk full'))
  await act(async () => {
    view.delta('归档')
    view.delta('续问')
    view.complete()
    await view.close()
  })
  expect(view.archive).toHaveBeenCalledTimes(1)
  expect(view.result.current.archiveSaves.failed).toBe(true)
  expect(view.tab()?.turns[0].answer).toBe('归档续问')
  await act(view.close)
  expect(view.archive).toHaveBeenLastCalledWith(expect.objectContaining({
    id: 'archive-a', history: [{ role: 'user', content: '问' }, expect.objectContaining({ role: 'assistant', content: '归档续问' })]
  }))
  expect(view.tab()).toBeUndefined()
})

it('keeps stopped partial answers on failed close, rejects late events and retries without losing text', async () => {
  const view = setup()
  await view.open()
  view.start()
  const tail = '📚'.repeat(12_000)
  await act(async () => {
    view.delta('已收到')
    view.delta(tail)
    await view.result.current.cancelRequest(view.requestId)
    view.delta('迟到')
    view.complete()
    view.save.mockRejectedValueOnce(new Error('disk full'))
    await view.close()
  })
  expect(view.cancel).toHaveBeenCalledExactlyOnceWith(view.requestId)
  expect(view.tab()?.turns[0].status).toBe('error')
  expect(view.result.current.sessionSaves.failed).toBe(true)
  await act(view.close)
  expect(view.tab()).toBeUndefined()
  await view.open()
  expect(view.tab()?.turns[0]).toMatchObject({ status: 'error', answer: '已收到' + tail })
})

it('does not close the active book if the reader switched back during persistence', async () => {
  const view = setup()
  await view.open()
  view.start()
  await act(async () => {
    view.delta('结果')
    view.complete()
    const closing = view.close()
    view.activeBookRef.current = view.book
    await closing
  })
  expect(view.tab()?.turns[0].answer).toBe('结果')
  expect(view.result.current.changingSessions).toEqual([])
})

it('ignores an outstanding read after closing and reopening the same book', async () => {
  const view = setup()
  const first = deferred<BookSessionRecord | null>()
  const next = deferred<BookSessionRecord | null>()
  view.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise)
  await view.open()
  await act(view.close)
  await view.open()
  const record: BookSessionRecord = { bookId: 'a', conversationId: crypto.randomUUID(), scope: 'book', selection: null,
    draft: '新草稿', turns: [], updatedAt: '2026-01-01' }
  await act(async () => first.resolve({ ...record, draft: '过期读取' }))
  expect(view.result.current.loadedSessions.has('a')).toBe(false)
  await act(async () => next.resolve(record))
  expect(view.tab()?.draft).toBe('新草稿')
})

it('shortens only follow-up history and counts complete code points at the boundary', () => {
  const full = '📚' + '甲'.repeat(MAX_HISTORY_MESSAGE_LENGTH - 1)
  const turn = { question: '问', answer: full }
  expect(followupHistory([turn]).historyCandidateTruncated).toBe(false)
  const long = { ...turn, answer: '开头' + full }
  const { history, historyCandidateTruncated } = followupHistory([long])
  expect(historyCandidateTruncated).toBe(true)
  expect(history[1].content).toBe(full)
  expect(long.answer).toBe('开头' + full)
})
