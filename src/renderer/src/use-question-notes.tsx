import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { NotebookPen } from 'lucide-react'
import type { HighlightRecord, QuestionNote } from '@shared/contracts'
import { copy } from '@shared/copy'
import { notesFit, sameQuestionNote } from '@shared/question-notes'
import { ComposerToolButton } from './ComposerToolButton'
import type { ConversationTab, ConversationTurn } from './conversation-session'
import { NotePicker, type Review, type RegenerateWithNotes } from './QuestionNotes'

export function useQuestionNotes(tab: ConversationTab | undefined, documentTarget: Document,
  onChange: ((items: QuestionNote[]) => void) | undefined, onSubmit: (event: FormEvent) => void, onRegenerate?: RegenerateWithNotes) {
  const [review, setReview] = useState<Review | null>(null)
  const generation = useRef<symbol | null>(null)
  useLayoutEffect(() => {
    return () => { generation.current = null }
  }, [tab])
  const pending = tab?.draftNotes ?? []
  const load = async (notes: QuestionNote[], send?: () => void, turn?: ConversationTurn) => {
    if (!tab) return
    const current = Symbol()
    generation.current = current
    let records: HighlightRecord[]
    try {
      records = (await window.readerApi.listHighlights(tab.bookId)).filter((item) => item.bookId === tab.bookId && item.note.trim())
    } catch {
      if (current === generation.current) setReview({ records: [], selected: [], changed: [], error: copy('questionNotes.failed') })
      return
    }
    if (current !== generation.current) return
    const byId = new Map(records.map((item) => [item.id, item]))
    const changed = notes.filter((item) => !sameQuestionNote(item, byId.get(item.id)))
    if (send && !changed.length && notesFit(notes, turn?.question ?? tab.draft.trim(), tab.persona?.prompt, turn ? turn.selection : tab.selection)) {
      send()
      return
    }
    setReview({ records, selected: notes, changed, turn })
  }
  const regenerate = (id: string) => {
    const turn = tab?.turns.at(-1)
    const notes = turn?.context?.personalNotes
    if (!notes?.length || turn?.id !== id) return onRegenerate?.(id)
    void load(notes, () => onRegenerate?.(id, notes), turn)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!pending.length) return onSubmit(event)
    void load(pending, () => onSubmit(event))
  }
  const label = copy('questionNotes.open') + (pending.length ? ' · ' + copy('questionNotes.selected', { count: pending.length }) : '')
  const control = tab && onChange && <>
    <ComposerToolButton data-testid="question-notes-open" label={label} aria-haspopup="dialog" aria-expanded={!!review}
      disabled={tab.turns.some((turn) => turn.status === 'queued' || turn.status === 'streaming')}
      className="question-notes-button" onClick={() => void load(pending)}>
      <NotebookPen size={16} aria-hidden="true" />{!!pending.length && <small>{pending.length}</small>}
    </ComposerToolButton>
    {review && createPortal(<NotePicker review={review} tab={tab} onClose={() => setReview(null)}
      onKeep={() => {
        setReview(null)
        if (review.turn) onRegenerate?.(review.turn.id, review.selected, true)
      }}
      onApply={(items) => {
        setReview(null)
        const { turn } = review
        if (turn) void load(items, () => onRegenerate?.(turn.id, items), turn)
        else onChange(items)
      }} />, documentTarget.querySelector('.app-shell') ?? documentTarget.body)}
  </>
  return { control, submit, regenerate }
}
