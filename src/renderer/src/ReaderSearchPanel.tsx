import { Fragment, memo } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle, Search, SearchX, X } from 'lucide-react'
import type { SemanticSearchFallbackReason } from '@shared/contracts'
import { copy, copyIn, type CopyKey, type UiLanguage } from '@shared/copy'
import { READER_SEARCH_QUERY_MAX_LENGTH, READER_SEARCH_RESULT_LIMIT, splitSearchExcerpt } from '@shared/reader-search'
import { EmptyState } from './EmptyState'
import { readerTitle, type ReaderSearchResult } from './readers/types'
import type { ReaderSearchController } from './use-reader-search'

const fallbackCopy = {
  disabled: 'reader.semanticDisabled',
  'document-not-ready': 'reader.semanticDocumentUnavailable',
  'index-not-ready': 'reader.semanticIndexUnavailable',
  changed: 'reader.semanticChanged',
  dimension: 'reader.semanticDimensions',
  timeout: 'reader.semanticTimeout',
  'service-error': 'reader.semanticUnavailable'
} as const satisfies Record<SemanticSearchFallbackReason, CopyKey>

interface ResultNavigationProps {
  search: ReaderSearchController
  onNavigate: (index: number) => void
}

export function ReaderSearchNavigation({ search, onNavigate }: ResultNavigationProps) {
  const { activeIndex, navigating, searchResults, dismissResult } = search
  if (activeIndex === null || !searchResults[activeIndex]) return null
  const count = searchResults.length
  return <nav className="reader-search-navigation" data-testid="reader-search-navigation" aria-label={copy('reader.searchTitle')}>
    <button type="button" aria-label={copy('reader.searchPrevious')} title={copy('reader.searchPrevious')}
      disabled={activeIndex === 0 || navigating} onClick={() => onNavigate(activeIndex - 1)}><ChevronLeft size={16} /></button>
    <span role="status" aria-live="polite" aria-atomic="true">
      <span aria-hidden="true">{activeIndex + 1} / {count}</span>
      <span className="visually-hidden">{copy('reader.searchPosition', { index: activeIndex + 1, count })}</span>
    </span>
    <button type="button" aria-label={copy('reader.searchNext')} title={copy('reader.searchNext')}
      disabled={activeIndex === count - 1 || navigating} onClick={() => onNavigate(activeIndex + 1)}><ChevronRight size={16} /></button>
    <button type="button" aria-label={copy('reader.searchDismiss')} title={copy('reader.searchDismiss')}
      onClick={dismissResult}><X size={14} /></button>
  </nav>
}

// Keep focus, navigation and the latest click handler on the button. Draft edits,
// scrolling and streamed answers don't change the excerpt or its highlights.
const ResultPreview = memo(function ResultPreview({ result, query, semantic, language }: {
  result: ReaderSearchResult
  query: string
  semantic: boolean
  language: UiLanguage
}) {
  const location = readerTitle(result.chapterTitleCopy ?? result.chapterTitle, language)
  const label = semantic && result.chapterTitle && result.chapterTitle !== location
    ? `${location} · ${result.chapterTitle}` : location || copyIn(language, 'common.currentChapter')
  return <>
    <span title={label}>{label}</span>
    <p title={semantic ? result.excerpt : undefined}>
      {splitSearchExcerpt(result.excerpt, query).map((segment, index) => (
        segment.hit ? <mark key={index}>{segment.text}</mark> : <Fragment key={index}>{segment.text}</Fragment>
      ))}
    </p>
  </>
})

export function ReaderSearchPanel({ search, onNavigate, uiLanguage }: ResultNavigationProps & { uiLanguage: UiLanguage }) {
  const {
    searchQuery, searchInputRef, searchMode, resultMode, fallbackReason, searchNotice, searchState, searchError,
    searchResults, executedSearchQuery, setSearchMode, setSearchQuery, submitSearch, cancelSearch
  } = search
  return <div className="reader-search" data-testid="reader-search" aria-label={copy('reader.searchTitle')}
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing || searchState !== 'searching') return
      event.preventDefault()
      event.stopPropagation()
      cancelSearch()
    }}>
    <div className="reader-search-modes" role="group" aria-label={copy('reader.searchModeAria')}>
      <button type="button" data-testid="reader-search-text-mode" aria-pressed={searchMode === 'text'}
        onClick={() => setSearchMode('text')}>{copy('reader.searchTextMode')}</button>
      <button type="button" data-testid="reader-search-semantic-mode" aria-pressed={searchMode === 'semantic'}
        onClick={() => setSearchMode('semantic')}>{copy('reader.searchSemanticMode')}</button>
    </div>
    <form className="reader-search-form" onSubmit={submitSearch}>
      <input ref={searchInputRef} data-testid="reader-search-input" value={searchQuery}
        aria-label={copy('reader.searchInputAria')}
        aria-describedby={searchMode === 'semantic' ? 'reader-semantic-disclosure' : undefined}
        placeholder={copy(searchMode === 'semantic' ? 'reader.semanticPlaceholder' : 'reader.searchPlaceholder')}
        onChange={(event) => setSearchQuery(Array.from(event.target.value).slice(0, READER_SEARCH_QUERY_MAX_LENGTH).join(''))} />
      <button data-testid="reader-search-submit" type="submit" disabled={searchState === 'searching'}
        aria-label={copy('reader.searchSubmit')} title={copy('reader.searchSubmit')}><Search size={15} /></button>
    </form>
    {searchMode === 'semantic' && <p className="reader-semantic-hint" id="reader-semantic-disclosure">{copy('reader.semanticDisclosure')}</p>}
    <div className="reader-search-status" aria-live="polite">
      {fallbackReason && <p className="reader-search-fallback" data-testid="reader-search-fallback">
        {copy(fallbackCopy[fallbackReason])} {copy('reader.semanticFallback')}
      </p>}
      {searchNotice && <span>{copy(searchNotice === 'changed' ? 'reader.semanticRetry' : 'reader.searchCanceled')}</span>}
      {searchState === 'searching' && <div className="reader-search-progress">
        <LoaderCircle className="spin" size={15} />{copy(resultMode === 'semantic' ? 'reader.semanticLoading' : 'reader.searchLoading')}
        <button type="button" className="text-button" data-testid="reader-search-cancel" onClick={cancelSearch}>{copy('reader.searchCancel')}</button>
      </div>}
      {searchState === 'error' && <span role="alert">{searchError}</span>}
      {searchState === 'ready' && resultMode === 'semantic' && <span data-testid="reader-semantic-result-mode">{copy('reader.semanticResultCount', { count: searchResults.length })}</span>}
      {searchState === 'ready' && resultMode === 'text' && searchResults.length > 0 && <span>{copy(
        searchResults.length >= READER_SEARCH_RESULT_LIMIT ? 'reader.searchResultLimit' : 'reader.searchResultCount',
        { count: searchResults.length }
      )}</span>}
    </div>
    {searchState === 'ready' && searchResults.length === 0 && <EmptyState icon={<SearchX size={20} />}
      title={copy('reader.searchNoResultsTitle')} detail={copy(resultMode === 'semantic' ? 'reader.semanticEmptyDetail' : 'reader.searchNoResultsDetail')} />}
    <div className="reader-search-results" data-testid="reader-search-results">
      {searchResults.map((result, index) => (
        <button className="reader-search-result" data-testid="reader-search-result" type="button"
          aria-current={index === search.activeIndex ? 'true' : undefined} aria-disabled={search.navigating || undefined}
          key={`${result.anchor}-${index}`} onClick={() => onNavigate(index)}>
          <ResultPreview result={result} query={executedSearchQuery} semantic={resultMode === 'semantic'} language={uiLanguage} />
        </button>
      ))}
    </div>
  </div>
}
