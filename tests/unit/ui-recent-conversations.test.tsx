// @vitest-environment jsdom

import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { BookSessionSearchResult } from '../../src/shared/contracts'
import { RecentConversations } from '../../src/renderer/src/RecentConversations'
import { deferred } from './support/deferred'

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

function result(title: string): BookSessionSearchResult {
  return { hasMore: false, matches: [{
    bookId: 'book', bookTitle: '样本书', conversationId: title, scope: 'book', title,
    matchField: 'question', excerpt: title, updatedAt: '2026-10-01T00:00:00Z', turnCount: 1
  }] }
}

it('ignores late local search results after a query change or reopen', async () => {
  vi.useFakeTimers()
  const first = deferred<BookSessionSearchResult>()
  const second = deferred<BookSessionSearchResult>()
  const third = deferred<BookSessionSearchResult>()
  const searchRecentBookSessions = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise)
  const cancelLocalSearch = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('readerApi', { searchRecentBookSessions, cancelLocalSearch })
  render(<RecentConversations disabled={false} onRestore={vi.fn()} />)
  const trigger = screen.getByTestId('library-recent-conversations')
  fireEvent.click(trigger)
  const query = screen.getByTestId('recent-conversation-query')
  expect(document.activeElement).toBe(query)
  fireEvent.change(query, { target: { value: '旧查询' } })
  act(() => { vi.advanceTimersByTime(200) })
  fireEvent.change(query, { target: { value: '新查询' } })
  expect(cancelLocalSearch).toHaveBeenCalledExactlyOnceWith(searchRecentBookSessions.mock.calls[0][1])
  act(() => { vi.advanceTimersByTime(200) })
  await act(async () => { second.resolve(result('新查询')) })
  await act(async () => { first.resolve(result('旧查询')) })
  expect(screen.getByTestId('recent-conversation-result').textContent).toContain('新查询')
  expect(screen.queryByText('旧查询')).toBeNull()

  fireEvent.change(query, { target: { value: '关闭时仍在读取' } })
  act(() => { vi.advanceTimersByTime(200) })
  fireEvent.keyDown(query, { key: 'Escape' })
  expect(cancelLocalSearch).toHaveBeenCalledTimes(2)
  expect(cancelLocalSearch).toHaveBeenLastCalledWith(searchRecentBookSessions.mock.calls[2][1])
  expect(document.activeElement).toBe(trigger)
  fireEvent.click(trigger)
  await act(async () => { third.resolve(result('关闭时仍在读取')) })
  expect(screen.queryByTestId('recent-conversation-result')).toBeNull()
  expect((screen.getByTestId('recent-conversation-query') as HTMLInputElement).value).toBe('')
})

it('preserves neighbours on return using fresh excerpts and both book and conversation IDs', async () => {
  vi.useFakeTimers()
  const match = result('同名').matches[0]
  const matches = ['second', 'new', 'first', 'third'].map((bookId) => ({ ...match, bookId, excerpt: '新片段 ' + bookId }))
  const searchRecentBookSessions = vi.fn().mockResolvedValue({ matches, hasMore: false })
  vi.stubGlobal('readerApi', { searchRecentBookSessions })
  const saved = { id: 'second:同名', query: '片段', top: 60, recentOrder: ['first:同名', 'removed:同名', 'second:同名', 'third:同名'] }
  render(<RecentConversations disabled={false} onRestore={vi.fn()} resultReturn={{ saved, clear: vi.fn(), remember: vi.fn() }} />)
  fireEvent.click(screen.getByTestId('library-recent-conversations'))
  await act(async () => { vi.advanceTimersByTime(0) })
  const rows = () => screen.getAllByTestId('recent-conversation-result')
  expect(rows().map((row) => row.querySelector('.recent-conversation-excerpt')?.textContent))
    .toEqual(['first', 'second', 'third', 'new'].map((bookId) => expect.stringContaining('新片段 ' + bookId)))
  expect(rows().map((row) => row.classList.contains('is-returned'))).toEqual([false, true, false, false])
  fireEvent.change(screen.getByTestId('recent-conversation-query'), { target: { value: '新片段' } })
  await act(async () => { vi.advanceTimersByTime(200) })
  expect(rows()[0].textContent).toContain('新片段 second')
  expect(rows().every((row) => !row.classList.contains('is-returned'))).toBe(true)
})

it('rechecks the saved query once and never marks another conversation after a result disappears', async () => {
  vi.useFakeTimers()
  const searchRecentBookSessions = vi.fn().mockResolvedValue(result('另一条结果'))
  vi.stubGlobal('readerApi', { searchRecentBookSessions })
  const clear = vi.fn()
  const saved = { id: 'book:已删除', query: '结果', top: 45, recentOrder: ['book:已删除'] }
  const props = { disabled: false, onRestore: vi.fn(), resultReturn: { clear, saved, remember: vi.fn() } }
  const view = render(<RecentConversations {...props} />)
  const trigger = screen.getByTestId('library-recent-conversations')
  fireEvent.click(trigger)
  expect(clear).toHaveBeenCalledOnce()
  view.rerender(<RecentConversations {...props} resultReturn={{ ...props.resultReturn, saved: null }} />)
  await act(async () => { vi.advanceTimersByTime(200) })
  expect(searchRecentBookSessions).toHaveBeenCalledExactlyOnceWith('结果', expect.any(String))
  expect(screen.getByTestId('recent-conversation-result').classList.contains('is-returned')).toBe(false)
  fireEvent.keyDown(screen.getByTestId('recent-conversation-query'), { key: 'Escape' })
  fireEvent.click(trigger)
  expect((screen.getByTestId('recent-conversation-query') as HTMLInputElement).value).toBe('')
})

it('removes a stale search result when its saved conversation no longer exists', async () => {
  vi.useFakeTimers()
  const searchRecentBookSessions = vi.fn().mockResolvedValue(result('已经删除的记录'))
  const onRestore = vi.fn().mockResolvedValue('missing')
  vi.stubGlobal('readerApi', { searchRecentBookSessions })
  render(<RecentConversations disabled={false} onRestore={onRestore} />)
  fireEvent.click(screen.getByTestId('library-recent-conversations'))
  fireEvent.change(screen.getByTestId('recent-conversation-query'), { target: { value: '已经删除' } })
  await act(async () => { vi.advanceTimersByTime(200) })
  await act(async () => { fireEvent.click(screen.getByTestId('recent-conversation-result')) })
  expect(onRestore).toHaveBeenCalledExactlyOnceWith('book', '已经删除的记录', expect.any(AbortSignal), {
    hit: { query: '已经删除', field: 'question', excerpt: '已经删除的记录' },
    position: { query: '已经删除', id: 'book:已经删除的记录', top: 0, recentOrder: ['book:已经删除的记录'] }
  })
  expect(screen.queryByTestId('recent-conversation-result')).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain('不在最近保留的记录中')
  expect(screen.queryByText('最近保留的对话中没有匹配结果。')).toBeNull()
})

it('waits for input method composition to finish before searching recent conversations', async () => {
  vi.useFakeTimers()
  const searchRecentBookSessions = vi.fn().mockResolvedValue(result('中文'))
  vi.stubGlobal('readerApi', { searchRecentBookSessions })
  render(<RecentConversations disabled={false} onRestore={vi.fn()} />)
  fireEvent.click(screen.getByTestId('library-recent-conversations'))
  const query = screen.getByTestId('recent-conversation-query')
  fireEvent.compositionStart(query)
  fireEvent.change(query, { target: { value: 'zhong' } })
  fireEvent.keyDown(query, { key: 'Escape', isComposing: true })
  await act(async () => { vi.advanceTimersByTime(300) })
  expect(searchRecentBookSessions).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.change(query, { target: { value: '中文' } })
  fireEvent.compositionEnd(query, { data: '中文' })
  await act(async () => { vi.advanceTimersByTime(200) })
  expect(searchRecentBookSessions).toHaveBeenCalledExactlyOnceWith('中文', expect.any(String))
  expect(screen.getByTestId('recent-conversation-result').textContent).toContain('中文')
})

it('opens a book-title result without a conversation search term', async () => {
  vi.useFakeTimers()
  const record = result('书名命中')
  record.matches[0].matchField = 'book'
  const onRestore = vi.fn().mockResolvedValue('restored')
  vi.stubGlobal('readerApi', { searchRecentBookSessions: vi.fn().mockResolvedValue(record) })
  render(<RecentConversations disabled={false} onRestore={onRestore} />)
  fireEvent.click(screen.getByTestId('library-recent-conversations'))
  fireEvent.change(screen.getByTestId('recent-conversation-query'), { target: { value: '书名' } })
  await act(async () => { vi.advanceTimersByTime(200) })
  await act(async () => { fireEvent.click(screen.getByTestId('recent-conversation-result')) })
  expect(onRestore).toHaveBeenCalledExactlyOnceWith('book', '书名命中', expect.any(AbortSignal), {
    hit: undefined, position: { query: '书名', id: 'book:书名命中', top: 0, recentOrder: ['book:书名命中'] }
  })
})

it.each(['escape', 'restored'])('keeps the trigger usable after closing during restore via %s', async (via) => {
  vi.useFakeTimers()
  const pending = deferred<'restored'>()
  const onRestore = vi.fn<React.ComponentProps<typeof RecentConversations>['onRestore']>(() => pending.promise)
  vi.stubGlobal('readerApi', { searchRecentBookSessions: vi.fn().mockResolvedValue(result('目标')) })
  render(<RecentConversations disabled={false} onRestore={onRestore} />)
  const trigger = screen.getByTestId('library-recent-conversations') as HTMLButtonElement
  fireEvent.click(trigger)
  const query = screen.getByTestId('recent-conversation-query')
  fireEvent.change(query, { target: { value: '目标' } })
  await act(async () => { vi.advanceTimersByTime(200) })
  fireEvent.click(screen.getByTestId('recent-conversation-result'))
  expect(onRestore).toHaveBeenCalledOnce()
  if (via === 'escape') fireEvent.keyDown(query, { key: 'Escape' })
  else await act(async () => { pending.resolve('restored') })
  expect(onRestore.mock.calls[0][2].aborted).toBe(true)
  expect(trigger.disabled).toBe(false)
  expect(document.activeElement).toBe(trigger)
  fireEvent.click(trigger)
  if (via === 'escape') await act(async () => { pending.resolve('restored') })
  expect(document.activeElement).toBe(screen.getByTestId('recent-conversation-query'))
})
