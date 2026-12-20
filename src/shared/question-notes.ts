import { isPdfImageRegion, type QuestionNote, type ReaderSource } from './contracts'
import { characters } from './book-context'

export const RETRY_CONTEXT_LIMIT = 3_000
// Bound IPC arrays without rejecting any set of pairs that could fit in the retry.
export const MAX_QUESTION_NOTES = Math.floor(RETRY_CONTEXT_LIMIT * 4 / '{"quote":"a","note":"b"}'.length)

export function questionNote({ id, bookId, quote, note }: QuestionNote): QuestionNote {
  return { id, bookId, quote, note }
}

export function sameQuestionNote(a: QuestionNote, b?: QuestionNote): boolean {
  return !!b && a.id === b.id && a.bookId === b.bookId && a.quote === b.quote && a.note === b.note
}

export function notePayload(notes: QuestionNote[]) {
  return notes.map(({ quote, note }) => ({ quote, note }))
}

export function noteCost(notes: QuestionNote[]): number {
  return characters(JSON.stringify(notePayload(notes))) + 256
}

// Reserve the complete pair(s) and the mandatory selection even on the shorter retry.
export function notesFit(notes: QuestionNote[], question: string, persona?: string, source?: ReaderSource | null): boolean {
  if (!notes.length) return true
  if (notes.length > MAX_QUESTION_NOTES) return false
  const selection = source && !isPdfImageRegion(source) ? source : null
  const selected = selection ? characters(JSON.stringify({
    id: 'selected', text: selection.quote, anchor: selection.anchor, chapterTitle: selection.chapterTitle
  })) + 24 : 0
  const fixed = characters(JSON.stringify([question, persona ?? '', selection?.chapterTitle ?? ''])) + 1_500
  return fixed + selected + noteCost(notes) <= RETRY_CONTEXT_LIMIT * 4
}
