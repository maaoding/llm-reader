import { useCallback, useLayoutEffect, useRef, useState } from 'react'

// A single return per list. Neither DOM nodes nor result content survive navigation.
export interface ResultPosition {
  id: string
  query: string
  top: number
  scopeBookId?: string
  recentOrder?: readonly string[]
}

export function useResultReturn() {
  const [saved, remember] = useState<ResultPosition | null>(null)
  const clear = useCallback(() => remember(null), [])
  return { saved, remember, clear }
}

export type ResultReturn = ReturnType<typeof useResultReturn>

export function resultTop(item: HTMLElement, list: HTMLElement): number {
  return item.getBoundingClientRect().top - list.getBoundingClientRect().top
}

// Restore by identity, since recent conversations can move when saved and
// archive cards can change rows when the window is resized.
export function useResultPosition<T extends HTMLElement = HTMLElement>(position: ResultPosition | null, ready: boolean, kind: 'archive' | 'recent') {
  const list = useRef<HTMLDivElement>(null)
  const item = useRef<T>(null)
  useLayoutEffect(() => {
    const viewport = list.current
    const anchor = item.current
    if (!ready || !position || !viewport || !anchor) return
    const align = () => {
      const max = Math.max(0, viewport.clientHeight - anchor.offsetHeight)
      const top = Math.min(max, Math.max(0, position.top))
      viewport.scrollTop += resultTop(anchor, viewport) - top
    }
    align()
    const grid = anchor.parentElement
    if (!grid || kind === 'recent') return
    anchor.querySelector<HTMLElement>('.insight-content')?.focus({ preventScroll: true })
    // Lazy Markdown previews above the card can shrink after first paint.
    // Stop correcting as soon as the reader starts moving around the grid.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(align)
    observer.observe(grid)
    const stop = () => observer.disconnect()
    const events = ['wheel', 'pointerdown', 'keydown', 'touchstart']
    for (const event of events) viewport.addEventListener(event, stop, { passive: true })
    return () => {
      stop()
      for (const event of events) viewport.removeEventListener(event, stop)
    }
  }, [position, ready, kind])
  const resetScroll = () => {
    if (list.current) list.current.scrollTop = 0
  }
  return { list, item, resetScroll }
}
