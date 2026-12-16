import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { ConversationHit } from './conversation-search'

interface AnswerLocation {
  session: string
  turnId?: string
  sourceOpen: boolean
  anchor: 'citation' | 'source' | 'quote'
  ordinal: number
  top: number
  query: string
  index: number
  expanded: boolean
}

const anchors = {
  citation: '.answer-text button.citation-valid',
  source: '.answer-source-item > button',
  quote: '.source-card > button'
}

// PassagePreview returns focus to its trigger before navigation. Its ordinal
// identifies the exact inline reference even when the same [Pn] occurs twice.
export function captureLocation(list: HTMLElement, session: string, query: string, index: number, expanded: boolean): AnswerLocation | null {
  const trigger = list.ownerDocument.activeElement
  if (!trigger || !list.contains(trigger)) return null
  const turn = trigger.closest<HTMLElement>('[data-turn-id]')
  const anchor = !turn ? 'quote' : trigger.closest('.answer-sources') ? 'source' : 'citation'
  const ordinal = Array.from((turn ?? list).querySelectorAll(anchors[anchor])).indexOf(trigger)
  if (ordinal < 0) return null
  return {
    session, turnId: turn?.dataset.turnId, sourceOpen: !!turn?.querySelector('.answer-sources[open]'),
    anchor, ordinal, top: trigger.getBoundingClientRect().top - list.getBoundingClientRect().top,
    query, index, expanded
  }
}

export function restoreLocation(list: HTMLElement, location: AnswerLocation): HTMLButtonElement | undefined {
  const turn = location.turnId
    ? Array.from(list.querySelectorAll<HTMLElement>('[data-turn-id]')).find((item) => item.dataset.turnId === location.turnId)
    : list
  const trigger = turn?.querySelectorAll<HTMLButtonElement>(anchors[location.anchor])[location.ordinal]
  if (!trigger) return
  const top = Math.max(0, Math.min(location.top, list.clientHeight - trigger.getBoundingClientRect().height))
  list.scrollTop += trigger.getBoundingClientRect().top - list.getBoundingClientRect().top - top
  return trigger
}

// Each full workspace owns one pending return. No DOM nodes, answer bodies
// or positions are persisted in a book session.
export function useAnswerReturn() {
  const capture = useRef<(() => AnswerLocation | null) | null>(null)
  const [saved, setSaved] = useState<AnswerLocation | null>(null)
  const [requested, setRequested] = useState<{ session: string; hit: ConversationHit } | null>(null)
  const remember = useCallback(() => setSaved(capture.current?.() ?? null), [])
  const clear = useCallback(() => setSaved(null), [])
  const openHit = useCallback((session: string, hit: ConversationHit) => {
    // An explicit result selection takes precedence over returning from the reader.
    setSaved(null)
    setRequested({ session, hit })
  }, [])
  const consumeHit = useCallback(() => setRequested(null), [])
  return { capture, saved, remember, clear, requested, openHit, consumeHit }
}

export type AnswerReturn = ReturnType<typeof useAnswerReturn>
export interface AnswerSearchOptions {
  session: string
  target: HTMLElement | null
  history?: AnswerReturn
}

// ConversationPane and WorkbenchConversation remount on session changes.
// Only consume a snapshot on entry, never while leaving for the book.
export function useInitialLocation(options: AnswerSearchOptions | undefined, turns: readonly { id: string }[]) {
  const [initial] = useState(() => {
    const saved = options?.history?.saved
    if (!saved || saved.session !== options?.session || (saved.turnId && !turns.some((turn) => turn.id === saved.turnId))) return null
    return saved
  })
  const clear = options?.history?.clear
  useLayoutEffect(() => { clear?.() }, [clear])
  return initial
}

export type InitialLocation = ReturnType<typeof useInitialLocation>
