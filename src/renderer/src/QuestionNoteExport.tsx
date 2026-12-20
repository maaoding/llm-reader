import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { copy } from '@shared/copy'
import { useDialogFocus } from './use-dialog-focus'

export function QuestionNoteExport({ onFinish, documentTarget = document }: {
  onFinish: (include?: boolean) => void
  documentTarget?: Document
}) {
  const [include, setInclude] = useState(false)
  const dialog = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLElement>(null)
  useDialogFocus(true, () => onFinish(), dialog, trigger)
  return createPortal(<div className="modal-backdrop question-notes-backdrop">
    <section className="conversation-markdown-dialog" role="dialog" aria-modal="true" ref={dialog}
      aria-label={copy('questionNotes.exportTitle')} data-testid="question-notes-export">
      <header className="modal-header"><h2>{copy('questionNotes.exportTitle')}</h2></header>
      <label className="question-notes-check"><input type="checkbox" checked={include}
        onChange={(event) => setInclude(event.target.checked)} />{copy('questionNotes.include')}</label>
      <p className="field-hint">{copy('questionNotes.exportHint')}</p>
      <footer className="modal-actions">
        <button type="button" className="secondary-button" onClick={() => onFinish()}>{copy('questionNotes.cancel')}</button>
        <button type="button" className="primary-button" onClick={() => onFinish(include)}>{copy('questionNotes.exportTitle')}</button>
      </footer>
    </section>
  </div>, documentTarget.querySelector('.app-shell') ?? documentTarget.body)
}
