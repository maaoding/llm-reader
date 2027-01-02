import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Languages, X } from 'lucide-react'
import type { BookRecord, ProviderOverview, TranslationMode, TranslationRow, TranslationSource } from '@shared/contracts'
import { copy, getCopyLanguage, type UiLanguage } from '@shared/copy'
import { providerIsConfigured } from '@shared/request-settings'
import { Select } from './Select'
import { TermList, TranslationGlossary, TranslationSetup } from './TranslationControls'
import { useTranslation } from './use-translation'

type Display = 'original' | 'translated' | 'bilingual'
type Pane = 'setup' | 'reading' | 'glossary'
interface ReadingPoint {
  id: string
  top: number
  text?: { translated: boolean; fraction: number }
}

function readingLine(row: HTMLElement, point: ReadingPoint, viewportHeight: number): number {
  if (point.text) {
    const selector = point.text.translated ? '.translation-text.is-result' : '.translation-text:not(.is-result)'
    const rect = row.querySelector(selector)?.getBoundingClientRect()
    // Do not assume source and translation lines correspond. Keep the saved
    // point for the reverse switch if the user hasn't scrolled in between.
    return rect ? rect.top + rect.height * point.text.fraction : row.getBoundingClientRect().top
  }
  const rect = row.getBoundingClientRect()
  // A different display mode can remove the details below a long passage.
  return point.top < viewportHeight && point.top > -rect.height ? rect.top - point.top : rect.top
}

interface Props {
  book: BookRecord
  profiles: ProviderOverview
  viewingPage: boolean
  onPrepare: (trigger: HTMLButtonElement) => void
  onConfigure: (trigger: HTMLButtonElement) => void
  onPage: (page: number) => void
  onReturn: () => void
  onClose: () => void
}

function location(row: TranslationSource) {
  if (row.page) return row.lastPage ? copy('translation.pageRange', { from: row.page, to: row.lastPage }) :
    copy('reader.pdfPage', { number: row.page })
  return row.heading ? copy('translation.heading') : copy('translation.paragraph', { number: row.paragraph! })
}

// Progress replaces only the affected row. Include the language in memo's inputs because copy() reads it globally.
const Passage = memo(function Passage({ row, display, selected, onSelect, onPage }: {
  row: TranslationRow; display: Display; uiLanguage: UiLanguage; selected: boolean
  onSelect?: (id: string) => void; onPage: (row: TranslationRow) => void
}) {
  return <article className="translation-row" data-unit={row.id} tabIndex={-1}>
    <div className="translation-meta">
      <span>{location(row)}</span>
      {row.page && <button type="button" className="translation-link" onClick={() => onPage(row)}>{copy('translation.page')}</button>}
      {row.outdated && <label><input type="checkbox" disabled={!onSelect} checked={selected} onChange={() => onSelect?.(row.id)} />
        {copy('translation.outdated')}</label>}
    </div>
    {display !== 'translated' && <p className="translation-text" data-heading={row.heading} dir="auto">{row.source}</p>}
    {display !== 'original' && <>
      {row.result && <p className="translation-text is-result" data-heading={row.heading} dir="auto">{row.result.text}</p>}
      {row.failed ? <p className="translation-warning">{copy(row.result ? 'translation.retained' : 'translation.failure')}</p>
        : !row.result && <p className="translation-hint">{copy('translation.missing')}</p>}
      {row.result && <details className="translation-details">
        <summary>{copy('translation.details', { model: row.result.model, version: row.result.promptVersion })}</summary>
        {row.result.terms.length ? <TermList terms={row.result.terms} /> : copy('translation.noTerms')}
      </details>}
    </>}
  </article>
})

export function TranslationPanel({ book, profiles, viewingPage, onPrepare, onConfigure, onPage, onReturn, onClose }: Props) {
  const task = useTranslation(book.id)
  const uiLanguage = getCopyLanguage()
  const { view, preview, query, loading, running } = task
  const [profileId, setProfileId] = useState(profiles.activeProfileId ?? '')
  const [pane, setPane] = useState<Pane>('setup')
  const [display, setDisplay] = useState<Display>('bilingual')
  const [mode, setMode] = useState<TranslationMode>('remaining')
  const [checked, setChecked] = useState<string[]>([])
  const panel = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const returnButton = useRef<HTMLButtonElement>(null)
  const position = useRef<ReadingPoint | undefined>(undefined)
  const restoredTop = useRef<number | undefined>(undefined)
  const pdf = book.format === 'pdf'
  const profile = profiles.profiles.find((item) => item.id === profileId)
  const rows = view?.rows ?? []
  const headings = rows.filter((row) => row.heading)
  const paragraphs = rows.filter((row) => !row.heading)
  const selected = rows.filter((row) => row.outdated && checked.includes(row.id)).map((row) => row.id)
  const counts = { all: rows.length, remaining: rows.filter((row) => !row.result).length,
    failed: rows.filter((row) => row.failed).length, selected: selected.length }
  const mixed = rows.some(({ result }) => result && (result.profileId !== profileId || result.requestedModel !== profile?.model))
  const reading = pane === 'reading' && !preview
  const remember = useCallback((pageUnit?: string) => {
    const area = body.current
    if (!area) return
    const { top, bottom } = area.getBoundingClientRect()
    const units = Array.from(area.querySelectorAll<HTMLElement>('[data-unit]'))
    // The last row often cannot align with the top edge. Repeated mode switches
    // must not walk backwards by picking the preceding, partly visible row.
    const previous = position.current
    if (!pageUnit && previous && restoredTop.current === area.scrollTop) {
      const saved = units.find((unit) => unit.dataset.unit === previous.id)?.getBoundingClientRect()
      if (saved && saved.top < bottom && saved.bottom > top) return
    }
    const atEnd = area.scrollTop > 0 && area.scrollHeight - area.scrollTop - area.clientHeight < 2
    const row = pageUnit ? units.find((unit) => unit.dataset.unit === pageUnit)
      : atEnd ? units.at(-1) : units.find((unit) => unit.getBoundingClientRect().bottom > top + 1)
    if (!row?.dataset.unit) { position.current = undefined; return }
    const point: ReadingPoint = { id: row.dataset.unit, top: row.getBoundingClientRect().top - top }
    // A single OCR unit can span many screens. Anchor inside the visible
    // language, since hiding the other language changes its offset in the row.
    for (const text of row.querySelectorAll('.translation-text')) {
      const rect = text.getBoundingClientRect()
      if (rect.top <= top && rect.bottom > top) {
        point.text = { translated: text.classList.contains('is-result'), fraction: (top - rect.top) / rect.height }
        break
      }
    }
    position.current = point
  }, [])
  useLayoutEffect(() => {
    if (viewingPage) { returnButton.current?.focus({ preventScroll: true }); return }
    const area = body.current
    if (!area) return
    const point = reading && position.current
    const row = point && Array.from(area.querySelectorAll<HTMLElement>('[data-unit]'))
      .find((element) => element.dataset.unit === point.id)
    if (point && row) {
      area.scrollTop += readingLine(row, point, area.clientHeight) - area.getBoundingClientRect().top
      restoredTop.current = area.scrollTop
      row.focus({ preventScroll: true })
    } else {
      area.scrollTop = 0
      panel.current?.focus({ preventScroll: true })
    }
  }, [display, reading, pane, viewingPage, preview])

  const visitPage = useCallback((row: TranslationRow) => {
    remember(row.id)
    if (row.page) onPage(row.page)
  }, [onPage, remember])
  const toggle = useCallback((id: string) => {
    const ids = checked.includes(id) ? checked.filter((entry) => entry !== id) : [...checked, id]
    setChecked(ids)
    setMode(ids.length ? 'selected' : 'remaining')
  }, [checked])
  function back() {
    if (preview) void task.cancel()
    else setPane('reading')
  }
  return <>
    {viewingPage && <button ref={returnButton} type="button" className="secondary-button translation-return" onClick={onReturn}>
      <ArrowLeft size={15} />{copy('translation.return')}
    </button>}
    <div className="translation-panel" role="region" aria-label={copy('translation.title')} hidden={viewingPage}
      ref={panel} tabIndex={-1} data-testid="translation-panel" onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        event.stopPropagation()
        if (preview || pane === 'glossary') back()
        else onClose()
      }}>
      <header className="translation-bar">
        <Languages size={18} aria-hidden="true" />
        <strong>{copy(preview ? 'translation.preview' : pane === 'glossary' ? 'translation.glossary' : 'translation.title')}</strong>
        {reading && <>
          <button disabled={running || loading} className="translation-link" type="button" onClick={() => {
            remember(); setPane('setup')
          }}>{copy('translation.setup')}</button>
          <button disabled={running || loading} className="translation-link" type="button" onClick={() => {
            remember(); setPane('glossary')
          }}>{copy('translation.glossary')}</button>
        </>}
        {pane === 'glossary' && <button type="button" className="translation-link" disabled={loading} onClick={back}>{copy('common.back')}</button>}
        <button className="icon-button" type="button" aria-label={copy('translation.close')} onClick={onClose}><X size={18} /></button>
      </header>
      {task.error && <div role="alert" className="translation-warning">{task.error}
        {!view && <button className="translation-link" type="button" onClick={() => void task.load(query)}>{copy('common.retry')}</button>}
      </div>}
      {reading && view && <div className="translation-bar translation-display">
        <div role="group" aria-label={copy('translation.view')}>
          {(['original', 'translated', 'bilingual'] as const).map((item) => <button className="translation-link" type="button"
            key={item} aria-pressed={display === item} onClick={() => { remember(); setDisplay(item) }}>
            {copy(`translation.${item}`)}
          </button>)}
        </div>
        <span role="status">{copy('translation.progress', { titles: headings.filter((row) => row.result).length,
          allTitles: headings.length, body: paragraphs.filter((row) => row.result).length, allBody: paragraphs.length })}</span>
      </div>}
      <div className="translation-body" ref={body} tabIndex={0}>
        {loading && !view && <p role="status">{copy('translation.loading')}</p>}
        {view === null && <>
          <p>{copy(pdf ? 'translation.preparePdf' : 'translation.prepareText')}</p>
          <button className="secondary-button" type="button" onClick={(event) => onPrepare(event.currentTarget)}>{copy('workspace.prepare')}</button>
        </>}
        {view && pane === 'setup' && <TranslationSetup view={view} pdf={pdf} profiles={profiles}
          profileId={profileId} target={query.target} disabled={loading} onConfigure={onConfigure}
          onApply={async (range, target, chosen) => {
            const sameRange = JSON.stringify(view.range) === JSON.stringify(range)
            if (!await task.load({ bookId: book.id, range, target })) return
            if (!sameRange) position.current = undefined
            setChecked([]); setMode('remaining'); setProfileId(chosen); setPane('reading')
          }} />}
        {view && pane === 'glossary' && <TranslationGlossary terms={view.glossary} target={query.target}
          disabled={loading} onSave={task.editTerm} />}
        {view && pane === 'reading' && <>
          {preview && <div className="translation-notice">
            <p>{copy('translation.disclosure', { count: preview.rows.length, service: preview.service,
              model: preview.model, target: preview.target })}</p>
            {mode === 'all' && <p>{copy('translation.replace')}</p>}
          </div>}
          {pdf && <p className="translation-hint">{copy(view.ocr ? 'translation.ocr' : 'translation.extracted')}</p>}
          {view.excluded > 0 && <p className="translation-warning">{copy('translation.excluded', { count: view.excluded })}</p>}
          {mixed && <p className="translation-hint">{copy('translation.mix')}</p>}
          {!rows.length && <p>{copy('translation.empty')}</p>}
          {task.paused && <p role="status">{copy('translation.paused')}</p>}
          {preview ? preview.rows.map((row) => <article className="translation-row" key={row.id}>
            <div className="translation-meta">{location(row)}</div>
            <p className="translation-text" dir="auto">{row.source}</p>
            <TermList terms={row.terms} />
          </article>) : rows.map((row) => <Passage key={row.id} row={row} display={display} uiLanguage={uiLanguage}
            selected={selected.includes(row.id)} onSelect={row.outdated && !running && !loading ? toggle : undefined}
            onPage={visitPage} />)}
        </>}
      </div>
      {view && pane === 'reading' && <footer className="translation-bar translation-footer">
        {preview ? <>
          <button type="button" className="secondary-button" disabled={loading} onClick={back}>{copy('translation.cancel')}</button>
          <button type="button" className="primary-button" disabled={loading} onClick={() => void task.start()}>{copy('translation.confirm')}</button>
        </> : running ? <>
          <span role="status">{copy('translation.working')}</span>
          <button type="button" className="secondary-button" disabled={loading} onClick={() => void task.cancel()}>{copy('translation.pause')}</button>
        </> : <>
          <Select aria-label={copy('translation.action')} value={mode} disabled={loading}
            onChange={(event) => setMode(event.target.value as TranslationMode)}>
            {/* Chromium clones the selected option into <selectedcontent>. Refresh its label without replacing the select. */}
            {(['remaining', 'failed', 'selected', 'all'] as const).map((option) => <option value={option}
              key={`${option}:${counts[option]}:${uiLanguage}`} disabled={!counts[option]}>
              {copy(`translation.${option}`, { count: counts[option] })}
            </option>)}
          </Select>
          {profile && providerIsConfigured(profile)
            ? <button type="button" className="primary-button" disabled={!counts[mode] || loading}
              onClick={() => { remember(); void task.review(profileId, mode, selected) }}>{copy('translation.preview')}</button>
            : <button type="button" className="secondary-button" onClick={(event) => onConfigure(event.currentTarget)}>{copy('translation.configure')}</button>}
        </>}
      </footer>}
    </div>
  </>
}
