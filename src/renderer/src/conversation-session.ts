import { isPdfImageRegion, MAX_HISTORY_MESSAGE_LENGTH, MAX_SESSION_TURNS, type ArchivedChatMessage, type BookRecord, type BookSessionRecord, type BookSessionTurn, type ChatMessage, type ContextSnapshot, type InsightArchiveRecord, type LlmAction, type LlmUsage, type PersonaSelection, type ReaderSource, type SavedInsight, type SaveBookSessionInput } from '@shared/contracts'
import { limitText } from '@shared/book-context'
import type { ConversationBranch, QuestionNote } from '@shared/contracts'
import { branchLabel } from '@shared/conversation-branch'
import type { WorkbenchTurn } from '@shared/contracts'
import { copy } from '@shared/copy'

type TurnStatus = 'queued' | 'streaming' | 'completed' | 'error'

export interface ConversationTurn {
  branchPoint?: ConversationBranch
  /** Keep the saved turn available until the main process accepts its replay. */
  replacing?: ConversationTurn
  id: string
  requestId: string
  selection: ReaderSource | null
  context?: ContextSnapshot
  action: LlmAction
  actionLabel: string
  question: string
  answer: string
  model: string
  status: TurnStatus
  usage?: LlmUsage
  /** 真正开始生成的时刻，仅用于测耗时，不落库。 */
  startedAt?: number
  durationMs?: number
  error?: string
  saved?: boolean
  persona?: PersonaSelection | null
  webSearchPhase?: 'deciding' | 'searching'
}

type ConversationTabKind = 'live' | 'archive'

export interface ConversationTab {
  branch?: ConversationBranch
  /** In-memory composer state, deliberately excluded from autosaves. */
  draftNotes?: QuestionNote[]
  id: string
  conversationId: string
  kind: ConversationTabKind
  bookId: string
  title: string
  selection: ReaderSource | null
  scope: 'selection' | 'book'
  turns: ConversationTurn[]
  draft: string
  persona: PersonaSelection | null
  webSearch: import('@shared/contracts').WebSearchMode
  insightId?: string
}

export function streamingRequestId(tab: ConversationTab | undefined): string | null {
  return tab?.turns.find((turn) => turn.status === 'streaming' || turn.status === 'queued')?.requestId ?? null
}

// Only shorten the copy sent as follow-up context. A code point takes at most
// two UTF-16 units, so we need not expand an entire multi-megabyte answer.
export function followupHistory(turns: Pick<ConversationTurn, 'question' | 'answer'>[]) {
  const history: ChatMessage[] = []
  let historyCandidateTruncated = false
  for (const { question, answer } of turns) {
    const content = answer.length <= MAX_HISTORY_MESSAGE_LENGTH ? answer
      : Array.from(answer.slice(-2 * MAX_HISTORY_MESSAGE_LENGTH)).slice(-MAX_HISTORY_MESSAGE_LENGTH).join('')
    historyCandidateTruncated ||= content.length < answer.length
    history.push({ role: 'user', content: question }, { role: 'assistant', content })
  }
  return { history, historyCandidateTruncated }
}

export function workbenchHistory(turns: WorkbenchTurn[], bookIds: string[]) {
  return followupHistory(turns.filter((turn) => turn.status === 'completed' && turn.answer &&
    turn.bookIds.every((id) => bookIds.includes(id))).slice(-15))
}

function turnsFromInsight(insight: SavedInsight): ConversationTurn[] {
  const history = insight.history.length >= 2
    ? insight.history
    : [
        { role: 'user' as const, content: insight.question },
        { role: 'assistant' as const, content: insight.answer, model: insight.model }
      ]
  const turns: ConversationTurn[] = []
  for (let index = 0; index < history.length; index += 1) {
    const message = history[index]
    if (message.role !== 'user') continue
    const answer = history[index + 1]?.role === 'assistant' ? history[index + 1] : null
    if (!answer) continue
    turns.push({
      ...(insight.branch?.inherited === turns.length + 1 ? { branchPoint: insight.branch } : {}),
      id: `insight-${insight.id}-${turns.length}`,
      requestId: `insight-${insight.id}-${turns.length}`,
      selection: answer.context ? answer.context.selection : turns.length === 0 ? insight.selection : null,
      // A legacy follow-up without its own snapshot cannot claim the first turn's evidence.
      context: answer.context ?? (turns.length === 0 ? insight.context : undefined),
      action: 'ask',
      actionLabel: turns.length === 0 ? copy('assistant.insightLabel') : copy('assistant.insightFollowupLabel'),
      question: message.content,
      answer: answer.content,
      model: answer.model || insight.model,
      persona: answer.persona ?? null,
      status: 'completed',
      saved: true
    })
    index += 1
  }
  return turns
}

function compactTabTitle(value: string, fallback: string): string {
  const compact = Array.from(value.replace(/\s+/gu, ' ').trim()).slice(0, 18).join('')
  return compact || fallback
}

export function createLiveTab(book: BookRecord, persona: PersonaSelection | null, webSearch: import('@shared/contracts').WebSearchMode = 'off'): ConversationTab {
  return {
    id: `live-${book.id}`,
    conversationId: crypto.randomUUID(),
    kind: 'live',
    bookId: book.id,
    title: book.title,
    selection: null,
    scope: 'book',
    turns: [],
    draft: '',
    persona,
    webSearch
  }
}

export function savedSessionFields(record: BookSessionRecord): Pick<ConversationTab, 'conversationId' | 'scope' | 'selection' | 'draft' | 'turns' | 'persona' | 'webSearch' | 'branch'> {
  return {
    branch: record.branch,
    conversationId: record.conversationId,
    scope: record.scope,
    selection: record.selection,
    draft: record.draft,
    turns: record.turns.map((turn) => ({ ...turn, requestId: '', selection: turn.selection ?? null, context: turn.context ?? undefined,
      ...(turn.id === record.branch?.turnId ? { branchPoint: record.branch } : {}) })),
    persona: record.persona ?? null,
    webSearch: record.webSearch ?? 'off'
  }
}

export function createArchiveTab(insight: InsightArchiveRecord): ConversationTab {
  const turns = turnsFromInsight(insight)
  const latest = turns.at(-1)
  return {
    id: `archive-${insight.id}`,
    conversationId: insight.conversationId,
    kind: 'archive',
    branch: insight.branch,
    bookId: insight.bookId,
    title: compactTabTitle(insight.branch ? branchLabel(insight.branch) : insight.question || (insight.selection && !isPdfImageRegion(insight.selection) ? insight.selection.quote : '') || '', copy('assistant.insightLabel')),
    selection: latest ? latest.selection : insight.selection,
    scope: (latest ? latest.selection : insight.selection) ? 'selection' : 'book',
    turns,
    draft: '',
    persona: insight.persona ?? null,
    webSearch: insight.webSearch ?? 'off',
    insightId: insight.id
  }
}

export function historyFromTurns(turns: ConversationTurn[]): ArchivedChatMessage[] {
  return turns
    .filter((turn) => turn.status === 'completed' && turn.answer)
    .flatMap((turn) => [
      { role: 'user' as const, content: turn.question },
      { role: 'assistant' as const, content: turn.answer, model: turn.model || undefined, context: turn.context, ...(turn.persona ? { persona: turn.persona } : {}) }
    ])
}

type FinishedTurn = ConversationTurn & { status: 'completed' | 'error' }
export type SessionSnapshot = Omit<SaveBookSessionInput, 'turns'> & { turns: FinishedTurn[] }

// Turns are replaced on edit. Retain only the finished turns that can be saved,
// without copying their answers or holding on to a streaming turn.
export function sessionSnapshot(tab: ConversationTab): SessionSnapshot {
  const turns: FinishedTurn[] = []
  for (let index = tab.turns.length - 1; index >= 0 && turns.length < MAX_SESSION_TURNS; index--) {
    const turn = tab.turns[index].replacing ?? tab.turns[index]
    if (turn.status === 'completed' || turn.status === 'error') turns.push(turn as FinishedTurn)
  }
  // Keep scope and selection consistent even while the user is changing scope.
  const selection = tab.scope === 'selection' ? tab.selection : null
  return {
    bookId: tab.bookId,
    conversationId: tab.conversationId,
    scope: selection ? 'selection' : 'book',
    selection,
    draft: tab.draft,
    turns: turns.reverse(),
    webSearch: tab.webSearch,
    ...(tab.persona ? { persona: tab.persona } : {})
  }
}

export function sameSession(a: SessionSnapshot, b: SessionSnapshot): boolean {
  return a.bookId === b.bookId && a.conversationId === b.conversationId && a.scope === b.scope &&
    a.selection === b.selection && a.persona === b.persona && a.draft === b.draft && a.webSearch === b.webSearch &&
    a.turns.length === b.turns.length && a.turns.every((turn, index) => turn === b.turns[index])
}

// Only project the IPC fields at write time. Answers stay complete.
export function sessionPayload(snapshot: SessionSnapshot): SaveBookSessionInput {
  return {
    ...snapshot,
    turns: snapshot.turns.map((turn): BookSessionTurn => ({
      id: turn.id,
      action: turn.action,
      actionLabel: turn.actionLabel,
      question: turn.question,
      answer: turn.answer,
      model: turn.model,
      status: turn.status,
      ...(turn.saved ? { saved: true } : {}),
      ...(turn.error ? { error: limitText(turn.error, 2_000) } : {}),
      ...(turn.usage ? { usage: turn.usage } : {}),
      ...(turn.durationMs === undefined ? {} : { durationMs: Math.round(turn.durationMs) }),
      selection: turn.selection,
      context: turn.context ?? null,
      ...(turn.persona ? { persona: turn.persona } : {})
    }))
  }
}

