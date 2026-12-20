import { useMemo, useRef, useState } from 'react'
import type { HighlightRecord, QuestionNote } from '@shared/contracts'
import { copy } from '@shared/copy'
import { highlightTagKey } from '@shared/highlight-tags'
import { notesFit, questionNote } from '@shared/question-notes'
import { DeferredDetails } from './DeferredDetails'
import { Select } from './Select'
import type { ConversationTab, ConversationTurn } from './conversation-session'
import { useDialogFocus } from './use-dialog-focus'

function NotePair({ item }: { item: QuestionNote }) {
  return <span className="question-note-pair">
    <span className="question-note-quote"><strong>{copy('questionNotes.quote')}</strong>{item.quote}</span>
    <span><strong>{copy('questionNotes.title')}</strong>{item.note}</span>
  </span>
}

export function QuestionNoteSnapshot({ notes }: { notes: QuestionNote[] }) {
  return <DeferredDetails className="question-note-snapshot" summary={copy('questionNotes.snapshot', { count: notes.length })}>
    {() => <><p className="field-hint">{copy('questionNotes.background')}</p>
      {notes.map((item) => <NotePair key={item.id} item={item} />)}</>}
  </DeferredDetails>
}

export interface Review {
  records: HighlightRecord[]
  selected: QuestionNote[]
  changed: QuestionNote[]
  turn?: ConversationTurn
  error?: string
}

export type RegenerateWithNotes = (turnId: string, notes?: QuestionNote[], replay?: boolean) => void

export function NotePicker({ review, tab, onClose, onApply, onKeep }: {
  review: Review
  tab: ConversationTab
  onClose: () => void
  onApply: (items: QuestionNote[]) => void
  onKeep: () => void
}) {
  const dialog = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLElement>(null)
  useDialogFocus(true, onClose, dialog, trigger)
  const { records, changed, turn, error } = review
  const [choosing, setChoosing] = useState(!changed.length)
  const [selected, setSelected] = useState(() => new Set(review.selected.map((item) => item.id)))
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [only, setOnly] = useState(false)
  const tags = useMemo(() => {
    const options = new Map<string, string>()
    for (const item of records) for (const value of item.tags) options.set(highlightTagKey(value), value)
    return options
  }, [records])
  const needle = highlightTagKey(query)
  const visible = records.filter((item) => only ? selected.has(item.id) :
    (!tag || item.tags.some((value) => highlightTagKey(value) === tag)) &&
    (!needle || [item.note, item.quote, item.chapterTitle, ...item.tags].some((value) => highlightTagKey(value).includes(needle))))
  const picked = records.filter((item) => selected.has(item.id))
  const tooLong = !notesFit(!choosing && turn ? review.selected : picked,
    turn?.question ?? tab.draft.trim(), tab.persona?.prompt, turn ? turn.selection : tab.selection)
  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }
  return <div className="modal-backdrop question-notes-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="conversation-markdown-dialog question-notes-dialog" ref={dialog} role="dialog" aria-modal="true"
      aria-label={copy('questionNotes.title')} data-testid="question-notes-dialog">
      <header className="modal-header">
        <h2>{copy('questionNotes.title')}</h2>
        {choosing && !error && <span data-testid="question-notes-count">{copy('questionNotes.selected', { count: picked.length })}</span>}
      </header>
      {error ? <p role="alert">{error}</p> : !choosing ? <>
        <p role="alert">{copy('questionNotes.changed')}</p>
        <div className="question-notes-list">
          {changed.map((item) => {
            const current = records.find((candidate) => candidate.id === item.id)
            return <div className="question-note-change" key={item.id}>
              <strong>{copy(current ? 'questionNotes.modified' : 'questionNotes.missing')}</strong>
              <p>{copy('questionNotes.was')}</p><NotePair item={item} />
              {current && <><p>{copy('questionNotes.now')}</p><NotePair item={current} /></>}
            </div>
          })}
        </div>
      </> : <>
        <p className="field-hint">{copy('questionNotes.hint')} {copy('questionNotes.background')}</p>
        {!!records.length && <>
          <div className="question-notes-filter">
            <input type="search" value={query} aria-label={copy('questionNotes.filter')} disabled={only}
              placeholder={copy('questionNotes.filter')} onChange={(event) => setQuery(event.target.value)} />
            <Select value={tag} disabled={only} aria-label={copy('highlights.filterTag')} data-testid="question-notes-tag"
              onChange={(event) => setTag(event.target.value)}>
              <option value="">{copy('highlights.allTags')}</option>
              {Array.from(tags, ([key, value]) => <option key={key} value={key}>{value}</option>)}
            </Select>
          </div>
          <div className="question-notes-tools">
            <label className="question-notes-check"><input type="checkbox" checked={only}
              onChange={(event) => setOnly(event.target.checked)} />{copy('questionNotes.only')}</label>
            <button type="button" className="text-button" disabled={!picked.length}
              onClick={() => setSelected(new Set())}>{copy('questionNotes.clear')}</button>
          </div>
        </>}
        <div className="question-notes-list" data-testid="question-notes-list">
          {!visible.length && <p className="field-hint">{copy(records.length ? 'questionNotes.noMatch' : 'questionNotes.empty')}</p>}
          {visible.map((item) => <label key={item.id} className="question-notes-option">
            <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
            <span>{(item.chapterTitle || item.tags.length > 0) && <small>{Array.from(new Set([item.chapterTitle, ...item.tags].filter(Boolean))).join(' · ')}</small>}
              <NotePair item={item} /></span>
          </label>)}
        </div>
      </>}
      {tooLong && (choosing || turn) && <p role="alert">{copy('questionNotes.tooLong')}</p>}
      <footer className="modal-actions">
        <button type="button" className="secondary-button" onClick={onClose}>{copy('questionNotes.cancel')}</button>
        {!error && (choosing
          ? <button type="button" className="primary-button" data-testid="question-notes-apply" disabled={!!turn && tooLong}
            onClick={() => onApply(picked.map(questionNote))}>{copy(turn ? 'questionNotes.regen' : 'common.confirm')}</button>
          : <>
            <button type="button" className={turn ? 'secondary-button' : 'primary-button'}
              onClick={() => setChoosing(true)}>{copy('questionNotes.reselect')}</button>
            {turn && <button type="button" className="primary-button" disabled={tooLong} onClick={onKeep}>{copy('questionNotes.keep')}</button>}
          </>)}
      </footer>
    </section>
  </div>
}
