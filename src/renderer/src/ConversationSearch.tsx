import { useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { copy, getCopyLanguage } from '@shared/copy'
import { ConversationOutline, type OutlineTurn } from './ConversationOutline'
import { createConversationIndex, type ConversationHit, type ConversationMatches } from './conversation-search'
import { restorePassageFocus } from './PassagePreview'
import { captureLocation, restoreLocation, type AnswerSearchOptions, type InitialLocation } from './use-answer-return'

const NEIGHBOURS = 160
const ALL = 'conversation-matches'
const CURRENT = 'conversation-current'

function clearHighlights(): void {
  globalThis.CSS?.highlights?.delete(ALL)
  globalThis.CSS?.highlights?.delete(CURRENT)
}

function paint(matches: ConversationMatches, index: number): Range | undefined {
  const range = matches.range(index)
  if (!range || !globalThis.CSS?.highlights) return range
  const nearby = new Highlight()
  const start = Math.max(0, index - NEIGHBOURS)
  for (let i = start; i < Math.min(matches.count, start + NEIGHBOURS * 2); i++) {
    if (i !== index) nearby.add(matches.range(i)!)
  }
  CSS.highlights.set(ALL, nearby)
  CSS.highlights.set(CURRENT, new Highlight(range))
  return range
}

function reveal(list: HTMLElement, range: Range): void {
  const parent = range.startContainer.parentElement
  const rect = range.getBoundingClientRect?.() ?? parent?.getBoundingClientRect()
  if (!rect) return
  const code = parent?.closest('pre')
  if (code) {
    const bounds = code.getBoundingClientRect()
    if (rect.left < bounds.left || rect.right > bounds.right) code.scrollLeft += rect.left - bounds.left - 16
  }
  const context = Math.min(80, list.clientHeight * 0.3)
  list.scrollTop += rect.top - list.getBoundingClientRect().top - context
  const block = parent?.closest('p,li,h1,h2,h3,h4,pre,blockquote')
  if (block?.animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    block.animate([{ '--current-hit': 'var(--muted)' }, { '--current-hit': 'var(--accent)' }], 120)
  }
}

interface Props extends AnswerSearchOptions {
  list: RefObject<HTMLDivElement | null>
  turns: readonly OutlineTurn[]
  quote?: string
  initial: InitialLocation
  hold: () => void
  workbench: boolean
}

export function ConversationSearch({ target, list, turns, quote, session, initial, history, hold, workbench }: Props) {
  const [expanded, setExpanded] = useState(!workbench || !!initial?.expanded)
  const [input, setInput] = useState(initial?.query ?? '')
  const [term, setTerm] = useState<string | ConversationHit>(input.trim())
  const query = typeof term === 'string' ? term : term.query
  const [position, setPosition] = useState({ index: initial?.index ?? 0, count: 0 })
  const [pending, setPending] = useState(!!query)
  const [search] = useState(createConversationIndex)
  const results = useRef<ConversationMatches | null>(null)
  const current = useRef(position.index)
  const restore = useRef(initial)
  const located = useRef(!!initial)
  const opened = useRef(new Set<HTMLDetailsElement>())
  const inputRef = useRef<HTMLInputElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const focusNext = useRef(false)
  const composing = useRef(false)
  const language = getCopyLanguage()
  const requested = history?.requested
  const consumeHit = history?.consumeHit

  // Reopening the same result must reveal it again without remounting the
  // conversation or its draft. Each selection has a distinct hit object.
  if (requested?.session === session && requested.hit !== term) {
    setPending(true)
    setInput(requested.hit.query)
    setTerm(requested.hit)
  }

  useImperativeHandle(history?.capture, () => () => list.current && captureLocation(list.current, session, query, current.current, expanded),
    [list, session, query, expanded])

  useLayoutEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    if (expanded) inputRef.current?.focus()
    else buttonRef.current?.focus()
  }, [expanded])

  useLayoutEffect(() => () => clearHighlights(), [])
  useLayoutEffect(() => {
    if (!requested) return
    consumeHit?.()
    if (requested.session !== session) return
    restore.current = null
    located.current = false
    clearHighlights()
  }, [requested, session, consumeHit])

  useLayoutEffect(() => {
    const node = list.current
    if (!node || !target || requested || (!query && !restore.current && !results.current)) return
    return search(node, turns, query, (matches) => {
      if (typeof term !== 'string' && !located.current) {
        const index = matches.indexOf(term)
        // Saved Markdown may match syntax or a citation label that is not
        // visible in the rendered text. Never jump to an unrelated occurrence.
        if (index < 0) {
          setPending(false)
          setInput('')
          setTerm('')
          return
        }
        current.current = index
        inputRef.current?.focus({ preventScroll: true })
      }
      node.toggleAttribute('data-matched-quote', matches.quote)
      // Close only prompts opened by search, preserving manual expansion.
      for (const prompt of opened.current) {
        if (!matches.prompts.includes(prompt)) {
          prompt.open = false
          opened.current.delete(prompt)
        }
      }
      for (const prompt of matches.prompts) {
        if (!prompt.open) {
          prompt.open = true
          opened.current.add(prompt)
        }
      }
      results.current = query ? matches : null
      const index = Math.max(0, Math.min(current.current, matches.count - 1))
      current.current = index
      setPosition({ index, count: matches.count })
      setPending(false)
      if (!matches.count) clearHighlights()
      const range = paint(matches, index)
      if (restore.current) {
        const trigger = restoreLocation(node, restore.current)
        restore.current = null
        // A long search may finish after the user has already moved into a draft.
        if (workbench && trigger && node.ownerDocument.activeElement?.matches('button[aria-current="page"]:focus-visible')) {
          restorePassageFocus(trigger)
        }
        hold()
      } else if (range && !located.current) {
        located.current = true
        reveal(node, range)
        hold()
      }
    })
  }, [list, target, search, turns, quote, term, query, requested, hold, language, workbench])

  function change(value: string): void {
    setInput(value)
    const next = value.trim()
    if (composing.current || next === query) return
    restore.current = null
    located.current = false
    current.current = 0
    clearHighlights()
    setPending(!!next)
    setTerm(next)
  }
  function close(): void {
    composing.current = false
    change('')
    if (workbench) {
      focusNext.current = true
      setExpanded(false)
    } else inputRef.current?.focus()
  }
  function step(delta: number): void {
    const matches = results.current
    const node = list.current
    const index = current.current + delta
    if (pending || !matches || !node || index < 0 || index >= matches.count) return
    const range = paint(matches, index)
    if (!range) return
    const prompt = range.startContainer.parentElement?.closest('details')
    if (prompt) prompt.open = true
    current.current = index
    setPosition({ index, count: matches.count })
    reveal(node, range)
    hold()
  }

  if (!target) return null
  const label = copy('assistant.searchConversation')
  const { index, count } = position
  return createPortal(<>{!expanded
    ? <button type="button" ref={buttonRef} className="icon-button workbench-search-open" data-testid="workbench-search-open"
        title={label} aria-label={label} onClick={() => { focusNext.current = true; setExpanded(true) }}><Search size={16} /></button>
    : <div className="assistant-session-search" data-testid="conversation-search" role="search"
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || composing.current) return
          if (event.key === 'Escape') {
            event.preventDefault()
            close()
          } else if (event.key === 'Enter' && event.target === inputRef.current) {
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
          }
        }}>
        <Search size={14} aria-hidden="true" />
        <input ref={inputRef} data-testid="conversation-search-input" type="search" value={input}
          onChange={(event) => change(event.target.value)}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={(event) => { composing.current = false; change(event.currentTarget.value) }}
          placeholder={label} aria-label={label} />
        {query && <>
          <button type="button" disabled={pending || index === 0} onClick={() => step(-1)}
            aria-label={copy('reader.searchPrevious')} title={copy('reader.searchPrevious')}><ChevronLeft size={15} /></button>
          <small role="status" data-testid="conversation-search-count" aria-label={pending ? copy('reader.searchLoading')
            : count ? copy('reader.searchPosition', { index: index + 1, count }) : undefined}>
            {pending ? '…' : count ? `${index + 1}/${count}` : copy('assistant.searchNone')}
          </small>
          <button type="button" disabled={pending || index + 1 >= count} onClick={() => step(1)}
            aria-label={copy('reader.searchNext')} title={copy('reader.searchNext')}><ChevronRight size={15} /></button>
        </>}
        {(workbench || input) && <button type="button" onClick={close} aria-label={copy('assistant.searchClose')}
          title={copy('assistant.searchClose')}><X size={14} /></button>}
      </div>}
    {turns.length > 1 && <ConversationOutline turns={turns} list={list} onJump={() => {
      // A pending initial search must not undo explicit navigation.
      located.current = true
      restore.current = null
      hold()
    }} />}
  </>, target)
}
