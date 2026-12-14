import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'
import { copy } from '@shared/copy'
import type { OutlineTurn } from './ConversationOutline'
import { ConversationSearch } from './ConversationSearch'
import type { AnswerSearchOptions, InitialLocation } from './use-answer-return'

const FOLLOW_DISTANCE = 60

function useAnswerScroll(turns: readonly OutlineTurn[]) {
  const list = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const lastTurn = useRef(turns.at(-1)?.id)
  const heldAt = useRef<number | null>(null)
  const [away, setAway] = useState(false)

  const measure = useCallback(() => {
    const node = list.current
    if (!node || !node.clientHeight) return
    if (heldAt.current === node.scrollTop) {
      setAway(node.scrollHeight - node.clientHeight - node.scrollTop > FOLLOW_DISTANCE)
      return
    }
    heldAt.current = null
    const next = node.scrollHeight - node.scrollTop - node.clientHeight <= FOLLOW_DISTANCE
    following.current = next
    setAway(!next)
  }, [])

  const hold = useCallback(() => {
    following.current = false
    heldAt.current = list.current?.scrollTop ?? null
    measure()
  }, [measure])

  const jump = useCallback(() => {
    heldAt.current = null
    following.current = true
    setAway(false)
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [])

  useLayoutEffect(() => {
    const node = list.current
    if (!node) return
    const latest = turns.at(-1)
    const submitted = latest && latest.id !== lastTurn.current &&
      (latest.status === 'queued' || latest.status === 'streaming')
    lastTurn.current = latest?.id
    if (submitted) {
      jump()
      return
    }

    if (following.current) node.scrollTop = node.scrollHeight
    else if (heldAt.current !== null || latest?.status !== 'streaming') measure()
  }, [turns, jump, measure])

  useLayoutEffect(() => {
    const node = list.current
    const Observer = node?.ownerDocument.defaultView?.ResizeObserver
    if (!node || !Observer) return
    const observer = new Observer(() => {
      if (following.current) node.scrollTop = node.scrollHeight
      else measure()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [measure])

  return { list, away, jump, measure, hold }
}

export function AnswerScroll({ turns, search, initial = null, quote, className, children }: {
  turns: readonly OutlineTurn[]
  search?: AnswerSearchOptions
  initial?: InitialLocation
  quote?: string
  className: 'assistant-scroll' | 'workbench-turns'
  children: ReactNode
}) {
  const { list, away, jump, measure, hold } = useAnswerScroll(turns)
  const streaming = turns.at(-1)?.status === 'streaming'
  return <div className="answer-scroll-frame">
    <div className={className} ref={list} onScroll={measure}>{children}</div>
    {search && <ConversationSearch {...search} initial={initial} list={list} turns={turns} quote={quote}
      workbench={className === 'workbench-turns'} hold={hold} />}
    {away && <button className="jump-to-latest" type="button" data-testid="jump-to-latest" onClick={jump}
      title={copy('assistant.jumpToLatest')}>
      {copy(streaming ? 'assistant.newContent' : 'assistant.jumpToLatest')}<ArrowDown size={15} aria-hidden="true" />
    </button>}
  </div>
}
