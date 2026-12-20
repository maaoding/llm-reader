import { randomUUID } from 'node:crypto'
import { MAX_SESSION_TURNS, type BranchRequest, type BranchResult, type ConversationBranch } from '@shared/contracts'
import { branchLabel, branchVictim } from '@shared/conversation-branch'
import { copy } from '@shared/copy'
import { limitText } from '@shared/book-context'
import { AppError } from './errors'
import type { AppDatabase } from './database'

function unavailable(): never {
  throw new AppError('BRANCH_UNAVAILABLE', copy('branch.failed'))
}

function marker(at: number, question: string, inherited: number, turnId?: string): ConversationBranch {
  return { at, question: limitText(question.replace(/\s+/gu, ' ').trim(), 70), inherited, ...(turnId ? { turnId } : {}) }
}

/** Run synchronously against the last acknowledged source, without any model or retrieval calls. */
export function createConversationBranch(db: AppDatabase, input: BranchRequest): BranchResult {
  if (input.kind === 'live') {
    const source = db.getRecentBookSession(input.bookId, input.conversationId)
    if (!source || db.getBookSession(input.bookId)?.conversationId !== input.conversationId) unavailable()
    const index = source.turns.findIndex((item) => item.id === input.turnId)
    // The active view may still show older turns outside the 20-turn disk window.
    const { earlier } = input
    if (!earlier && index + 1 !== input.at) unavailable()
    const turns = source.turns.slice(0, index + 1)
    if (earlier) {
      const olderCount = earlier.turns.length - turns.length
      if (earlier.bookId !== source.bookId || earlier.conversationId !== source.conversationId ||
          source.turns.length !== MAX_SESSION_TURNS || earlier.turns.length !== Math.min(input.at, MAX_SESSION_TURNS) ||
          olderCount < 0 || turns.some((saved, i) => saved.id !== earlier.turns[olderCount + i].id)) unavailable()
      // The in-memory window can extend a disk snapshot, never substitute an
      // altered or failed answer for an overlapping turn that was already saved.
      const older = earlier.turns.slice(0, olderCount)
      if (older.some((item) => source.turns.some((saved) => saved.id === item.id))) unavailable()
      turns.unshift(...older)
    }
    const last = turns.at(-1)
    if (!last || last.id !== input.turnId || last.status !== 'completed' || !last.answer.trim()) unavailable()
    const victim = branchVictim(db.listRecentBookSessions(source.bookId), source.conversationId)
    if ((victim?.conversationId ?? null) !== input.evictId) unavailable()
    const selection = last.context ? last.context.selection : last.selection ?? null
    const branch = marker(input.at, last.question, turns.length, last.id)
    const record = db.upsertBookSession({
      bookId: source.bookId, conversationId: randomUUID(), scope: selection ? 'selection' : 'book', selection,
      draft: '', turns, persona: last.persona ?? null, webSearch: last.context?.webSearch ? 'auto' : 'off',
      updatedAt: new Date().toISOString(), branch
    }, input.evictId)
    return { kind: 'live', record }
  }

  if (input.kind === 'archive') {
    const [source] = db.readInsightArchives([input.insightId])
    if (!source) unavailable()
    const history = source.history.length >= 2 ? source.history : [
      { role: 'user' as const, content: source.question },
      { role: 'assistant' as const, content: source.answer, model: source.model, context: source.context }
    ]
    const messages = history.slice(0, input.at * 2)
    const answer = messages.at(-1)
    if (messages.length !== input.at * 2 || !answer || answer.role !== 'assistant' || !answer.content.trim() ||
        answer.content !== input.answer || messages.at(-2)?.content !== input.question ||
        messages.some((message, i) => message.role !== (i % 2 ? 'assistant' : 'user'))) unavailable()
    const first = messages[1]
    const context = first.context ?? source.context
    const id = randomUUID()
    const child = db.insertInsight(id, {
      bookId: source.bookId, conversationId: randomUUID(), question: messages[0].content, answer: first.content,
      model: first.model ?? source.model, selection: context ? context.selection : source.selection,
      context, persona: answer.persona ?? null, webSearch: answer.context?.webSearch ? 'auto' : 'off'
    }, new Date().toISOString(), { branch: marker(input.at, input.question, input.at), messages })
    return { kind: 'archive', record: { ...child, book: source.book } }
  }

  const source = db.getWorkbench(input.id)
  if (!source) unavailable()
  const index = source.turns.findIndex((turn) => turn.id === input.turnId)
  const last = source.turns[index]
  if (!last || last.status !== 'completed' || !last.answer.trim()) unavailable()
  const available = last.bookIds.filter((id) => db.getStoredBook(id))
  const missing = last.bookIds.filter((id) => !available.includes(id))
  if (missing.length !== input.missingBookIds.length || missing.some((id) => !input.missingBookIds.includes(id))) unavailable()
  const turns = source.turns.slice(0, index + 1).map((turn) => turn.status === 'queued' || turn.status === 'streaming'
    ? { ...turn, status: 'error' as const, error: copy('workbench.interrupted') } : turn)
  const branch = marker(turns.length, last.question, turns.length, last.id)
  return { kind: 'workbench', record: db.createWorkbench(branchLabel(branch).slice(0, 120), available, { branch, turns }) }
}
