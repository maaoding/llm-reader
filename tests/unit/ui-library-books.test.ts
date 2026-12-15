// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { BookRecord } from '../../src/shared/contracts'
import { useLibraryBooks } from '../../src/renderer/src/use-library-books'

function book(title: string, day: number, author: string | null = null): BookRecord {
  return {
    id: String(day), get title() { return title }, get author() { return author },
    format: 'txt', sourceFormat: 'txt', originalName: title + '.txt',
    get importedAt() { return `2026-02-0${day}T00:00:00.000Z` },
    lastOpenedAt: null, lastLocator: null, progress: 0
  }
}

it('keeps recent order, stable ties and the last opened book independent of the search results', () => {
  const first = book('海岸 [A].+😀', 1)
  const latest = { ...book('另一册', 2), lastOpenedAt: '2026-02-06T00:00:00.000Z' }
  const other = { ...book('山林', 3, '海岸 [a].+😀'), importedAt: first.importedAt }
  const newest = book('海岸', 7, '[a].+😀')
  const books = Object.freeze([first, latest, other, newest])
  const { result, rerender } = renderHook((query: string) => useLibraryBooks(books, query, true), { initialProps: '   ' })
  expect(result.current.filteredBooks).toEqual([newest, latest, first, other])
  rerender('  海岸 [a].+😀 ')
  expect(result.current.filteredBooks).toEqual([first, other])
  expect(result.current.resumeBook).toBe(latest)
  rerender('海岸[a]')
  expect(result.current.filteredBooks).toEqual([])
  rerender('[A]')
  expect(result.current.filteredBooks).toEqual([newest, first, other])
})

it('reads unchanged book metadata once during successive edits and refreshes replacement records', () => {
  const entry = book('North shore', 1, 'River')
  const title = vi.spyOn(entry, 'title', 'get')
  const author = vi.spyOn(entry, 'author', 'get')
  const books = [entry]
  const { result, rerender } = renderHook(({ items, query }) => useLibraryBooks(items, query, true),
    { initialProps: { items: books, query: '' } })
  expect(title).not.toHaveBeenCalled()
  for (const query of ['ri', 'riv', 'north', 'none', 'river']) rerender({ items: books, query })
  expect(title).toHaveBeenCalledOnce()
  expect(author).toHaveBeenCalledOnce()
  expect(result.current.filteredBooks[0]).toBe(entry)
  const updated = { ...entry, title: 'Coast', author: null }
  rerender({ items: [updated], query: 'river' })
  expect(result.current.filteredBooks).toEqual([])
  rerender({ items: [updated], query: 'coast' })
  expect(result.current.filteredBooks[0]).toBe(updated)
})

it('skips hidden library work and uses the latest order, progress and search on return', () => {
  const earlier = book('海风', 1)
  const recent = book('海岸', 2)
  const title = vi.spyOn(earlier, 'title', 'get')
  const imported = vi.spyOn(earlier, 'importedAt', 'get')
  const { result, rerender } = renderHook(({ items, visible }) => useLibraryBooks(items, '海', visible),
    { initialProps: { items: [earlier, recent], visible: false } })
  const changed = { ...recent, lastOpenedAt: '2026-02-04T00:00:00.000Z', progress: 0.5 }
  rerender({ items: [changed, earlier], visible: false })
  expect(title).not.toHaveBeenCalled()
  expect(imported).not.toHaveBeenCalled()
  rerender({ items: [changed, earlier], visible: true })
  expect(result.current.filteredBooks).toEqual([changed, earlier])
  expect(result.current.resumeBook).toBe(changed)
  rerender({ items: [earlier], visible: true })
  expect(result.current.filteredBooks).toEqual([earlier])
  expect(result.current.resumeBook).toBeNull()
})
