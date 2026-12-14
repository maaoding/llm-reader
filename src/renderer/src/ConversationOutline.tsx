import { ListOrdered } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { limitText } from '@shared/book-context'
import { copy } from '@shared/copy'
import type { ConversationTurn } from './conversation-session'

export type OutlineTurn = Pick<ConversationTurn, 'id' | 'question' | 'status'> &
  Partial<Pick<ConversationTurn, 'action' | 'actionLabel'>>

function title(turn: OutlineTurn): string {
  if (turn.action && turn.action !== 'ask' && turn.actionLabel) return turn.actionLabel
  if (turn.question === copy('assistant.questionExplain')) return copy('assistant.actionExplain')
  if (turn.question === copy('assistant.questionContext')) return copy('assistant.actionContext')
  const question = turn.question.trim().replace(/\s+/gu, ' ')
  const excerpt = limitText(question, 160)
  return excerpt.length < question.length ? excerpt + '…' : excerpt || turn.actionLabel || copy('assistant.actionAsk')
}

function visibleTurn(list: HTMLElement): string | undefined {
  const cards = list.querySelectorAll<HTMLElement>('[data-turn-id]')
  if (list.scrollTop > 0 && list.scrollHeight - list.scrollTop - list.clientHeight <= 1) {
    return cards[cards.length - 1]?.dataset.turnId
  }
  const line = list.getBoundingClientRect().top + Math.min(72, list.clientHeight * 0.2)
  let current = cards[0]
  for (const card of cards) {
    if (card.getBoundingClientRect().top > line) break
    current = card
  }
  return current?.dataset.turnId
}

function revealTurn(list: HTMLElement, card: HTMLElement) {
  const answer = card.querySelector<HTMLElement>('.answer-card')
  const top = card.getBoundingClientRect().top - 16
  // Even a multi-page question should leave the first lines of its answer in view.
  const start = answer ? Math.max(top, answer.getBoundingClientRect().top - list.clientHeight * 0.36) : top
  list.scrollTop += start - list.getBoundingClientRect().top
  if (answer?.animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    answer.animate([{ borderColor: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }, {}],
      { duration: 580, easing: 'ease-out' })
  }
}

export function ConversationOutline({ turns, list, onJump }: {
  turns: readonly OutlineTurn[]
  list: RefObject<HTMLDivElement | null>
  onJump: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const lastJump = useRef<{ id: string; top: number } | null>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const panelId = useId()
  const label = copy('assistant.conversationOutline')
  const open = current !== null

  useLayoutEffect(() => {
    if (!open) return
    const selected = panel.current?.querySelector<HTMLButtonElement>('[aria-current]')
    selected?.focus({ preventScroll: true })
    selected?.scrollIntoView?.({ block: 'nearest' })
  }, [open])

  useEffect(() => {
    const host = root.current
    if (!open || !host) return
    const dismiss = (event: Event) => {
      if (!event.composedPath().includes(host)) setCurrent(null)
    }
    const doc = host.ownerDocument
    doc.addEventListener('pointerdown', dismiss)
    doc.addEventListener('focusin', dismiss)
    return () => {
      doc.removeEventListener('pointerdown', dismiss)
      doc.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function toggle() {
    const node = list.current
    if (!node || open) { setCurrent(null); return }
    // Several short turns at the end may share the same clamped scroll position.
    const last = lastJump.current
    setCurrent(last && last.top === node.scrollTop && turns.some((turn) => turn.id === last.id)
      ? last.id : visibleTurn(node) ?? turns[0].id)
  }

  function close() {
    setCurrent(null)
    trigger.current?.focus({ preventScroll: true })
  }

  function jump(id: string) {
    close()
    const node = list.current
    if (!node) return
    const card = Array.from(node.querySelectorAll<HTMLElement>('[data-turn-id]')).find((turn) => turn.dataset.turnId === id)
    if (!card) return
    revealTurn(node, card)
    lastJump.current = { id, top: node.scrollTop }
    onJump()
  }

  return <div className="conversation-outline" ref={root} onKeyDown={(event) => {
    if (!open || event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(panel.current!.querySelectorAll('button'))
    const index = items.indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1)
    items[next]?.focus()
  }}>
    <button ref={trigger} type="button" className="icon-button" data-testid="conversation-outline-open"
      aria-expanded={open} aria-controls={panelId} aria-label={label} title={label} onClick={toggle}>
      <ListOrdered size={17} aria-hidden="true" />
    </button>
    {open && <nav ref={panel} id={panelId} className="conversation-outline-panel" data-testid="conversation-outline" aria-label={label}>
      <div><strong>{label}</strong><small>{copy('assistant.recentSessionTurns', { count: turns.length })}</small></div>
      <ol>
        {turns.map((turn, index) => {
          const text = title(turn)
          return <li key={turn.id}><button type="button" aria-current={current === turn.id ? 'location' : undefined}
            title={text} onClick={() => jump(turn.id)}>
            <span>{index + 1}</span><span>{text}</span>
          </button></li>
        })}
      </ol>
    </nav>}
  </div>
}
