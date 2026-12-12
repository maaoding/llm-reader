import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import type { BookRecord, SemanticIndexState, SemanticSearchFallbackReason } from '@shared/contracts'
import { copy } from '@shared/copy'
import { pdfPageFromLocator } from '@shared/ocr-reading'
import { normalizeReaderSearchQuery } from '@shared/reader-search'
import { passagePage } from './passage-locations'
import type { ReaderAdapter, ReaderSearchResult } from './readers'
import { readableError } from './readable-error'
import { runCancellableSearch } from './cancellable-search'
import { focusSearchInput } from './search-shortcuts'

interface ReaderSearchOptions {
  adapterRef: RefObject<ReaderAdapter | null>
  activeBookRef: RefObject<BookRecord | null>
  visible: boolean
  settingsVersion?: number
  documentJobId?: string
  indexStatus?: SemanticIndexState['status']
}

export type ReaderSearchMode = 'text' | 'semantic'

async function fullTextSearch(
  adapter: ReaderAdapter, bookId: string, query: string, signal: AbortSignal, isCurrent: () => boolean
): Promise<ReadonlyArray<ReaderSearchResult>> {
  const prepared = adapter.format === 'pdf'
    ? await runCancellableSearch(signal, (requestId) => window.readerApi.searchBookDocument({ bookId, query, requestId }))
    : null
  if (!isCurrent()) return []
  return prepared?.available
    ? prepared.results.map((result): ReaderSearchResult => ({
      ...result, chapterTitleCopy: { key: 'knowledge.pdfPage', page: pdfPageFromLocator(result.anchor) }
    }))
    : adapter.search(query, signal)
}

export function useReaderSearch({
  adapterRef, activeBookRef, visible, settingsVersion = 0, documentJobId, indexStatus
}: ReaderSearchOptions) {
  const [searchQuery, updateQuery] = useState('')
  const [searchMode, updateMode] = useState<ReaderSearchMode>('text')
  const [resultMode, setResultMode] = useState<ReaderSearchMode | null>(null)
  const [executedSearchQuery, setExecutedSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<ReadonlyArray<ReaderSearchResult>>([])
  const [searchState, setSearchState] = useState<'idle' | 'searching' | 'ready' | 'error'>('idle')
  const [searchError, setSearchError] = useState('')
  const [fallbackReason, setFallbackReason] = useState<SemanticSearchFallbackReason | null>(null)
  const [searchNotice, setSearchNotice] = useState<'canceled' | 'changed' | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const activeSearch = useRef<AbortController | null>(null)
  const revision = useRef({ settingsVersion, documentJobId, indexStatus })
  const wasVisible = useRef(visible)

  const invalidateSearch = useCallback((): void => {
    activeSearch.current?.abort()
    activeSearch.current = null
  }, [])
  const resetSearch = useCallback((keepQuery = false): void => {
    invalidateSearch()
    if (!keepQuery) updateQuery('')
    setSearchResults([])
    setExecutedSearchQuery('')
    setSearchState('idle')
    setSearchError('')
    setResultMode(null)
    setFallbackReason(null)
    setSearchNotice(null)
  }, [invalidateSearch])

  useEffect(() => invalidateSearch, [invalidateSearch])
  useLayoutEffect(() => {
    const previous = revision.current
    revision.current = { settingsVersion, documentJobId, indexStatus }
    const changed = previous.settingsVersion !== settingsVersion ||
      Boolean(previous.documentJobId && previous.documentJobId !== documentJobId) ||
      previous.indexStatus === 'ready' && indexStatus !== 'ready'
    if (searchMode === 'semantic' && changed) {
      resetSearch(true)
      setSearchNotice('changed')
    }
  }, [documentJobId, indexStatus, resetSearch, searchMode, settingsVersion])
  useLayoutEffect(() => {
    if (wasVisible.current && !visible && searchState === 'searching') resetSearch(true)
    wasVisible.current = visible
  }, [resetSearch, searchState, visible])
  useLayoutEffect(() => {
    if (visible) focusSearchInput(searchInputRef.current)
  }, [visible])

  const runSearch = useCallback(async (value: string): Promise<void> => {
    resetSearch(true)
    const query = normalizeReaderSearchQuery(value)
    if (!query || query.includes('\0')) {
      setSearchState('error')
      setSearchError(copy('reader.searchInvalid'))
      return
    }
    const adapter = adapterRef.current
    const bookId = activeBookRef.current?.id
    if (!adapter || !bookId) return
    const controller = new AbortController()
    activeSearch.current = controller
    const { signal } = controller
    const isCurrent = (): boolean => !signal.aborted && adapterRef.current === adapter && activeBookRef.current?.id === bookId
    setSearchState('searching')
    setResultMode(searchMode)
    try {
      if (searchMode === 'semantic') {
        const response = await runCancellableSearch(signal,
          (requestId) => window.readerApi.searchBookSemantically({ bookId, query, requestId }),
          window.readerApi.cancelSemanticSearch)
        if (!isCurrent()) return
        if (response.status === 'canceled') {
          resetSearch(true)
          setSearchNotice('canceled')
          return
        }
        if (response.status === 'ready') {
          setSearchResults(response.results.map((result): ReaderSearchResult => {
            const page = adapter.format === 'pdf' ? passagePage(result.anchor) ?? result.page : undefined
            return { ...result, ...(page ? { chapterTitleCopy: { key: 'knowledge.pdfPage', page } } : {}) }
          }))
          setSearchState('ready')
          return
        }
        setFallbackReason(response.reason)
        setResultMode('text')
      }
      const results = await fullTextSearch(adapter, bookId, query, signal, isCurrent)
      if (!isCurrent()) return
      setSearchResults(results)
      setExecutedSearchQuery(query)
      setSearchState('ready')
    } catch (error) {
      if (!isCurrent()) return
      setSearchResults([])
      setExecutedSearchQuery('')
      setSearchState('error')
      setSearchError(readableError(error, copy('reader.searchFailed')))
    } finally {
      if (activeSearch.current === controller) activeSearch.current = null
    }
  }, [activeBookRef, adapterRef, resetSearch, searchMode])

  const setSearchQuery = (value: string): void => {
    if (value !== searchQuery) {
      resetSearch(true)
      updateQuery(value)
    }
  }
  const setSearchMode = (mode: ReaderSearchMode): void => {
    if (mode !== searchMode) {
      resetSearch(true)
      updateMode(mode)
    }
  }
  const cancelSearch = (): void => {
    resetSearch(true)
    setSearchNotice('canceled')
    searchInputRef.current?.focus({ preventScroll: true })
  }

  const submitSearch = useCallback((event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    void runSearch(searchQuery)
  }, [runSearch, searchQuery])

  return {
    searchQuery, setSearchQuery, searchMode, setSearchMode, resultMode, fallbackReason, searchNotice,
    executedSearchQuery, searchResults, searchState, searchError, searchInputRef, runSearch, submitSearch, resetSearch, invalidateSearch, cancelSearch
  }
}

export type ReaderSearchController = ReturnType<typeof useReaderSearch>
