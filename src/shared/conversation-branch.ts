import { MAX_ARCHIVE_TURNS, RECENT_BOOK_SESSION_LIMIT, type BookSessionSummary, type ConversationBranch } from './contracts'
import { copy } from './copy'

export function branchLabel(branch: ConversationBranch): string {
  return copy('branch.label', { number: branch.at, question: branch.question })
}

export function branchVictim(records: BookSessionSummary[], sourceId: string): BookSessionSummary | undefined {
  if (records.length < RECENT_BOOK_SESSION_LIMIT) return undefined
  return records.filter((record) => record.conversationId !== sourceId).at(-1)
}

export function archiveAtLimit(tab: { kind: 'archive' | 'live'; turns: readonly { status: string }[]; branch?: ConversationBranch }): boolean {
  return tab.kind === 'archive' && tab.turns.filter((turn) => turn.status === 'completed').length -
    (tab.branch?.inherited ?? 0) >= MAX_ARCHIVE_TURNS
}

export function newTurnCount(record: { turns: readonly unknown[]; branch?: ConversationBranch }): number {
  return Math.max(0, record.turns.length - (record.branch?.inherited ?? 0))
}
