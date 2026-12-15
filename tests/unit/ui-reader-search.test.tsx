// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { BookRecord, PreparedDocumentSearch, ReaderApi, SemanticSearchResult } from '../../src/shared/contracts'
import { readerTitle, type ReaderAdapter, type ReaderSearchResult } from '../../src/renderer/src/readers'
import { ReaderSearchPanel } from '../../src/renderer/src/ReaderSearchPanel'
import { useReaderSearch } from '../../src/renderer/src/use-reader-search'
import { deferred } from './support/deferred'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function hit(excerpt: string): ReaderSearchResult {
  return { excerpt, anchor: `txtpos:${excerpt}`, chapterTitle: 'Chapter' }
}

function setup(format: 'txt' | 'pdf' = 'txt') {
  const search = vi.fn<ReaderAdapter['search']>().mockResolvedValue([])
  const searchBookDocument = vi.fn<ReaderApi['searchBookDocument']>().mockResolvedValue({ available: false, results: [] })
  const searchBookSemantically = vi.fn<ReaderApi['searchBookSemantically']>()
  const cancelSemanticSearch = vi.fn<ReaderApi['cancelSemanticSearch']>().mockResolvedValue(undefined)
  const cancelLocalSearch = vi.fn<ReaderApi['cancelLocalSearch']>().mockResolvedValue(undefined)
  Object.defineProperty(window, 'readerApi', { configurable: true, value: { searchBookDocument, searchBookSemantically, cancelSemanticSearch, cancelLocalSearch } })
  const adapterRef = { current: { format, search } as unknown as ReaderAdapter }
  const activeBookRef = { current: { id: 'book' } as BookRecord }
  const initialProps: { settingsVersion: number; visible?: boolean } = { settingsVersion: 0 }
  const view = renderHook(({ settingsVersion, visible = false }) =>
    useReaderSearch({ adapterRef, activeBookRef, visible, settingsVersion }), { initialProps })
  return { ...view, search, searchBookDocument, searchBookSemantically, cancelSemanticSearch, cancelLocalSearch, adapterRef, activeBookRef }
}

it('reuses unchanged search previews without freezing navigation, query highlighting or language', async () => {
  const view = setup()
  const excerpt = vi.fn(() => '甲与乙')
  view.search.mockResolvedValue([{
    ...hit('sample'), get excerpt() { return excerpt() },
    chapterTitleCopy: { key: 'knowledge.pdfPage', page: 7 }
  }])
  await act(async () => view.result.current.runSearch('甲'))
  const previous = vi.fn(), next = vi.fn()
  const panel = render(<ReaderSearchPanel search={view.result.current} onNavigate={previous} uiLanguage="zh" />)
  const button = panel.getByTestId('reader-search-result')
  expect(button.querySelector('mark')?.textContent).toBe('甲')
  expect(button.textContent).toContain('第 7 页')
  button.focus()
  excerpt.mockClear()
  panel.rerender(<ReaderSearchPanel search={{ ...view.result.current, activeIndex: 0 }} onNavigate={next} uiLanguage="zh" />)
  expect(excerpt).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(button)
  expect(button.getAttribute('aria-current')).toBe('true')
  fireEvent.click(button)
  expect(next).toHaveBeenCalledExactlyOnceWith(0)
  expect(previous).not.toHaveBeenCalled()
  await act(async () => view.result.current.runSearch('乙'))
  panel.rerender(<ReaderSearchPanel search={view.result.current} onNavigate={next} uiLanguage="zh" />)
  expect(button.querySelector('mark')?.textContent).toBe('乙')
  panel.rerender(<ReaderSearchPanel search={view.result.current} onNavigate={next} uiLanguage="en" />)
  expect(button.textContent).toContain('Page 7')
  const replacement = { ...hit('sample'), excerpt: '新的乙段落' }
  panel.rerender(<ReaderSearchPanel search={{ ...view.result.current, searchResults: [replacement] }}
    onNavigate={next} uiLanguage="en" />)
  expect(button.textContent).toContain('新的乙段落')
})

it('steps through the original result order, keeping the last successful position on failure', async () => {
  const view = setup()
  const hits = [hit('first'), { ...hit('second'), anchor: hit('first').anchor }]
  view.search.mockResolvedValue(hits)
  view.rerender({ settingsVersion: 0, visible: true })
  await act(async () => view.result.current.runSearch('query'))
  const jump = vi.fn(async () => true)
  await act(async () => { expect(await view.result.current.navigateResult(1, jump)).toBe(true) })
  view.rerender({ settingsVersion: 0, visible: false })
  expect(jump).toHaveBeenCalledWith(hits[1], expect.any(Function))
  expect(view.result.current.activeIndex).toBe(1)
  await act(async () => {
    expect(await view.result.current.navigateResult(2, jump)).toBe(false)
    expect(await view.result.current.navigateResult(0, async () => false)).toBe(false)
  })
  expect(view.result.current.activeIndex).toBe(1)
  await act(async () => { expect(await view.result.current.navigateResult(0, jump)).toBe(true) })
  expect(view.result.current.activeIndex).toBe(0)
  act(() => view.result.current.dismissResult())
  expect(view.result.current).toMatchObject({ activeIndex: null, searchResults: hits, executedSearchQuery: 'query' })
  expect(view.search).toHaveBeenCalledTimes(1)
  expect(jump).toHaveBeenCalledTimes(2)
})

it.each(['edit', 'dismiss', 'book', 'adapter'])('ignores a late navigation after %s', async (action) => {
  const view = setup()
  view.search.mockResolvedValue([hit('first')])
  await act(async () => view.result.current.runSearch('query'))
  const pending = deferred<boolean>()
  let task!: Promise<boolean>
  let isCurrent!: () => boolean
  act(() => {
    task = view.result.current.navigateResult(0, (_, current) => {
      isCurrent = current
      return pending.promise
    })
  })
  expect(view.result.current.navigating).toBe(true)
  expect(isCurrent()).toBe(true)
  act(() => {
    if (action === 'edit') view.result.current.setSearchQuery('another')
    if (action === 'dismiss') view.result.current.dismissResult()
    if (action === 'book') view.activeBookRef.current = { id: 'other' } as BookRecord
    if (action === 'adapter') view.adapterRef.current = { ...view.adapterRef.current }
  })
  expect(isCurrent()).toBe(false)
  await act(async () => { pending.resolve(true); expect(await task).toBe(false) })
  expect(view.result.current).toMatchObject({ activeIndex: null, navigating: false })
})

it('keeps the newest query when an earlier search finishes later', async () => {
  const view = setup()
  const old = deferred<ReadonlyArray<ReaderSearchResult>>()
  view.search.mockReturnValueOnce(old.promise).mockResolvedValueOnce([hit('new')])
  let previous!: Promise<void>
  act(() => { previous = view.result.current.runSearch('old') })
  await act(async () => view.result.current.runSearch(' new '))
  expect(view.search.mock.calls[0][1]?.aborted).toBe(true)
  expect(view.search.mock.calls[1][1]?.aborted).toBe(false)
  await act(async () => { old.resolve([hit('old')]); await previous })
  expect(view.result.current.searchResults).toEqual([hit('new')])
  expect(view.result.current.executedSearchQuery).toBe('new')
})

it.each(['cancel', 'edit', 'mode', 'hide', 'unmount'])('propagates %s to the active local scan', async (action) => {
  const view = setup()
  view.rerender({ settingsVersion: 0, visible: true })
  const pending = deferred<ReadonlyArray<ReaderSearchResult>>()
  view.search.mockReturnValueOnce(pending.promise)
  let task!: Promise<void>
  act(() => { task = view.result.current.runSearch('旧查询') })
  if (action === 'hide') view.rerender({ settingsVersion: 0 })
  else if (action === 'unmount') view.unmount()
  else act(() => {
    if (action === 'cancel') view.result.current.cancelSearch()
    if (action === 'edit') view.result.current.setSearchQuery('新查询')
    if (action === 'mode') view.result.current.setSearchMode('semantic')
  })
  expect(view.search.mock.calls[0][1]?.aborted).toBe(true)
  await act(async () => { pending.resolve([hit('迟到')]); await task })
  expect(view.result.current.searchResults).toEqual([])
})

it('invalidates in-flight results when the reading mode changes while preserving the query', async () => {
  const view = setup()
  const pending = deferred<ReadonlyArray<ReaderSearchResult>>()
  view.search.mockReturnValueOnce(pending.promise)
  let search!: Promise<void>
  act(() => { view.result.current.setSearchQuery('query'); search = view.result.current.runSearch('query') })
  act(() => view.result.current.resetSearch(true))
  await act(async () => { pending.resolve([hit('obsolete anchor')]); await search })
  expect(view.result.current.searchQuery).toBe('query')
  expect(view.result.current.searchState).toBe('idle')
  expect(view.result.current.executedSearchQuery).toBe('')
  expect(view.result.current.searchResults).toEqual([])
})

it('does not search a replaced PDF adapter when an unavailable prepared index arrives late', async () => {
  const view = setup('pdf')
  const prepared = deferred<PreparedDocumentSearch>()
  view.searchBookDocument.mockReturnValueOnce(prepared.promise)
  let search!: Promise<void>
  act(() => { search = view.result.current.runSearch('query') })
  act(() => {
    view.result.current.resetSearch()
    view.activeBookRef.current = { id: 'other' } as BookRecord
    view.adapterRef.current = { format: 'txt', search: vi.fn() } as unknown as ReaderAdapter
  })
  await act(async () => { prepared.resolve({ available: false, results: [] }); await search })
  const id = view.searchBookDocument.mock.calls[0][0].requestId
  expect(id).toEqual(expect.any(String))
  expect(view.cancelLocalSearch).toHaveBeenCalledExactlyOnceWith(id)
  expect(view.search).not.toHaveBeenCalled()
  expect(view.result.current.searchState).toBe('idle')
})

it('uses prepared PDF results and falls back to adapter search only when unavailable', async () => {
  const view = setup('pdf')
  const prepared = { excerpt: 'prepared', anchor: 'pdfpos:7:0', chapterTitle: '第 7 页' }
  view.searchBookDocument.mockResolvedValueOnce({ available: true, results: [prepared] })
  await act(async () => view.result.current.runSearch('prepared'))
  const [result] = view.result.current.searchResults
  expect(result).toMatchObject(prepared)
  expect(readerTitle(result.chapterTitleCopy ?? result.chapterTitle, 'en')).toBe('Page 7')
  expect(view.search).not.toHaveBeenCalled()
  view.search.mockResolvedValueOnce([hit('native')])
  await act(async () => view.result.current.runSearch('native'))
  expect(view.search).toHaveBeenCalledExactlyOnceWith('native', expect.any(AbortSignal))
  expect(view.cancelLocalSearch).not.toHaveBeenCalled()
  expect(view.result.current.searchResults).toEqual([hit('native')])
})

it('keeps validation errors when a previous search rejects and accepts Unicode within the character limit', async () => {
  const view = setup()
  const previous = deferred<ReadonlyArray<ReaderSearchResult>>()
  view.search.mockReturnValueOnce(previous.promise)
  let search!: Promise<void>
  act(() => { search = view.result.current.runSearch('old') })
  await act(async () => view.result.current.runSearch('😀'.repeat(101)))
  const error = view.result.current.searchError
  await act(async () => { previous.reject(new Error('Late failure')); await search })
  expect(view.result.current.searchState).toBe('error')
  expect(view.result.current.searchError).toBe(error)
  await act(async () => view.result.current.runSearch('😀'.repeat(100)))
  expect(view.search).toHaveBeenCalledTimes(2)
  expect(view.result.current.searchState).toBe('ready')
})

it('navigates semantic hits in service rank order without sending the query again', async () => {
  const view = setup()
  const ranked = [hit('9'), hit('2')]
  view.searchBookSemantically.mockResolvedValueOnce({ status: 'ready', results: ranked })
  act(() => view.result.current.setSearchMode('semantic'))
  await act(async () => view.result.current.runSearch('同义问题'))
  const jump = vi.fn(async () => true)
  for (const index of [0, 1, 0]) {
    await act(async () => { expect(await view.result.current.navigateResult(index, jump)).toBe(true) })
    expect(jump).toHaveBeenLastCalledWith(ranked[index], expect.any(Function))
  }
  expect(view.searchBookSemantically).toHaveBeenCalledTimes(1)
  expect(view.search).not.toHaveBeenCalled()
})

it('sends semantic queries on submission and preserves the fallback reason with an empty full-text result', async () => {
  const view = setup()
  act(() => { view.result.current.setSearchMode('semantic'); view.result.current.setSearchQuery('同义问题') })
  expect(view.searchBookSemantically).not.toHaveBeenCalled()
  view.searchBookSemantically.mockResolvedValueOnce({ status: 'fallback', reason: 'timeout' })
  await act(async () => view.result.current.runSearch(view.result.current.searchQuery))
  expect(view.searchBookSemantically).toHaveBeenCalledExactlyOnceWith({ bookId: 'book', query: '同义问题', requestId: expect.any(String) })
  expect(view.search).toHaveBeenCalledExactlyOnceWith('同义问题', expect.any(AbortSignal))
  expect(view.result.current).toMatchObject({ resultMode: 'text', fallbackReason: 'timeout', searchResults: [], searchState: 'ready' })
})

it.each(['edit', 'settings', 'cancel', 'switch'] as const)('cancels semantic lookup on %s and ignores late results', async (action) => {
  const view = setup()
  const pending = deferred<SemanticSearchResult>()
  view.searchBookSemantically.mockReturnValueOnce(pending.promise)
  act(() => view.result.current.setSearchMode('semantic'))
  let task!: Promise<void>
  act(() => { task = view.result.current.runSearch('上一条') })
  const [{ requestId }] = view.searchBookSemantically.mock.calls[0]
  if (action === 'settings') view.rerender({ settingsVersion: 1 })
  else act(() => {
    if (action === 'edit') view.result.current.setSearchQuery('下一条')
    if (action === 'cancel') view.result.current.cancelSearch()
    if (action === 'switch') {
      view.activeBookRef.current = { id: 'another' } as BookRecord
      view.result.current.resetSearch()
    }
  })
  await act(async () => { pending.resolve({ status: 'fallback', reason: 'timeout' }); await task })
  expect(view.cancelSemanticSearch).toHaveBeenCalledExactlyOnceWith(requestId)
  expect(view.search).not.toHaveBeenCalled()
  expect(view.result.current).toMatchObject({ searchResults: [], searchState: 'idle', fallbackReason: null })
})
