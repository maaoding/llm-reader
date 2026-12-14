import { useLayoutEffect, useRef, useState } from 'react'
import type { HighlightFilter } from './use-highlight-organizer'
import type { ReaderSearchController } from './use-reader-search'

// Keep only the current book's filters and list positions. Inactive drawers
// can unmount without keeping a large list of results or highlights in the DOM.
export function useReaderDrawer(
  bookId: string | undefined, view: string, open: boolean,
  { searchResults, activeIndex }: ReaderSearchController
) {
  const container = useRef<HTMLDivElement>(null)
  const positions = useRef(new Map<string, number>())
  const [filter, setFilter] = useState<HighlightFilter>()
  if (filter && filter.bookId !== bookId) setFilter(undefined)
  useLayoutEffect(() => { positions.current.clear() }, [bookId])
  useLayoutEffect(() => { positions.current.delete('search') }, [searchResults])
  useLayoutEffect(() => {
    if (!open) return
    const list = container.current?.querySelector<HTMLElement>('.toc-list, .highlight-list, .reader-search-results')
    if (!list) return
    list.scrollTop = positions.current.get(view) ?? 0
    const remember = () => { positions.current.set(view, list.scrollTop) }
    list.addEventListener('scroll', remember, { passive: true })
    return () => list.removeEventListener('scroll', remember)
  }, [bookId, view, open, searchResults])
  useLayoutEffect(() => {
    if (!open || view !== 'search' || activeIndex === null) return
    const item = container.current?.querySelector<HTMLElement>('.reader-search-result[aria-current="true"]')
    const list = item?.parentElement
    if (!item || !list) return
    const row = item.getBoundingClientRect()
    const bounds = list.getBoundingClientRect()
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom
  }, [open, view, activeIndex])
  return { container, filter, setFilter }
}
