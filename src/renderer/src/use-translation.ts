import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  TranslationMode, TranslationPreview, TranslationQuery, TranslationTerm, TranslationView
} from '@shared/contracts'
import { copy } from '@shared/copy'
import { readableError } from './readable-error'

function discard(ticket: string) {
  // The panel may already be gone during shutdown. The main process also aborts on close.
  void window.readerApi.cancelTranslation(ticket).catch(() => undefined)
}

export function useTranslation(bookId: string) {
  const [query, setQuery] = useState<TranslationQuery>(() => ({ bookId, target: copy('translation.defaultTarget') }))
  const [view, setView] = useState<TranslationView | null>()
  const [preview, setPreview] = useState<TranslationPreview>()
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [error, setError] = useState('')
  const version = useRef(0)
  const ticket = useRef<string | undefined>(undefined)
  const fail = (cause: unknown) => setError(readableError(cause, copy('translation.error')))

  const read = useCallback((next: TranslationQuery | { bookId: string }) => {
    const id = ++version.current
    return window.readerApi.readTranslation(next).then((saved) => {
      if (version.current !== id) return false
      setView(saved)
      setQuery({ bookId: next.bookId, target: saved?.target ?? copy('translation.defaultTarget'), range: saved?.range })
      setError('')
      return true
    }).catch((cause) => {
      if (version.current === id) fail(cause)
      return false
    }).finally(() => {
      if (version.current === id) setLoading(false)
    })
  }, [])

  const invalidate = useCallback(() => {
    version.current++
    if (ticket.current) discard(ticket.current)
    ticket.current = undefined
  }, [])

  useEffect(() => {
    void read({ bookId })
    const unsubscribe = window.readerApi.onTranslationProgress((update) => {
      if (ticket.current !== update.ticket) return
      setView((current) => current && ({ ...current,
        rows: current.rows.map((row) => row.id === update.row.id ? update.row : row) }))
    })
    return () => {
      unsubscribe()
      invalidate()
    }
  }, [bookId, read, invalidate])

  async function load(next: TranslationQuery) {
    setLoading(true)
    setPaused(false)
    return read(next)
  }
  async function editTerm(before: TranslationTerm | null, after: TranslationTerm | null) {
    const id = ++version.current
    setLoading(true)
    try {
      await window.readerApi.editTranslationTerm({ bookId, target: query.target, before, after })
      return version.current === id && await read(query)
    } catch (cause) {
      if (version.current === id) { fail(cause); setLoading(false) }
      return false
    }
  }

  async function review(profileId: string, mode: TranslationMode, ids: string[]) {
    if (!view || loading || ticket.current) return
    const id = ++version.current
    setLoading(true)
    setError('')
    setPaused(false)
    try {
      const result = await window.readerApi.previewTranslation({ ...query, range: view.range,
        revision: view.revision, profileId, mode, ...(mode === 'selected' ? { ids } : {}) })
      if (version.current !== id) { discard(result.ticket); return }
      ticket.current = result.ticket
      setPreview(result)
    } catch (cause) {
      if (version.current === id) fail(cause)
    } finally {
      if (version.current === id) setLoading(false)
    }
  }

  async function cancel() {
    const current = ticket.current
    if (!current) return
    const id = ++version.current
    setLoading(true)
    try {
      await window.readerApi.cancelTranslation(current)
      if (version.current !== id) return
      ticket.current = undefined
      setRunning(false)
      setPreview(undefined)
      setPaused(running)
      if (running) await read(query)
    } catch (cause) {
      if (version.current === id) fail(cause)
    } finally {
      if (version.current === id) setLoading(false)
    }
  }

  async function start() {
    if (!preview || ticket.current !== preview.ticket || running || loading) return
    const id = ++version.current
    setPreview(undefined)
    setRunning(true)
    try {
      await window.readerApi.startTranslation(preview.ticket)
      if (version.current !== id) return
      ticket.current = undefined
      setRunning(false)
      setLoading(true)
      await read(query)
    } catch (cause) {
      if (version.current !== id) return
      ticket.current = undefined
      setRunning(false)
      fail(cause)
    }
  }

  return { query, view, loading, running, paused, preview, error, load, editTerm, review, cancel, start }
}
