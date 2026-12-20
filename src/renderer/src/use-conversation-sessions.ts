import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { MAX_SESSION_TABS, MAX_SESSION_TURNS, type BookRecord, type PersonaSelection, type PersonaSettings, type ReaderApi, type SessionTabsState } from '@shared/contracts'
import { copy } from '@shared/copy'
import { defaultPersona } from './assistant-personas'
import { createArchiveTab, createLiveTab, historyFromTurns, sameSession, savedSessionFields, sessionPayload, sessionSnapshot, streamingRequestId, type ConversationTab, type ConversationTurn, type SessionSnapshot } from './conversation-session'
import { PendingSaves } from './pending-saves'
import { sameSessionTabs, SessionAutosave } from './session-autosave'

type LoadState = 'idle' | 'loading' | 'ready' | 'error'

interface SessionOptions {
  books: BookRecord[]
  activeBookId: string | undefined
  activeBookRef: RefObject<BookRecord | null>
  libraryReady: boolean
  workspaceReady: boolean
  personaSettings: PersonaSettings
  webSearchEnabled: boolean
  closingRef: RefObject<boolean>
  deletingBooksRef: RefObject<Set<string>>
  deletingInsightsRef: RefObject<Set<string>>
  onRestoreError: () => void
}

/** Owns the in-memory conversations and their restoration/write ordering.
 * The app coordinates book deletion and requests; it waits/forgets the relevant
 * save queues when deleting, without duplicating the persistence rules. */
export function useConversationSessions({
  books, activeBookId, activeBookRef, libraryReady, workspaceReady, personaSettings,
  webSearchEnabled, closingRef, deletingBooksRef, deletingInsightsRef, onRestoreError
}: SessionOptions) {
  const [sessionTabsRestoreState, setSessionTabsRestoreState] = useState<LoadState>('idle')
  const [sessionTabsRestoreError, setSessionTabsRestoreError] = useState(false)
  const [sessionTabsRestoreAttempt, setSessionTabsRestoreAttempt] = useState(0)
  const restoredSessionTabsRef = useRef(false)
  const restoredSessionTabIdsRef = useRef(new Set<string>())
  const [restoredSessionTabIds, setRestoredSessionTabIds] = useState<ReadonlySet<string>>(new Set())
  const editedArchiveDraftsRef = useRef(new Set<string>())
  const closedSessionTabsDuringRestoreRef = useRef(new Set<string>())
  const [conversationTabs, setConversationTabs] = useState<ConversationTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const conversationTabsRef = useRef<ConversationTab[]>([])
  const activeTabIdRef = useRef<string | null>(null)
  const commitConversationTabs = useCallback(
    (updater: (current: ConversationTab[]) => ConversationTab[]): ConversationTab[] => {
      const next = updater(conversationTabsRef.current)
      conversationTabsRef.current = next
      setConversationTabs(next)
      return next
    },
    []
  )

  const updateConversationTab = useCallback((tabId: string, updater: (tab: ConversationTab) => ConversationTab): void => {
    commitConversationTabs((current) => current.map((tab) => {
      if (tab.id !== tabId) return tab
      const next = updater(tab)
      if (next.conversationId !== tab.conversationId) return {
        ...next, draftNotes: undefined, branch: next.branch === tab.branch ? undefined : next.branch
      }
      if (!restoredSessionTabsRef.current && tab.kind === 'archive' && next.draft !== tab.draft) editedArchiveDraftsRef.current.add(tab.id)
      return next
    }))
  }, [commitConversationTabs])

  const ensureLiveTab = useCallback((book: BookRecord): string => {
    closedSessionTabsDuringRestoreRef.current.delete(`live-${book.id}`)
    const existing = conversationTabsRef.current.find((tab) => tab.kind === 'live' && tab.bookId === book.id)
    if (existing) return existing.id
    const tab = createLiveTab(book, defaultPersona(personaSettings), webSearchEnabled ? 'auto' : 'off')
    commitConversationTabs((current) => [...current, tab])
    return tab.id
  }, [commitConversationTabs, personaSettings, webSearchEnabled])

  const focusConversationTab = useCallback((tabId: string | null): void => {
    activeTabIdRef.current = tabId
    setActiveTabId(tabId)
  }, [setActiveTabId])

  const removeConversationTabsForBook = useCallback((bookId: string): void => {
    const removedActiveId = activeTabIdRef.current
      ? conversationTabsRef.current.find((tab) => tab.id === activeTabIdRef.current && tab.bookId === bookId)?.id
      : undefined
    const remaining = commitConversationTabs((current) => current.filter((tab) => tab.bookId !== bookId))
    if (removedActiveId) {
      const fallback = remaining[0]
      focusConversationTab(fallback?.id ?? null)
    }
  }, [commitConversationTabs, focusConversationTab])

  const visibleSessionTabs = useMemo(() => conversationTabs.filter((tab) => (
    tab.kind === 'archive' ||
    restoredSessionTabIds.has(tab.id) ||
    tab.bookId === activeBookId ||
    tab.turns.length > 0 ||
    Boolean(tab.selection) ||
    Boolean(tab.draft)
  )), [activeBookId, conversationTabs, restoredSessionTabIds])

  // 打开的会话标签（含归档标签草稿）整体落库；live 草稿由 book_sessions 负责，避免两份来源。
  const sessionTabsState = useCallback((): SessionTabsState => {
    // Use committed refs so closing immediately after restoration sees the restored tabs too.
    const source = conversationTabsRef.current.filter((tab) => (
      tab.kind === 'archive' || restoredSessionTabIdsRef.current.has(tab.id) || tab.bookId === activeBookRef.current?.id || tab.turns.length > 0 || Boolean(tab.selection) || Boolean(tab.draft)
    )).filter((tab) => tab.kind === 'live' || Boolean(tab.insightId))
    const window = source.slice(-MAX_SESSION_TABS)
    const active = source.find((tab) => tab.id === activeTabIdRef.current)
    // 超过上限时也保留当前激活标签：必要时挤掉窗口里最旧的一个。
    const kept = active && !window.includes(active) ? [...window.slice(1), active] : window
    const activeIndex = kept.findIndex((tab) => tab.id === activeTabIdRef.current)
    return {
      activeIndex: activeIndex >= 0 ? activeIndex : null,
      tabs: kept.map((tab) => ({
        kind: tab.kind,
        bookId: tab.bookId,
        insightId: tab.kind === 'archive' ? tab.insightId ?? null : null,
        draft: tab.kind === 'archive' ? tab.draft : '',
        webSearch: tab.webSearch
      }))
    }
  }, [activeBookRef])

  // 打开书籍时恢复该书的最后一个临时会话（草稿 + 未归档轮次），并复用原会话标识。
  const sessionReadsRef = useRef(new Map<string, symbol>())
  const loadedSessionsRef = useRef(new Set<string>())
  const [loadedSessions, setLoadedSessions] = useState<ReadonlySet<string>>(new Set())
  const [failedSessionLoads, setFailedSessionLoads] = useState<string[]>([])
  const markSessionLoaded = useCallback((bookId: string): void => {
    sessionReadsRef.current.delete(bookId)
    if (!loadedSessionsRef.current.has(bookId)) {
      loadedSessionsRef.current.add(bookId)
      setLoadedSessions(new Set(loadedSessionsRef.current))
    }
    setFailedSessionLoads((current) => current.includes(bookId) ? current.filter((id) => id !== bookId) : current)
  }, [])
  useEffect(() => {
    const selectedTab = conversationTabs.find((tab) => tab.id === activeTabId && tab.kind === 'live')
    for (const bookId of new Set([activeBookId, selectedTab?.bookId])) {
      if (!bookId || loadedSessionsRef.current.has(bookId) || sessionReadsRef.current.has(bookId) || failedSessionLoads.includes(bookId)) continue
      const read = Symbol(bookId)
      sessionReadsRef.current.set(bookId, read)
      void window.readerApi.getBookSession(bookId).then(async (record) => {
        const freshMode = !record ? (await window.readerApi.getKnowledgeSettings()).webSearch.enabled ? 'auto' as const : 'off' as const : undefined
        if (sessionReadsRef.current.get(bookId) !== read) return
        const tab = conversationTabsRef.current.find((candidate) => candidate.kind === 'live' && candidate.bookId === bookId)
        if (!tab) { sessionReadsRef.current.delete(bookId); return }
        markSessionLoaded(bookId)
        if (!record) { updateConversationTab(tab.id, (current) => ({ ...current, webSearch: freshMode ?? 'off' })); return }
        if (tab.turns.length > 0 || tab.selection || sessionTransitionsRef.current.has(tab.id)) return
        updateConversationTab(tab.id, (current) => ({
          ...current,
          ...savedSessionFields(record),
          draft: current.draft || record.draft
        }))
      }).catch(() => {
        if (sessionReadsRef.current.get(bookId) !== read) return
        sessionReadsRef.current.delete(bookId)
        setFailedSessionLoads((current) => current.includes(bookId) ? current : [...current, bookId])
        onRestoreError()
      })
    }
  }, [activeBookId, activeTabId, conversationTabs, failedSessionLoads, markSessionLoaded, onRestoreError, updateConversationTab])

  // Only acknowledged snapshots are saved. Failed payloads remain available for retry.
  const [, setSaveRevision] = useState(0)
  const [sessionSaves] = useState(() => new PendingSaves<SessionSnapshot>(
    (_key, snapshot) => window.readerApi.saveBookSession(sessionPayload(snapshot)),
    () => setSaveRevision((version) => version + 1),
    sameSession
  ))
  const [tabSaves] = useState(() => new PendingSaves<SessionTabsState>(
    (_key, payload) => window.readerApi.saveSessionTabs(payload),
    () => setSaveRevision((version) => version + 1),
    sameSessionTabs
  ))
  const [archiveSaves] = useState(() => new PendingSaves<Parameters<ReaderApi['updateInsightHistory']>[0]>(
    (_key, payload) => window.readerApi.updateInsightHistory(payload),
    () => setSaveRevision((version) => version + 1)
  ))
  const sessionTransitionsRef = useRef(new Set<string>())
  const [changingSessions, setChangingSessions] = useState<string[]>([])
  const setSessionChanging = useCallback((tabId: string, changing: boolean): void => {
    if (changing) sessionTransitionsRef.current.add(tabId)
    else sessionTransitionsRef.current.delete(tabId)
    setChangingSessions([...sessionTransitionsRef.current])
  }, [])
  const persistLiveSession = useCallback(async (tab: ConversationTab): Promise<void> => {
    if (tab.kind !== 'live' || deletingBooksRef.current.has(tab.bookId)) return
    if (!loadedSessionsRef.current.has(tab.bookId)) {
      if (tab.draft || tab.turns.length) throw new Error('Session restoration must finish before saving new content')
      return
    }
    const current = conversationTabsRef.current.find((candidate) => candidate.id === tab.id)
    if (!current || current.conversationId !== tab.conversationId) return
    await sessionSaves.save(tab.bookId, sessionSnapshot(current))
  }, [deletingBooksRef, sessionSaves])

  const restoreRecentSession = async (
    book: BookRecord, conversationId: string, isCurrent: () => boolean, hasRequest: (tabId: string) => boolean
  ): Promise<string | null | undefined> => {
    const tabId = `live-${book.id}`
    const getTab = () => conversationTabsRef.current.find((tab) => tab.id === tabId)
    if (!isCurrent() || sessionTransitionsRef.current.has(tabId) || hasRequest(tabId)) return undefined
    const previous = getTab()
    // Let an in-flight startup read finish. Its new tab snapshot invalidates this restore.
    const lockTab = !previous || loadedSessionsRef.current.has(book.id)
    const canApply = () => isCurrent() && getTab() === previous && !hasRequest(tabId) &&
      (lockTab || !sessionTransitionsRef.current.has(tabId))
    if (lockTab) setSessionChanging(tabId, true)
    try {
      if (previous && previous.conversationId !== conversationId) await persistLiveSession(previous)
      if (!canApply()) return undefined
      // Check after saving, since adding a newly saved conversation can evict this result.
      const record = await window.readerApi.getRecentBookSession({ bookId: book.id, conversationId })
      if (!canApply()) return undefined
      if (!record) return null
      if (previous?.conversationId === conversationId) return tabId
      ensureLiveTab(book)
      markSessionLoaded(book.id)
      updateConversationTab(tabId, (current) => ({ ...current, ...savedSessionFields(record) }))
      return tabId
    } finally {
      if (lockTab) setSessionChanging(tabId, false)
    }
  }
  const persistSessionTabs = useCallback(async (): Promise<void> => {
    if (!restoredSessionTabsRef.current) {
      if (editedArchiveDraftsRef.current.size) throw new Error('Restore saved tabs before saving edited archive drafts')
      return
    }
    if (deletingBooksRef.current.size || deletingInsightsRef.current.size) return
    await tabSaves.save('tabs', sessionTabsState())
  }, [deletingBooksRef, deletingInsightsRef, sessionTabsState, tabSaves])

  // Streaming changes one tab at a time. Only restart a book's deadline when
  // its saved fields change, and read the committed state again at that deadline.
  const liveAutosaves = useRef(new Map<string, { tab: ConversationTab; autosave: SessionAutosave<SessionSnapshot> }>())
  const [tabsAutosave] = useState(() => new SessionAutosave(sameSessionTabs))
  useEffect(() => {
    const tracked = liveAutosaves.current
    return () => {
      for (const { autosave } of tracked.values()) autosave.cancel()
      tracked.clear()
      tabsAutosave.cancel()
    }
  }, [tabsAutosave])
  useEffect(() => {
    const tracked = liveAutosaves.current
    const active = new Set<string>()
    for (const tab of conversationTabs) {
      if (tab.kind !== 'live' || !loadedSessions.has(tab.bookId) || sessionTransitionsRef.current.has(tab.id)) continue
      active.add(tab.id)
      const previous = tracked.get(tab.id)
      if (previous?.tab === tab) continue
      const autosave = previous?.autosave ?? new SessionAutosave(sameSession)
      tracked.set(tab.id, { tab, autosave })
      autosave.observe(sessionSnapshot(tab), () => {
        if (!closingRef.current && !sessionTransitionsRef.current.has(tab.id)) {
          void persistLiveSession(tab).catch(() => undefined)
        }
      })
    }
    for (const [id, { autosave }] of tracked) {
      if (active.has(id)) continue
      autosave.cancel()
      tracked.delete(id)
    }
  }, [changingSessions, closingRef, conversationTabs, loadedSessions, persistLiveSession])

  const persistArchiveHistory = useCallback(async (bookId: string, insightId: string, sessionTurns: ConversationTurn[], persona: PersonaSelection | null, webSearch?: 'off' | 'auto'): Promise<void> => {
    if (deletingBooksRef.current.has(bookId) || deletingInsightsRef.current.has(insightId)) return
    const inherited = conversationTabsRef.current.find((tab) => tab.insightId === insightId)?.branch?.inherited ?? 0
    const history = historyFromTurns(sessionTurns.slice(inherited))
    if (!inherited && history.length < 2) return
    await archiveSaves.save(insightId, { bookId, id: insightId, history, persona, ...(inherited ? { inherited } : {}), ...(webSearch ? { webSearch } : {}) })
  }, [archiveSaves, deletingBooksRef, deletingInsightsRef])

  const flushSessionSaves = useCallback(async (): Promise<boolean> => {
    const writes: Promise<unknown>[] = []
    for (const tab of conversationTabsRef.current) {
      if (tab.kind === 'live') writes.push(persistLiveSession(tab))
      else if (tab.insightId) writes.push(persistArchiveHistory(tab.bookId, tab.insightId, tab.turns, tab.persona, tab.webSearch))
    }
    writes.push(persistSessionTabs())
    const results = await Promise.allSettled(writes)
    return results.every((result) => result.status === 'fulfilled')
  }, [persistArchiveHistory, persistLiveSession, persistSessionTabs])

  const closeConversationTab = async (tabId: string): Promise<void> => {
    const tab = conversationTabsRef.current.find((candidate) => candidate.id === tabId)
    // Use the committed turn, even when the close button predates a queued/terminal event.
    if (!tab || streamingRequestId(tab) !== null || sessionTransitionsRef.current.has(tab.id) || closingRef.current ||
        deletingBooksRef.current.has(tab.bookId) || (tab.insightId && deletingInsightsRef.current.has(tab.insightId)) ||
        (tab.kind === 'live' && tab.bookId === activeBookRef.current?.id)) return
    setSessionChanging(tab.id, true)
    try {
      if (tab.kind === 'live') {
        // Close an untouched placeholder synchronously, invalidating its pending read.
        if (loadedSessionsRef.current.has(tab.bookId)) await persistLiveSession(tab)
        else if (tab.draft || tab.turns.length || tab.selection) return
      } else if (tab.insightId) {
        await persistArchiveHistory(tab.bookId, tab.insightId, tab.turns, tab.persona, tab.webSearch)
      }
      if (conversationTabsRef.current.find((candidate) => candidate.id === tab.id) !== tab) return
      if (tab.kind === 'live') {
        // The reader may have switched back while this write was in flight.
        if (activeBookRef.current?.id === tab.bookId) return
        sessionSaves.forget(tab.bookId)
        sessionReadsRef.current.delete(tab.bookId)
        if (loadedSessionsRef.current.delete(tab.bookId)) setLoadedSessions(new Set(loadedSessionsRef.current))
        setFailedSessionLoads((current) => current.filter((id) => id !== tab.bookId))
      }
      if (!restoredSessionTabsRef.current) closedSessionTabsDuringRestoreRef.current.add(tab.id)
      editedArchiveDraftsRef.current.delete(tab.id)
      const remaining = commitConversationTabs((current) => current.filter((candidate) => candidate.id !== tabId))
      if (activeTabIdRef.current === tabId) {
        const activeBookId = activeBookRef.current?.id
        const fallback = remaining.find((candidate) => candidate.kind === 'live' && candidate.bookId === activeBookId) ?? remaining[0]
        focusConversationTab(fallback?.id ?? null)
      }
    } catch {
      // Keep the tab and its latest draft available until its save can be retried.
    } finally {
      setSessionChanging(tab.id, false)
    }
  }

  // 启动时恢复标签列表：顺序、激活项与归档草稿都还原，已删书籍/归档的条目跳过。
  useEffect(() => {
    if (restoredSessionTabsRef.current || !libraryReady || !workspaceReady || closingRef.current) return
    let cancelled = false
    setSessionTabsRestoreState('loading')
    void (async () => {
      try {
        const state = await window.readerApi.listSessionTabs()
        if (cancelled || closingRef.current) return
        // An unsuccessful read cannot establish that the saved archives were deleted.
        const archiveIds = Array.from(new Set(state.tabs.flatMap(
          (tab) => tab.kind === 'archive' && tab.insightId ? [tab.insightId] : []
        )))
        const archives = archiveIds.length > 0 ? await window.readerApi.readInsightArchives(archiveIds) : []
        if (cancelled || closingRef.current) return
        const archivesById = new Map(archives.map((insight) => [insight.id, insight]))
        const restored = state.tabs.flatMap((record, index) => {
          const tabId = record.kind === 'live' ? `live-${record.bookId}` : `archive-${record.insightId}`
          if (closedSessionTabsDuringRestoreRef.current.has(tabId)) return []
          const book = books.find((candidate) => candidate.id === record.bookId)
          if (!book) return []
          if (record.kind === 'live') {
            const existing = conversationTabsRef.current.find((tab) => tab.kind === 'live' && tab.bookId === book.id)
            return [{ index, tab: existing ?? createLiveTab(book, defaultPersona(personaSettings), record.webSearch ?? 'off') }]
          }
          const insight = record.insightId ? archivesById.get(record.insightId) : undefined
          if (!insight || insight.bookId !== record.bookId) return []
          const existing = conversationTabsRef.current.find((tab) => tab.kind === 'archive' && tab.insightId === insight.id)
          return [{ index, tab: existing
            ? { ...existing, draft: editedArchiveDraftsRef.current.has(existing.id) ? existing.draft : record.draft }
            : { ...createArchiveTab(insight), draft: record.draft, webSearch: record.webSearch ?? 'off' } }]
        })
        const restoredIds = new Set(restored.map(({ tab }) => tab.id))
        restoredSessionTabIdsRef.current = restoredIds
        setRestoredSessionTabIds(restoredIds)
        if (restored.length > 0) commitConversationTabs((current) => [...restored.map(({ tab }) => tab), ...current.filter((tab) => !restoredIds.has(tab.id))])
        const activeEntry = restored.find((entry) => entry.index === state.activeIndex)
        if (activeEntry) focusConversationTab(activeEntry.tab.id)
        restoredSessionTabsRef.current = true
        editedArchiveDraftsRef.current.clear()
        closedSessionTabsDuringRestoreRef.current.clear()
        setSessionTabsRestoreError(false)
        setSessionTabsRestoreState('ready')
      } catch {
        if (cancelled || closingRef.current) return
        setSessionTabsRestoreError(true)
        setSessionTabsRestoreState('error')
      }
    })()
    return () => { cancelled = true }
  }, [books, commitConversationTabs, focusConversationTab, libraryReady, personaSettings, sessionTabsRestoreAttempt, workspaceReady, closingRef])

  // 去抖保存标签列表；只有读取并应用成功后才写，失败及关闭过程中均保留原有记录。
  useEffect(() => {
    if (!workspaceReady || sessionTabsRestoreState !== 'ready' || !restoredSessionTabsRef.current || closingRef.current) {
      tabsAutosave.cancel()
      return
    }
    tabsAutosave.observe(sessionTabsState(), () => {
      if (!closingRef.current && restoredSessionTabsRef.current) {
        void persistSessionTabs().catch(() => undefined)
      }
    })
  }, [activeTabId, persistSessionTabs, sessionTabsRestoreState, sessionTabsState, tabsAutosave, visibleSessionTabs, workspaceReady, closingRef])
  const retryTabRestoration = useCallback(() => setSessionTabsRestoreAttempt((attempt) => attempt + 1), [])
  const retrySessionRestoration = (bookId: string): void => setFailedSessionLoads((current) => current.filter((id) => id !== bookId))
  const markArchiveOpened = useCallback((insightId: string) => { closedSessionTabsDuringRestoreRef.current.delete(`archive-${insightId}`) }, [])

  const createTabBranch = async (tab: ConversationTab, turnId: string, evictId: string | null): Promise<void> => {
    const current = () => !closingRef.current && !deletingBooksRef.current.has(tab.bookId) &&
      !(tab.insightId && deletingInsightsRef.current.has(tab.insightId)) && conversationTabsRef.current.includes(tab)
    const index = tab.turns.findIndex((turn) => turn.id === turnId)
    const selected = tab.turns[index]
    if (!current() || sessionTransitionsRef.current.has(tab.id) || streamingRequestId(tab) || selected?.status !== 'completed') {
      throw new Error(copy('branch.failed'))
    }
    setSessionChanging(tab.id, true)
    try {
      if (tab.kind === 'live') {
        await persistLiveSession(tab)
        if (!current()) throw new Error(copy('branch.failed'))
        const earlier = tab.turns.length > MAX_SESSION_TURNS
          ? sessionPayload(sessionSnapshot({ ...tab, draft: '', turns: tab.turns.slice(0, index + 1) })) : undefined
        const result = await window.readerApi.createBranch({ kind: 'live', bookId: tab.bookId, conversationId: tab.conversationId,
          turnId, at: index + 1, evictId, earlier })
        if (result.kind !== 'live' || !current()) throw new Error(copy('branch.failed'))
        updateConversationTab(tab.id, (existing) => ({ ...existing, ...savedSessionFields(result.record) }))
        focusConversationTab(tab.id)
      } else if (tab.insightId) {
        await persistArchiveHistory(tab.bookId, tab.insightId, tab.turns, tab.persona, tab.webSearch)
        await persistSessionTabs()
        if (!current()) throw new Error(copy('branch.failed'))
        const result = await window.readerApi.createBranch({ kind: 'archive', insightId: tab.insightId,
          at: tab.turns.slice(0, index + 1).filter((turn) => turn.status === 'completed').length,
          question: selected.question, answer: selected.answer })
        if (result.kind !== 'archive' || !current()) throw new Error(copy('branch.failed'))
        const child = createArchiveTab(result.record)
        markArchiveOpened(result.record.id)
        commitConversationTabs((items) => [...items, child])
        focusConversationTab(child.id)
      }
    } finally { setSessionChanging(tab.id, false) }
  }

  return {
    conversationTabs, conversationTabsRef, activeTabId, activeTabIdRef,
    commitConversationTabs, updateConversationTab, focusConversationTab,
    ensureLiveTab, removeConversationTabsForBook, visibleSessionTabs, markArchiveOpened, createTabBranch,
    loadedSessions, loadedSessionsRef, failedSessionLoads, retrySessionRestoration,
    sessionTabsRestoreState, sessionTabsRestoreError, retryTabRestoration,
    sessionSaves, tabSaves, archiveSaves, sessionTransitionsRef, changingSessions, setSessionChanging,
    persistLiveSession, persistSessionTabs, persistArchiveHistory, flushSessionSaves, closeConversationTab, restoreRecentSession
  }
}
