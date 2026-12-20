import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { GitFork } from 'lucide-react'
import { MAX_SESSION_TURNS, type BookSessionSummary, type WorkbenchRecord } from '@shared/contracts'
import { branchLabel, branchVictim } from '@shared/conversation-branch'
import { copy } from '@shared/copy'
import type { ConversationTab } from './conversation-session'
import { useDialogFocus } from './use-dialog-focus'

type Source = { tab: ConversationTab; create: (tab: ConversationTab, turnId: string, evictId: string | null) => Promise<void> } |
  { workbench: WorkbenchRecord; titles: Map<string, string>; create: (record: WorkbenchRecord, turnId: string, missing: string[]) => Promise<void> }

export function BranchButton({ index, source, disabled }: { index: number; source: Source; disabled: boolean }) {
  const [doc, setDoc] = useState<Document | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [victim, setVictim] = useState<BookSessionSummary>()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLElement>(null)
  const close = () => { if (!busy) setDoc(null) }
  useDialogFocus(!!doc, close, dialog, trigger)
  const record = 'tab' in source ? source.tab : source.workbench
  const turn = record.turns[index]
  if (turn.status !== 'completed' || !turn.answer.trim()) return null
  const preview = async (owner: Document) => {
    setBusy(true)
    setFailed(false)
    try {
      if ('tab' in source && source.tab.kind === 'live') {
        const records = await window.readerApi.listRecentBookSessions(source.tab.bookId)
        setVictim(branchVictim(records, source.tab.conversationId))
      }
    } catch { setFailed(true) } finally { setDoc(owner); setBusy(false) }
  }
  const control = <button ref={trigger} type="button" data-testid="branch-open" aria-haspopup="dialog"
    disabled={disabled || busy} title={copy('branch.action')} aria-label={copy('branch.action')} onClick={(event) => void preview(event.currentTarget.ownerDocument)}>
    <GitFork size={14} />
  </button>
  if (!doc) return control
  const first = 'tab' in source && source.tab.kind === 'live' ? Math.max(0, index + 1 - MAX_SESSION_TURNS) : 0
  const count = record.turns.slice(first, index + 1).filter((item) => !item.context || item.status !== 'completed').length
  const books = 'workbench' in source ? source.workbench.turns[index].bookIds : []
  const missing = 'workbench' in source ? books.filter((id) => !source.titles.has(id)) : []
  const none = missing.length > 0 && missing.length === books.length
  const confirm = async () => {
    setBusy(true)
    try {
      if ('tab' in source) await source.create(source.tab, turn.id, victim?.conversationId ?? null)
      else await source.create(source.workbench, turn.id, missing)
      setDoc(null)
    } catch { setFailed(true) } finally { setBusy(false) }
  }
  return <>{control}{createPortal(<div className="modal-backdrop question-notes-backdrop">
    <section className="conversation-markdown-dialog" ref={dialog} role="dialog" aria-modal="true" aria-label={copy('branch.title')}>
      <header className="modal-header"><h2>{copy('branch.title')}</h2></header>
      <p>{copy('branch.label', { number: index + 1, question: turn.question })}</p>
      <p className="field-hint">{copy('branch.hint')}</p>
      {(first > 0 || count > 0) && <p>{copy('branch.range', { first: first + 1, last: index + 1, count })}</p>}
      {victim && <p role="alert">{copy('branch.evict', { title: victim.branch ? branchLabel(victim.branch) : victim.title })}</p>}
      {!!missing.length && <p>{copy('branch.missing', { titles: missing.map((id) =>
        turn.context?.books?.find((book) => book.id === id)?.title ?? copy('workbench.deletedBook')).join(' · ') })}</p>}
      {none && <p>{copy('branch.empty')}</p>}
      {failed && <p role="alert">{copy('branch.failed')}</p>}
      <footer className="modal-actions">
        <button className="secondary-button" type="button" onClick={close} disabled={busy}>{copy('questionNotes.cancel')}</button>
        <button className="primary-button" data-testid="branch-confirm" type="button" disabled={busy || disabled || failed}
          onClick={() => void confirm()}>{copy(missing.length && !none ? 'branch.remaining' : 'branch.confirm')}</button>
      </footer>
    </section>
  </div>, doc.querySelector('.app-shell') ?? doc.body)}</>
}
