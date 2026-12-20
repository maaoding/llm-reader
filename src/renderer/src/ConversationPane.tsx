import { memo, useCallback, useId, useLayoutEffect, useRef, type FormEvent, type ReactNode, type RefObject } from 'react'
import { AlertCircle, ArrowLeft, BookOpen, Bookmark, BookmarkCheck, Copy, PenLine, RefreshCw, Sparkles } from 'lucide-react'
import { isPdfImageRegion, type BookAnalysisState, type ReaderSource, type ProviderSettings } from '@shared/contracts'
import { copy, getCopyLanguage, type UiLanguage } from '@shared/copy'
import type { ConversationTab, ConversationTurn } from './conversation-session'
import { Select } from './Select'
import { AssistantComposer } from './AssistantComposer'
import { AnswerScroll } from './AnswerScroll'
import { EmptyState } from './EmptyState'
import { useInitialLocation, type AnswerSearchOptions } from './use-answer-return'
import { QuestionBubble } from './QuestionBubble'
import { AnswerText } from './AnswerText'
import { AnswerMetadata } from './AnswerMetadata'
import { EvidenceSources } from './EvidenceSources'
import { DeferredDetails } from './DeferredDetails'
import { WebSources } from './WebSources'
import { useConversationMarkdown } from './use-conversation-markdown'
import { ConversationMarkdownTools, ConversationMarkdownFallback } from './ConversationMarkdownActions'
import type { MarkdownBook } from './conversation-markdown'
import { QuestionNoteSnapshot, type RegenerateWithNotes } from './QuestionNotes'
import { useQuestionNotes } from './use-question-notes'
import { BranchButton } from './BranchButton'
import { MAX_ARCHIVE_TURNS } from '@shared/contracts'
import { branchLabel } from '@shared/conversation-branch'
import type { QuestionNote } from '@shared/contracts'

export function AssistantContextControls({ tab, state, busy, onScope }: { tab?: ConversationTab; state?: BookAnalysisState; busy: boolean; onScope: (scope: 'selection' | 'book') => void }) {
  if (!tab) return null
  return <div className="assistant-context-bar">
    <div className="analysis-scope" role="group" aria-label={copy('analysis.scopeLabel')}>
      <button type="button" aria-pressed={tab.scope === 'selection'} disabled={busy} onClick={() => onScope('selection')}>{copy('analysis.selection')}</button>
      <button type="button" data-testid="scope-book" aria-pressed={tab.scope === 'book'} disabled={busy} onClick={() => onScope('book')}>{copy('analysis.book')}</button>
    </div>
    <small>{tab.scope === 'selection' ? copy(tab.selection ? 'assistant.selectionReady' : 'assistant.selectionPending') : copy(`preparation.document.${state?.document?.status ?? 'empty'}`)}</small>
  </div>
}

export function AssistantScopeControls({ tab, busy, onScope }: { tab: ConversationTab; busy: boolean; onScope: (scope: 'selection' | 'book') => void }) {
  const tooltipId = useId()
  const lastTurn = tab.turns.at(-1)
  const context = lastTurn?.status === 'completed' ? lastTurn.context : undefined
  const history = context?.historySummary
  const source = context?.selection && isPdfImageRegion(context.selection)
    ? copy('visual.source', { page: context.selection.pageNumber })
    : context ? copy(context.scope === 'book' ? 'analysis.book' : 'analysis.selection') : ''
  const summary = context ? copy('assistant.contextSummary', { source: context.selection && isPdfImageRegion(context.selection)
    ? source : copy('assistant.contextPassages', { count: context.passages.length }) }) : ''
  const hint = context && history ? [
    copy('assistant.contextHintTitle'),
    source,
    ...(context.selection && isPdfImageRegion(context.selection) ? [] : [copy('assistant.contextPassages', { count: context.passages.length })]),
    copy('assistant.contextHistory', { count: history.includedMessages }),
    ...(history.truncated ? [copy('assistant.contextTruncated')] : [])
  ].join(' · ') : ''
  return <div className="composer-scope-controls">
    <Select className="analysis-scope" data-testid="composer-scope" aria-label={copy('analysis.scopeLabel')} value={tab.scope} disabled={busy}
      onChange={(event) => onScope(event.target.value as 'selection' | 'book')}>
      <option value="selection">{copy('analysis.selection')}</option>
      <option value="book">{copy('analysis.book')}</option>
    </Select>
    {hint && <span className="composer-context-summary" tabIndex={0} aria-label={hint} aria-describedby={tooltipId}>
      <span className="assistant-context-hint" data-testid="assistant-context-hint">{summary}</span>
      <span id={tooltipId} className="composer-tooltip" role="tooltip">{hint}</span>
    </span>}
  </div>
}

const ConversationAnswer = memo(function ConversationAnswer({ turn, model, bookTitle, onNavigate, sourceOpen, uiLanguage, documentTarget }: {
  turn: ConversationTurn
  model: string
  bookTitle?: string
  onNavigate: (anchor: string, chapterTitle?: string) => void
  sourceOpen: boolean
  uiLanguage: UiLanguage
  documentTarget: Document
}) {
  const context = turn.context
  const navigate = useCallback((anchor: string, _bookId?: string, chapterTitle?: string): void => {
    onNavigate(anchor, chapterTitle ?? context?.passages.find((passage) => passage.anchor === anchor)?.chapterTitle ??
      (turn.selection && !isPdfImageRegion(turn.selection) ? turn.selection.chapterTitle : undefined))
  }, [context, onNavigate, turn.selection])
  return <>
    <div className="answer-label"><span><Sparkles size={13} /></span><strong className="answer-model" title={turn.model || model || copy('assistant.modelUnavailable')}>{turn.model || model || copy('assistant.modelUnavailable')}</strong></div>
    {context?.personalNotes && <QuestionNoteSnapshot notes={context.personalNotes} />}
    {context && !isPdfImageRegion(context.selection) && <DeferredDetails initiallyOpen={sourceOpen} className="answer-sources" summary={copy('analysis.sourceCount', { count: context.passages.length })}>{() => <>
      {context.webSearch && <strong>{copy('webSearch.bookSourcesTitle')}</strong>}
      {context.coverage.total > 0 && <p className="field-hint">{copy('analysis.coverage', context.coverage)}</p>}
      {context.rerank && <p className="field-hint" data-testid="rerank-result">{copy(context.rerank.status === 'applied' ? 'rerank.applied' : context.rerank.status === 'fallback' ? 'rerank.fallback' : 'rerank.skipped')}</p>}
      <EvidenceSources passages={context.passages} context={context} bookTitle={bookTitle} onNavigate={onNavigate} uiLanguage={uiLanguage} />
    </>}</DeferredDetails>}
    {turn.context?.webSearch && <WebSources context={turn.context} uiLanguage={uiLanguage} />}
    {turn.answer ? <AnswerText text={turn.answer} selection={turn.selection} context={turn.context} bookTitle={bookTitle} onNavigate={navigate} uiLanguage={uiLanguage} documentTarget={documentTarget} />
      : turn.status === 'streaming' ? <div className="answer-thinking"><i /><i /><i /><span>{copy(turn.webSearchPhase === 'deciding' ? 'webSearch.deciding' : turn.webSearchPhase === 'searching' ? 'webSearch.searching' : 'assistant.thinking')}</span></div>
        : turn.status === 'queued' ? <div className="answer-thinking is-queued"><span>{copy('assistant.queued')}</span></div> : null}
    {turn.status === 'streaming' && turn.answer && <span className="stream-caret" aria-label={copy('assistant.generatingAria')} />}
    {turn.error && <div className={`turn-error ${turn.answer ? 'is-muted' : ''}`}><AlertCircle size={14} />{turn.error}</div>}
  </>
})

const ConversationTurnCard = memo(function ConversationTurnCard({
  turn, model, bookTitle, isLatest, sourceOpen, uiLanguage, documentTarget, onNavigate,
  onSave, onRegenerate, onEditQuestion, canRegenerate, onCopy, canCopy, branchControl
}: {
  turn: ConversationTurn
  model: string
  bookTitle?: string
  isLatest: boolean
  sourceOpen: boolean
  uiLanguage: UiLanguage
  documentTarget: Document
  onNavigate: (anchor: string, chapterTitle?: string) => void
  onSave?: (turn: ConversationTurn) => void
  onRegenerate?: (turnId: string) => void
  onEditQuestion?: (turnId: string) => void
  canRegenerate: boolean
  onCopy?: (turnId: string, trigger: HTMLElement) => void
  canCopy: boolean
  branchControl?: ReactNode
}): ReactNode {
  return (
    <article className={`conversation-turn is-${turn.status}`} data-turn-id={turn.id}>
      <QuestionBubble action={turn.action} label={turn.actionLabel} question={turn.question} />
      <div className="answer-card" data-testid={isLatest ? 'answer-current' : undefined}>
        <ConversationAnswer turn={turn} model={model} bookTitle={bookTitle} onNavigate={onNavigate} sourceOpen={sourceOpen} uiLanguage={uiLanguage} documentTarget={documentTarget} />
        {turn.status === 'error' && onRegenerate && (
          <div className="answer-retry-actions">
            <button data-testid="answer-regenerate" type="button" disabled={!canRegenerate} onClick={() => onRegenerate(turn.id)}><RefreshCw size={13} />{copy('assistant.regenerate')}</button>
          </div>
        )}
        {(turn.status === 'completed' || (turn.status === 'error' && onCopy)) && (
          <footer className="answer-footer">
            {turn.status === 'completed' && <AnswerMetadata usage={turn.usage} durationMs={turn.durationMs} />}
            {turn.status === 'completed' && (onRegenerate || onEditQuestion) && (
              <span className="answer-retry-actions">
                {onRegenerate && <button data-testid="answer-regenerate" type="button" disabled={!canRegenerate} onClick={() => onRegenerate(turn.id)}><RefreshCw size={13} />{copy('assistant.regenerate')}</button>}
                {onEditQuestion && <button data-testid="answer-edit-question" type="button" onClick={() => onEditQuestion(turn.id)}><PenLine size={13} />{copy('assistant.editQuestion')}</button>}
              </span>
            )}
            {branchControl}
            {onCopy && <button type="button" data-testid="answer-copy" disabled={!canCopy}
              onClick={(event) => onCopy(turn.id, event.currentTarget)}><Copy size={14} />{copy('conversationMarkdown.copyTurn')}</button>}
            {turn.status === 'completed' && onSave && (
              <button data-testid={isLatest ? 'answer-save' : undefined} className={`answer-save${turn.saved ? ' is-saved' : ''}`} type="button" onClick={() => onSave(turn)} disabled={turn.saved}>
                {turn.saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}{turn.saved ? copy('assistant.saved') : copy('assistant.save')}
              </button>
            )}
          </footer>
        )}
      </div>
      {turn.branchPoint && <p className="conversation-branch-marker">{copy('branch.marker', { number: turn.branchPoint.at })}</p>}
    </article>
  )
})

export function ConversationPane({
  noteTab, onNotesChange, onBranch,
  markdownBook,
  bookTitle = markdownBook?.title,
  markdownToolsTarget,
  documentTarget = document,
  conversationSelection,
  turns,
  provider,
  activeRequestId,
  draft,
  canAsk,
  followupRef,
  onDraftChange,
  onNavigate,
  onSave,
  onCancel,
  onSubmit,
  scope = 'selection',
  controls,
  scopeControls,
  composerControls,
  emptyState,
  completionHint,
  showSave = true,
  blockedReason = '',
  onResolve,
  resolveLabel,
  search,
  onRegenerate,
  onEditQuestion,
  canRegenerate = false
}: {
  conversationSelection: ReaderSource | null
  markdownBook?: MarkdownBook
  noteTab?: ConversationTab
  onNotesChange?: (notes: QuestionNote[]) => void
  onBranch?: (tab: ConversationTab, turnId: string, evictId: string | null) => Promise<void>
  bookTitle?: string
  markdownToolsTarget?: HTMLElement | null
  documentTarget?: Document
  scope?: 'selection' | 'book'
  controls?: ReactNode
  scopeControls?: ReactNode
  composerControls?: ReactNode
  emptyState?: ReactNode
  completionHint?: ReactNode
  turns: ConversationTurn[]
  provider: ProviderSettings
  activeRequestId: string | null
  search?: AnswerSearchOptions
  onRegenerate?: RegenerateWithNotes
  onEditQuestion?: (turnId: string) => void
  canRegenerate?: boolean
  draft: string
  canAsk: boolean
  followupRef: RefObject<HTMLTextAreaElement | null>
  onDraftChange: (value: string) => void
  onNavigate: (anchor: string, chapterTitle?: string) => void
  onSave?: (turn: ConversationTurn) => void
  showSave?: boolean
  blockedReason?: string
  onResolve?: (trigger: HTMLButtonElement) => void
  resolveLabel?: string
  onCancel: () => void
  onSubmit: (event: FormEvent) => void
}): ReactNode {
  const selectedPassageCount = conversationSelection && !isPdfImageRegion(conversationSelection) ? conversationSelection.passages.length : 0
  const markdown = useConversationMarkdown(markdownBook, turns, activeRequestId)
  const notes = useQuestionNotes(noteTab, documentTarget, onNotesChange, onSubmit, onRegenerate)
  const latestCopyTurn = useRef(markdown.copyTurn)
  useLayoutEffect(() => { latestCopyTurn.current = markdown.copyTurn }, [markdown.copyTurn])
  const copyTurn = useCallback((turnId: string, trigger: HTMLElement): void => {
    latestCopyTurn.current(turnId, trigger)
  }, [])
  const uiLanguage = getCopyLanguage()
  const initial = useInitialLocation(search, turns)
  const quote = scope !== 'book' && conversationSelection && !isPdfImageRegion(conversationSelection) ? conversationSelection.quote : undefined

  return (
    <>
      {markdownBook && <ConversationMarkdownTools controller={markdown} target={markdownToolsTarget} />}
      {controls}
      <AnswerScroll className="assistant-scroll" turns={turns} search={search} initial={initial} quote={quote}>
        {noteTab?.branch && <p className="conversation-branch-marker">{branchLabel(noteTab.branch)}
          {noteTab.kind === 'archive' && <small>{copy('branch.capacity', { inherited: noteTab.branch.inherited,
            remaining: MAX_ARCHIVE_TURNS - turns.filter((item) => item.status === 'completed').length + noteTab.branch.inherited })}</small>}</p>}
        {!conversationSelection && turns.length === 0 && emptyState}
        {!emptyState && !conversationSelection && turns.length === 0 && scope !== 'book' && (
          <EmptyState icon={<Sparkles size={21} />} title={copy('assistant.emptyTitle')} detail={copy('assistant.emptyDetail')} />
        )}
        {!emptyState && !conversationSelection && turns.length === 0 && scope === 'book' && <EmptyState icon={<BookOpen size={21} />} title={copy('assistant.bookEmptyTitle')} detail={copy('assistant.bookEmptyHint')} />}
        {conversationSelection && scope !== 'book' && (
          <div className="source-card">
            <div className="source-card-header"><span>{copy('assistant.sourceTitle')}</span><small>{isPdfImageRegion(conversationSelection) ? copy('visual.source', { page: conversationSelection.pageNumber }) : copy('assistant.sourceSummary', { chapter: conversationSelection.chapterTitle || copy('common.currentChapter'), count: selectedPassageCount })}</small></div>
            {isPdfImageRegion(conversationSelection) ? <p>{copy('visual.reviewHint')}</p> : <blockquote>“<span data-search-quote>{quote}</span>”</blockquote>}
            <button type="button" onClick={() => onNavigate(conversationSelection.anchor, isPdfImageRegion(conversationSelection) ? undefined : conversationSelection.chapterTitle)}><ArrowLeft size={13} />{copy('assistant.backToSource')}</button>
          </div>
        )}
        <div className="conversation-list" aria-live="polite">
          {turns.map((turn, index) => {
            const isLatest = index === turns.length - 1
            const canEdit = isLatest && !activeRequestId && !(noteTab?.kind === 'archive' && index < (noteTab.branch?.inherited ?? 0))
            return <ConversationTurnCard key={turn.id} turn={turn} isLatest={isLatest} model={provider.model} bookTitle={bookTitle}
              uiLanguage={uiLanguage} documentTarget={documentTarget} sourceOpen={!!initial?.sourceOpen && initial.turnId === turn.id}
              onNavigate={onNavigate} onSave={showSave ? onSave : undefined}
              branchControl={noteTab && onBranch && turn.status === 'completed' &&
                <BranchButton index={index} source={{ tab: noteTab, create: onBranch }} disabled={!!activeRequestId} />}
              onRegenerate={canEdit && onRegenerate ? notes.regenerate : undefined} onEditQuestion={canEdit ? onEditQuestion : undefined}
              canRegenerate={canEdit && canRegenerate} onCopy={markdownBook ? copyTurn : undefined}
              canCopy={markdown.canCopyTurn(turn)} />
          })}
        </div>
      </AnswerScroll>
      {turns.at(-1)?.status === 'completed' && completionHint}
      <AssistantComposer inputRef={followupRef} draft={draft} onDraftChange={onDraftChange}
        placeholder={scope === 'book' ? copy('analysis.bookQuestion') : conversationSelection ? (turns.length ? copy('assistant.placeholderFollowup') : copy('assistant.placeholderFirst')) : copy('assistant.placeholderNoSelection')}
        heading={scopeControls} controls={<>{composerControls}{notes.control}</>} blockedReason={blockedReason} resolveLabel={resolveLabel} onResolve={onResolve}
        canAsk={canAsk} busy={Boolean(activeRequestId)} onSubmit={notes.submit} onCancel={onCancel} />
      {markdownBook && <ConversationMarkdownFallback controller={markdown} documentTarget={documentTarget} />}
    </>
  )
}
