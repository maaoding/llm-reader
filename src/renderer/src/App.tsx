import { WindowControls } from './WindowControls'
import { BookDetailsModal } from './BookDetailsModal'
import { BookImportDialog } from './BookImportDialog'
import { PdfSelectionReviewDialog, PdfImageRegionReviewDialog } from './PdfSelectionReviewDialog'
import { ConversationPane, AssistantContextControls, AssistantScopeControls } from './ConversationPane'
import { EmptyState } from './EmptyState'
import { HighlightsPanel } from './HighlightsPanel'
import { HighlightEditDialog } from './HighlightEditDialog'
import { useHighlightEditor } from './use-highlight-editor'
import { ReadingGuide, AnswerGuide } from './ReadingGuide'
import { useReadingGuide } from './use-reading-guide'
import { useAppPreferences } from './use-app-preferences'
import { useBookImport } from './use-book-import'
import { useSelectionToolbar } from './use-selection-toolbar'
import { useProviderConnection, providerStatusLabel } from './use-provider-connection'
import { useConversationRequests } from './use-conversation-requests'
import { useReaderSearch } from './use-reader-search'
import { ReaderContents } from './ReaderContents'
import { TranslationPanel } from './TranslationPanel'
import { useReaderDrawer } from './use-reader-drawer'
import { focusSearchInput, isFindShortcut } from './search-shortcuts'
import { ReaderSearchNavigation, ReaderSearchPanel } from './ReaderSearchPanel'
import { useAppClose } from './use-app-close'
import { useReadingFullscreen } from './use-reading-fullscreen'
import { useConversationSessions } from './use-conversation-sessions'
import { archiveAtLimit } from '@shared/conversation-branch'
import { createArchiveTab, followupHistory, streamingRequestId, type ConversationTab, type ConversationTurn } from './conversation-session'
import { SettingsModal, type SettingsSectionId } from './SettingsModal'
import { AssistantActionIconView } from './AssistantActionIcon'
import { isTextReadingMode, readTextReadingMode, saveTextReadingMode } from './text-reading-mode'
import { WebSearchControl } from './WebSearchControl'
import { PersonaSessionControl } from './AssistantPersonaSettings'
import { defaultPersona, MAX_PERSONAS, persistPersonaSettings, personaFromPreset, readPersonaSettings } from './assistant-personas'
import { RecentConversations, type RecentConversationOutcome, type RecentSelection } from './RecentConversations'
import { useResultReturn, type ResultPosition } from './use-result-return'
import { ReadingAssistant } from './ReadingAssistant'
import { providerIsConfigured } from '@shared/request-settings'
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Check,
  FileText,
  Import,
  Info,
  Languages,
  Library,
  LoaderCircle,
  Maximize,
  MessageSquareText,
  Minimize,
  List,
  PanelTop,
  RefreshCw,
  Search,
  SearchX,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X
} from 'lucide-react'
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { isPdfImageRegion, type ReaderSource } from '@shared/contracts'
import type {
  BookRecord,
  HighlightRecord,
  InsightArchivePreview,
  InsightArchiveRecord,
  InsightExportScope,
  LlmAction,
  QuestionNote,
  QuestionNoteReplay,
  PersonaSelection,
  PersonaSettings,
  TextReadingMode
} from '@shared/contracts'
import { copy } from '@shared/copy'
import { BookAnalysisControls } from './BookAnalysisControls'
import { OcrPageReader } from './OcrPageReader'
import { pdfPageFromLocator } from '@shared/ocr-reading'
import { BookNotesView } from './BookNotesView'
import { bookTabPage, readWorkspaceState, saveWorkspaceState, type BookTabState, type WorkspacePage } from './workspace-state'
import { useBookAnalysis } from './use-book-analysis'
import { isSelectPickerOpen, useDialogFocus } from './use-dialog-focus'
import { BookCoverCache } from './book-cover-cache'
import { LibraryBookGrid } from './LibraryBookGrid'
import { useLibraryBooks } from './use-library-books'
import InsightsView from './InsightsView'
import WorkbenchesView, { ArchiveViewSwitch } from './WorkbenchesView'
import { useWorkbenches } from './use-workbenches'
import { readableError } from './readable-error'
import { useAnswerReturn } from './use-answer-return'
import { recentConversationHit, type ConversationHit } from './conversation-search'
import { assistantActionLabel } from './assistant-actions'
import { loadReaderAdapter } from './readers/reader-loader'
import {
  readerTitle,
  type ReaderAdapter,
  type ReaderSelectionDraft,
  type ReaderImageRegionDraft,
  type ReaderTitleCopy,
  type ReaderTocItem
} from './readers/types'

type AssistantDialogView = 'conversation' | 'insights'
const conversationKey = (tab: ConversationTab) => tab.id + ':' + tab.conversationId
type LeftView = 'library' | 'toc' | 'highlights' | 'search'
const COMPACT_WINDOW = '(width < 1180px)'
type LoadState = 'idle' | 'loading' | 'ready' | 'error'

function titleFromOriginalName(originalName: string, fallback: string): string {
  const withoutExtension = originalName.replace(/\.[^./\\]+$/u, '').trim()
  return withoutExtension || fallback
}

interface ToastState {
  id: number
  tone: 'success' | 'error' | 'neutral'
  message: string
}

interface PendingSelectionAction {
  tabId: string
  conversationId: string
  source: ReaderSource
  action: LlmAction
  question: string
}

function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export default function App(): ReactNode {
  const {
    uiLanguage, themePreference, resolvedTheme, interfaceScale,
    readingPreferences, effectiveReadingPreferences, effectivePaperTheme, paperThemePreference, assistantActions,
    changeUiLanguage, setThemePreference, setInterfaceScale,
    setReadingPreferences, setPaperThemePreference, setAssistantActions
  } = useAppPreferences()
  const [textReadingMode, setTextReadingMode] = useState<TextReadingMode>('auto')
  const [textRendering, setTextRendering] = useState<'plain' | 'markdown'>('plain')
  const [personaSettings, setPersonaSettings] = useState<PersonaSettings>(readPersonaSettings)
  const [webSearchEnabled, setWebSearchEnabled] = useState(false)
  useEffect(() => {
    let alive = true
    void window.readerApi.getKnowledgeSettings().then((settings) => { if (alive) setWebSearchEnabled(settings.webSearch.enabled) }).catch(() => undefined)
    return () => { alive = false }
  }, [])
  const [books, setBooks] = useState<BookRecord[]>([])
  const analysis = useBookAnalysis()
  const refreshAnalysis = analysis.refresh
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null)
  const [bookState, setBookState] = useState<LoadState>('idle')
  const [bookError, setBookError] = useState('')
  const [libraryState, setLibraryState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [archiveView, setArchiveView] = useState<'archived' | 'workbenches'>(() => { try { return localStorage.getItem('llm-reader-archive-view') === 'workbenches' ? 'workbenches' : 'archived' } catch { return 'archived' } })
  useEffect(() => { try { localStorage.setItem('llm-reader-archive-view', archiveView) } catch { /* Keep the in-memory choice. */ } }, [archiveView])
  const [libraryError, setLibraryError] = useState('')
  const [coverCache] = useState(() => new BookCoverCache((bookId) => window.readerApi.getBookCover(bookId)))
  const [toc, setToc] = useState<ReaderTocItem[]>([])
  const [collapsedTocItems, setCollapsedTocItems] = useState<Set<string>>(() => new Set())
  const [leftView, setLeftView] = useState<LeftView>('library')
  const [page, setPage] = useState<WorkspacePage>('library')
  const workbenches = useWorkbenches(books, libraryState === 'ready', page === 'archives' && archiveView === 'workbenches')
  const closeWorkbenches = workbenches.beforeClose
  const resumeWorkbenches = workbenches.resumeAfterClose
  const retryWorkbenchSaves = workbenches.retrySaves
  const [leftPanelOpen, setLeftPanelOpen] = useState(false)
  const [libraryQuery, setLibraryQuery] = useState('')
  const libraryListRef = useRef<HTMLDivElement>(null)
  const librarySearchRef = useRef<HTMLInputElement>(null)
  const [preparationBookId, setPreparationBookId] = useState<string | null>(null)
  const [guidedPreparation, setGuidedPreparation] = useState(false)
  const [pdfDisplayOpen, setPdfDisplayOpen] = useState(false)
  const [ocrReadingOpen, setOcrReadingOpen] = useState(false)
  const [translationPane, setTranslationPane] = useState<'open' | 'page' | null>(null)
  const translationToggleRef = useRef<HTMLButtonElement>(null)
  const readingOverlay = page === 'reading' && (ocrReadingOpen || translationPane === 'open')
  const ocrReadingToggleRef = useRef<HTMLButtonElement>(null)
  const preparationDialogRef = useRef<HTMLElement>(null)
  const preparationReturnRef = useRef<HTMLButtonElement>(null)
  const initialWorkspace = useRef(readWorkspaceState())
  const workspaceRestored = useRef(false)
  // 首帧就要渲染标签条，与 initialWorkspace 读同一条记录。
  const [bookTabs, setBookTabs] = useState<BookTabState[]>(() => readWorkspaceState().tabs)
  const [compactWindow, setCompactWindow] = useState(() => window.matchMedia(COMPACT_WINDOW).matches)
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null)
  const [draggingSessionTabId, setDraggingSessionTabId] = useState<string | null>(null)
  const [conversationSearchTarget, setConversationSearchTarget] = useState<HTMLDivElement | null>(null)
  const conversationReturn = useAnswerReturn()
  const workbenchReturn = useAnswerReturn()
  const archiveReturn = useResultReturn()
  const recentReturn = useResultReturn()
  const { remember: rememberArchive } = archiveReturn
  const { remember: rememberConversation, openHit } = conversationReturn
  const { remember: rememberWorkbench } = workbenchReturn
  const [pendingClearSession, setPendingClearSession] = useState(false)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const [selection, setSelection] = useState<ReaderSource | null>(null)
  const [selectionDraft, setSelectionDraft] = useState<ReaderSelectionDraft | null>(null)
  const [imageRegionDraft, setImageRegionDraft] = useState<ReaderImageRegionDraft | null>(null)
  const [insights, setInsights] = useState<InsightArchivePreview[]>([])
  const [insightsLoading, setInsightsLoading] = useState(false)
  const [insightsError, setInsightsError] = useState('')
  const insightsRequestRef = useRef(0)
  const [exportingInsights, setExportingInsights] = useState(false)
  const [highlights, setHighlights] = useState<HighlightRecord[]>([])
  const [highlightsLoading, setHighlightsLoading] = useState(false)
  const [highlightsError, setHighlightsError] = useState('')
  const highlightsRequestRef = useRef(0)
  const [pendingDeleteHighlightId, setPendingDeleteHighlightId] = useState<string | null>(null)
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null)
  const [currentLocator, setCurrentLocator] = useState<string | null>(null)
  const [naturalLocator, setNaturalLocator] = useState<string | null>(null)
  const [currentChapterProgress, setCurrentChapterProgress] = useState(0)
  const [currentChapterLabel, setCurrentChapterLabel] = useState<string | ReaderTitleCopy>('')
  const currentChapterTitle = readerTitle(currentChapterLabel, uiLanguage)
  const [currentChapterHref, setCurrentChapterHref] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pendingSelectionAction, setPendingSelectionAction] = useState<PendingSelectionAction | null>(null)
  const [settingsInitialService, setSettingsInitialService] = useState<'document' | 'embedding'>()
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSectionId>('appearance')
  const assistantDialogOpen = page === 'conversation' || page === 'archives'
  const assistantDialogView: AssistantDialogView = page === 'archives' ? 'insights' : 'conversation'
  const [detailsBook, setDetailsBook] = useState<BookRecord | null>(null)
  const [pendingDeleteInsightId, setPendingDeleteInsightId] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)

  const hostRef = useRef<HTMLDivElement>(null)
  const readerSurfaceRef = useRef<HTMLElement>(null)
  const selectionToolbarRef = useRef<HTMLDivElement>(null)
  const adapterRef = useRef<ReaderAdapter | null>(null)
  const activeBookRef = useRef<BookRecord | null>(null)
  const openSequenceRef = useRef(0)
  // 离开阅读页后仍允许书籍加载完毕，但旧跳转不能再切页或改变阅读位置。
  const readingVisitRef = useRef(0)
  useLayoutEffect(() => {
    if (page !== 'reading') readingVisitRef.current += 1
  }, [page])
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastProgressFlushRef = useRef(0)
  const closingRef = useRef(false)
  const deletingBooksRef = useRef(new Set<string>())
  const deletingInsightsRef = useRef(new Set<string>())
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingProgressRef = useRef<{ bookId: string; locator: string; progress: number } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const followupRef = useRef<HTMLTextAreaElement>(null)
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const settingsReturnFocusRef = useRef<HTMLButtonElement>(null)
  const [conversationMarkdownTarget, setConversationMarkdownTarget] = useState<HTMLDivElement | null>(null)
  const detailsReturnFocusRef = useRef<HTMLButtonElement>(null)
  const assistantDialogRef = useRef<HTMLElement>(null)
  const readingPreferencesRef = useRef(readingPreferences)
  const preferencesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const naturalPositionRef = useRef<{ locator: string | null; progress: number }>({ locator: null, progress: 0 })
  const naturalChapterRef = useRef<{ title: string | ReaderTitleCopy; href: string | null; progress: number } | null>(null)
  const chapterTitleOverrideRef = useRef<string | ReaderTitleCopy | null>(null)
  const leftViewRevisionRef = useRef(0)
  const selectLeftView = useCallback((view: LeftView): void => {
    leftViewRevisionRef.current += 1
    setLeftView(view)
    if (view === 'library') setPage('library')
    else {
      setPage('reading'); setLeftPanelOpen(true)
    }
  }, [])

  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const openSettings = useCallback((section: SettingsSectionId, trigger: HTMLButtonElement, service?: 'document' | 'embedding'): void => {
    setToast(null)
    settingsReturnFocusRef.current = trigger.ownerDocument === document ? trigger : fullscreenButtonRef.current
    setSettingsInitialService(service)
    setSettingsInitialSection(section)
    setSettingsOpen(true)
  }, [])
  const closePreparation = useCallback(() => setPreparationBookId(null), [])
  const closeBookDetails = useCallback(() => setDetailsBook(null), [])
  const openBookDetails = useCallback((book: BookRecord, trigger: HTMLButtonElement): void => {
    detailsReturnFocusRef.current = trigger
    setDetailsBook(book)
  }, [])
  useDialogFocus(Boolean(preparationBookId) && !settingsOpen, closePreparation, preparationDialogRef, preparationReturnRef)
  const openPreparation = useCallback((bookId: string, trigger?: HTMLButtonElement, guided = false): void => {
    setToast(null)
    setGuidedPreparation(guided)
    preparationReturnRef.current = trigger && trigger.ownerDocument !== document ? fullscreenButtonRef.current : trigger ?? document.activeElement as HTMLButtonElement
    setPreparationBookId(bookId)
  }, [])
  useEffect(() => {
    const media = window.matchMedia(COMPACT_WINDOW)
    const update = () => {
      setCompactWindow(media.matches); setLeftPanelOpen(false)
    }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (workspaceReady) saveWorkspaceState({ bookId: activeBook?.id ?? null, page, tabs: bookTabs })
  }, [activeBook?.id, bookTabs, page, workspaceReady])
  useEffect(() => {
    activeBookRef.current = activeBook
  }, [activeBook])

  const searchAnalysis = activeBook ? analysis.states[activeBook.id] : undefined
  const clearNavigationHighlight = useCallback(() => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = null
    adapterRef.current?.clearHighlight()
  }, [])
  const readerSearch = useReaderSearch({
    adapterRef, activeBookRef, visible: page === 'reading' && leftPanelOpen && leftView === 'search',
    onDismissResult: clearNavigationHighlight,
    settingsVersion: analysis.settingsVersion, documentJobId: searchAnalysis?.document?.jobId, indexStatus: searchAnalysis?.semantic?.status
  })
  const { resetSearch, invalidateSearch, searchInputRef, dismissResult } = readerSearch
  const { container: drawerRef, filter: highlightFilter, setFilter: setHighlightFilter } = useReaderDrawer(
    activeBook?.id, leftView, page === 'reading' && leftPanelOpen, readerSearch
  )
  useLayoutEffect(() => {
    if (page !== 'reading') dismissResult()
  }, [page, dismissResult])

  const pushToast = useCallback((message: string, tone: ToastState['tone'] = 'neutral'): void => {    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), tone, message })
    toastTimerRef.current = setTimeout(() => setToast(null), 3200)
  }, [])

  // PDF 框选校对弹窗打开时撤下引导 toast,避免与弹窗说明重复。
  const dismissToast = useCallback((): void => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    setToast(null)
  }, [])

  const { provider, providerOverview, providerLoaded, providerConnection, handleProviderOverviewChange, getProviderRevision, reportProviderResult } = useProviderConnection(pushToast)
  const readingGuide = useReadingGuide(libraryState === 'ready' && providerLoaded, books.length > 0 || providerOverview.profiles.length > 0)
  const dismissReadingGuide = readingGuide.dismiss
  const providerLabel = providerStatusLabel(providerConnection.status)
  const providerDetail = providerConnection.detail

  useEffect(() => {
    readingPreferencesRef.current = effectiveReadingPreferences
    if (!adapterRef.current) return undefined
    if (preferencesTimerRef.current) clearTimeout(preferencesTimerRef.current)
    preferencesTimerRef.current = setTimeout(() => {
      preferencesTimerRef.current = null
      void adapterRef.current?.setPreferences(effectiveReadingPreferences).catch((error) => {
        pushToast(readableError(error, copy('reader.preferencesFailed')), 'error')
      })
    }, 220)
    return () => {
      if (preferencesTimerRef.current) clearTimeout(preferencesTimerRef.current)
    }
  }, [pushToast, readingPreferences, effectiveReadingPreferences])

  const refreshBooks = useCallback(async (): Promise<BookRecord[]> => {
    setLibraryState('loading')
    setLibraryError('')
    try {
      const records = await window.readerApi.listBooks()
      setBooks(records)
      setLibraryState('ready')
      return records
    } catch (error) {
      setLibraryState('error')
      setLibraryError(readableError(error, copy('library.readFailed')))
      return []
    }
  }, [])

  const refreshInsights = useCallback(async (): Promise<void> => {
    const request = ++insightsRequestRef.current
    setInsightsLoading(true)
    setInsightsError('')
    try {
      const records = await window.readerApi.listInsightPreviews()
      if (request !== insightsRequestRef.current || closingRef.current) return
      setInsights(records)
    } catch (error) {
      if (request !== insightsRequestRef.current || closingRef.current) return
      setInsightsError(readableError(error, copy('insights.readFailed')))
    } finally {
      if (request === insightsRequestRef.current && !closingRef.current) setInsightsLoading(false)
    }
  }, [])

  const refreshHighlights = useCallback(async (bookId: string): Promise<void> => {
    if (activeBookRef.current?.id !== bookId) return
    const request = ++highlightsRequestRef.current
    const isCurrent = (): boolean => request === highlightsRequestRef.current && activeBookRef.current?.id === bookId && !closingRef.current
    setHighlightsLoading(true)
    setHighlightsError('')
    try {
      const records = await window.readerApi.listHighlights(bookId)
      if (!isCurrent()) return
      setHighlights(records)
      const adapter = adapterRef.current
      if (adapter) {
        await adapter.setHighlights(records)
      }
    } catch (error) {
      if (!isCurrent()) return
      setHighlightsError(readableError(error, copy('highlights.readFailed')))
    } finally {
      if (isCurrent()) setHighlightsLoading(false)
    }
  }, [])

  const highlightsButtonRef = useRef<HTMLButtonElement>(null)
  const highlightEditor = useHighlightEditor((record) => {
    if (activeBookRef.current?.id !== record.bookId || closingRef.current) return
    setHighlights((current) => current.map((item) => item.id === record.id ? record : item))
    void refreshHighlights(record.bookId)
    pushToast(copy('highlights.noteSaved'), 'success')
  })
  const isHighlightEditorOpen = highlightEditor.isOpen

  const flushProgress = useCallback(async (): Promise<void> => {
    const pending = pendingProgressRef.current
    if (!pending) return
    pendingProgressRef.current = null
    try {
      await window.readerApi.updateBookProgress(pending.bookId, pending.locator, pending.progress)
      setBooks((current) => current.map((book) => book.id === pending.bookId ? { ...book, lastLocator: pending.locator, progress: pending.progress } : book))
      setActiveBook((current) => current?.id === pending.bookId ? { ...current, lastLocator: pending.locator, progress: pending.progress } : current)
    } catch {
      // Progress is best effort while reading; the next relocation will retry.
    }
  }, [])

  const scheduleProgress = useCallback((bookId: string, locator: string, progress: number): void => {
    if (closingRef.current) return
    pendingProgressRef.current = { bookId, locator, progress }
    if (progressTimerRef.current) return
    const elapsed = Date.now() - lastProgressFlushRef.current
    progressTimerRef.current = setTimeout(() => {
      progressTimerRef.current = null
      lastProgressFlushRef.current = Date.now()
      void flushProgress()
    }, Math.max(0, 650 - elapsed))
  }, [flushProgress])

  const destroyReader = useCallback((): void => {
    setPendingSelectionAction(null)
    invalidateSearch()
    if (progressTimerRef.current) {
      clearTimeout(progressTimerRef.current)
      progressTimerRef.current = null
    }
    void flushProgress()
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = null
    }
    adapterRef.current?.destroy()
    adapterRef.current = null
    setSelectionDraft(null)
    setImageRegionDraft(null)
    if (hostRef.current) hostRef.current.replaceChildren()
  }, [flushProgress, invalidateSearch])

  const onSessionRestoreError = useCallback(() => pushToast(copy('assistant.sessionRestoreFailed'), 'error'), [pushToast])
  const {
    conversationTabs, conversationTabsRef, activeTabId, activeTabIdRef,
    commitConversationTabs, updateConversationTab, focusConversationTab,
    ensureLiveTab, removeConversationTabsForBook, visibleSessionTabs, markArchiveOpened, createTabBranch,
    loadedSessions, loadedSessionsRef, failedSessionLoads, retrySessionRestoration,
    sessionTabsRestoreState, sessionTabsRestoreError, retryTabRestoration,
    sessionSaves, tabSaves, archiveSaves, sessionTransitionsRef, changingSessions, setSessionChanging,
    persistLiveSession, persistSessionTabs, persistArchiveHistory, flushSessionSaves, closeConversationTab, restoreRecentSession
  } = useConversationSessions({
    books, activeBookId: activeBook?.id, activeBookRef, libraryReady: libraryState === 'ready',
    workspaceReady, personaSettings, webSearchEnabled, closingRef, deletingBooksRef, deletingInsightsRef,
    onRestoreError: onSessionRestoreError
  })

  const { hasConversationRequest, enqueueConversationRequest, cancelRequest, cancelBookRequests, cancelTabRequests, cancelAllRequests } = useConversationRequests({
    conversationTabsRef, closingRef, updateConversationTab, persistArchiveHistory, reportProviderResult
  })

  const changePersonaSettings = (settings: PersonaSettings): boolean => {
    if (!persistPersonaSettings(settings)) return false
    setPersonaSettings(settings)
    return true
  }

  // 同一会话只允许一个进行中的请求；切换书籍不会取消其他书中正在生成的回答。
  const tabHasActiveRequest = (tabId: string): boolean => {
    const tab = conversationTabsRef.current.find((item) => item.id === tabId)
    if (!tab || closingRef.current || sessionTransitionsRef.current.has(tabId) || deletingBooksRef.current.has(tab.bookId) || (tab.insightId && deletingInsightsRef.current.has(tab.insightId))) return true
    if (tab.kind === 'live' && !loadedSessionsRef.current.has(tab.bookId)) return true
    return hasConversationRequest(tabId)
  }

  // Save before replacing the selection; a failed write leaves the old conversation intact.
  const replaceSession = async (tab: ConversationTab, next: () => Promise<Partial<ConversationTab>>): Promise<boolean> => {
    if (tabHasActiveRequest(tab.id)) return false
    setSessionChanging(tab.id, true)
    try {
      await persistLiveSession(tab)
      const changes = await next()
      if (conversationTabsRef.current.find((item) => item.id === tab.id) !== tab) return false
      updateConversationTab(tab.id, (current) => ({ ...current, ...changes }))
      return true
    } catch {
      pushToast(copy('assistant.sessionSaveFailed'), 'error')
      return false
    } finally {
      setSessionChanging(tab.id, false)
    }
  }

  const openBook = useCallback(async (book: BookRecord, landingPage: WorkspacePage | null = 'reading', options: { focusLiveTab?: boolean } = {}): Promise<void> => {
    if (isHighlightEditorOpen()) return
    // landingPage 为 null 表示不再切换页面（后台打开书籍）。
    if (landingPage) setPage(landingPage)
    setLeftPanelOpen(false); setPreparationBookId(null); setPdfDisplayOpen(false); setOcrReadingOpen(false)
    setTranslationPane(null)
    // 打开即成为顶栏标签；已存在的标签保留原书内页面，除非本次指定了其他书内页面。
    const tabPage = landingPage ? bookTabPage(landingPage) : null
    setBookTabs((current) => {
      const index = current.findIndex((tab) => tab.bookId === book.id)
      if (index < 0) return [...current, { bookId: book.id, page: tabPage ?? 'reading' }]
      if (!tabPage || current[index].page === tabPage) return current
      return current.map((tab, position) => position === index ? { ...tab, page: tabPage } : tab)
    })
    if (activeBookRef.current?.id === book.id && adapterRef.current) return
    const sequence = ++openSequenceRef.current
    const isCurrent = (): boolean => sequence === openSequenceRef.current && activeBookRef.current?.id === book.id
    const leftViewRevision = leftViewRevisionRef.current
    destroyReader()
    const liveTabId = ensureLiveTab(book)
    // 从归档等入口后台打开书籍时，保持调用方选中的会话标签。
    if (options.focusLiveTab !== false) focusConversationTab(liveTabId)
    setActiveBook(book)
    activeBookRef.current = book
    setBookState('loading')
    setBookError('')
    setSelection(null)
    setSelectionDraft(null)
    setToc([])
    setCollapsedTocItems(new Set())
    setHighlights([])
    highlightsRequestRef.current += 1
    setHighlightsLoading(false)
    setHighlightsError('')
    setPendingDeleteHighlightId(null)
    setCurrentLocator(book.lastLocator)
    setNaturalLocator(book.lastLocator)
    naturalChapterRef.current = null
    setCurrentChapterProgress(0)
    setCurrentChapterLabel('')
    setCurrentChapterHref(null)
    resetSearch()
    naturalPositionRef.current = { locator: book.lastLocator, progress: book.progress }

    try {
      const [payload, Reader] = await Promise.all([
        window.readerApi.readBook(book.id),
        loadReaderAdapter(book.format)
      ])
      if (!isCurrent() || !hostRef.current) return
      setActiveBook(payload.book)
      activeBookRef.current = payload.book
      setBooks((current) => current.map((item) => item.id === book.id ? payload.book : item))
      const adapter = new Reader(hostRef.current, {
        bookId: book.id,
        readPreparedOcrPage: (pageNumber) => window.readerApi.getBookOcrPage({ bookId: book.id, pageNumber }),
        onRelocated: ({ locator, progress, chapterProgress, chapterTitle, chapterTitleCopy, chapterHref, reason }) => {
          if (!isCurrent()) return
          const label = chapterTitleCopy ?? chapterTitle
          setCurrentLocator(locator)
          if (reason === 'natural' || (reason === 'restore' && !naturalChapterRef.current)) naturalChapterRef.current = { title: label, href: chapterHref ?? null, progress: chapterProgress }
          setCurrentChapterProgress(chapterProgress)
          if (reason === 'natural') {
            chapterTitleOverrideRef.current = null
            setCurrentChapterLabel(label)
            setCurrentChapterHref(chapterHref ?? null)
          } else if (!chapterTitleOverrideRef.current) {
            setCurrentChapterLabel(label)
            setCurrentChapterHref(chapterHref ?? null)
          }
          if (reason === 'natural') {
            naturalPositionRef.current = { locator, progress }
            setNaturalLocator(locator)
            scheduleProgress(book.id, locator, progress)
          } else if (reason === 'restore' && (book.format === 'pdf' || naturalPositionRef.current.locator === null)) {
            naturalPositionRef.current = { locator, progress }
            setNaturalLocator(locator)
          }
        },
        onSelectionChanged: (source) => { if (isCurrent()) setSelection(source) },
        onSelectionDraftChanged: (draft) => {
          if (!isCurrent()) return
          if (draft) dismissToast()
          setSelectionDraft(draft)
        },
        onImageRegionDraftChanged: (draft) => {
          if (!isCurrent()) return
          if (draft) dismissToast()
          setImageRegionDraft(draft)
        },
        onDisplaySettings: (trigger) => { if (isCurrent()) openSettings('reading', trigger) },
        onInternalNavigation: () => { if (isCurrent()) { dismissResult(); chapterTitleOverrideRef.current = null } },
        onNotice: ({ message, tone }) => { if (isCurrent()) pushToast(message, tone === 'info' ? 'neutral' : 'error') }
      })
      adapterRef.current = adapter
      await adapter.setPreferences(readingPreferencesRef.current)
      if (!isCurrent()) return
      const textMode = readTextReadingMode(book.id)
      await adapter.setTextMode?.(textMode)
      if (!isCurrent()) return
      const result = await adapter.open(payload.bytes, book.lastLocator, book.progress)
      if (!isCurrent()) return
      setToc(result.toc)
      setTextReadingMode(textMode)
      setTextRendering(result.textRendering ?? 'plain')
      setBookState('ready')
      if (leftViewRevision === leftViewRevisionRef.current) {
        setLeftView('toc')
      }
      void refreshHighlights(book.id)

      const nextTitle = result.metadata.title.trim() || titleFromOriginalName(book.originalName, payload.book.title)
      const nextAuthor = result.metadata.author?.trim() || null
      if (nextTitle !== payload.book.title || nextAuthor !== payload.book.author) {
        try {
          const updated = await window.readerApi.updateBookMetadata(book.id, nextTitle, nextAuthor)
          if (deletingBooksRef.current.has(book.id)) return
          const metadata = { title: updated.title, author: updated.author }
          const active = activeBookRef.current
          if (active && isCurrent()) {
            activeBookRef.current = { ...active, ...metadata }
            setActiveBook((current) => current?.id === book.id ? { ...current, ...metadata } : current)
          }
          setBooks((current) => current.map((item) => item.id === book.id ? { ...item, ...metadata } : item))
          commitConversationTabs((current) => current.map((tab) => (
            tab.kind === 'live' && tab.bookId === book.id ? { ...tab, title: metadata.title } : tab
          )))
          void refreshInsights()
        } catch {
          // Metadata enrichment is optional; reading remains available.
        }
      }
    } catch (error) {
      if (!isCurrent()) return
      adapterRef.current?.destroy()
      adapterRef.current = null
      if (hostRef.current) hostRef.current.replaceChildren()
      setBookState('error')
      setBookError(readableError(error, copy('reader.openFailed')))
    }
  }, [commitConversationTabs, destroyReader, dismissResult, dismissToast, ensureLiveTab, focusConversationTab, isHighlightEditorOpen, pushToast, refreshHighlights, refreshInsights, scheduleProgress, openSettings, resetSearch])

  const changeTextReadingMode = useCallback(async (mode: TextReadingMode): Promise<void> => {
    if (!isTextReadingMode(mode)) return
    const adapter = adapterRef.current, book = activeBookRef.current
    if (!adapter?.setTextMode || book?.format !== 'txt') return
    resetSearch(true)
    try {
      const result = await adapter.setTextMode(mode)
      if (adapterRef.current !== adapter || activeBookRef.current?.id !== book.id) return
      setTextReadingMode(mode)
      if (result) { setToc(result.toc); setTextRendering(result.textRendering ?? 'plain') }
      setSelection(null)
      resetSearch(true)
      if (!saveTextReadingMode(book.id, mode)) pushToast(copy('settings.textModeSaveFailed'), 'error')
    } catch (error) { pushToast(readableError(error, copy('reader.openFailed')), 'error') }
  }, [pushToast, resetSearch])

  useEffect(() => {
    const initialize = async (): Promise<void> => {
      if (!window.readerApi) {
        setLibraryState('error')
        setLibraryError(copy('reader.bridgeFailed'))
        return
      }
      await Promise.all([refreshBooks(), refreshInsights()])
    }
    void initialize()
    return () => {
      openSequenceRef.current += 1
      destroyReader()
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [destroyReader, refreshBooks, refreshInsights])

  useEffect(() => {
    if (libraryState !== 'ready' || workspaceRestored.current) return
    workspaceRestored.current = true
    const saved = initialWorkspace.current
    // 书已被删除的标签不再恢复；标签列表随工作区状态持久化。
    setBookTabs(saved.tabs.filter((tab) => books.some((book) => book.id === tab.bookId)))
    const target = books.find((book) => book.id === saved.bookId)
    if (target) void openBook(target, saved.page).then(() => setWorkspaceReady(true))
    else { if (saved.page === 'archives') setPage('archives'); setWorkspaceReady(true) }
  }, [books, libraryState, openBook])

  const changeSessionPersona = (tab: ConversationTab, persona: PersonaSelection | null): void => {
    updateConversationTab(tab.id, (current) => ({ ...current, persona }))
    if (tab.kind === 'archive' && tab.insightId) void persistArchiveHistory(tab.bookId, tab.insightId, tab.turns, persona).catch(() => undefined)
  }

  const savePersonaAs = (persona: PersonaSelection): PersonaSelection | null => {
    if (personaSettings.presets.length >= MAX_PERSONAS) return null
    const preset = { id: crypto.randomUUID(), name: persona.name, prompt: persona.prompt }
    if (!changePersonaSettings({ ...personaSettings, presets: [...personaSettings.presets, preset] })) {
      pushToast(copy('persona.saveFailed'), 'error')
      return null
    }
    pushToast(copy('persona.saved'), 'success')
    return personaFromPreset(preset)
  }

  const saveSessionPersonaAs = (tab: ConversationTab, persona: PersonaSelection): void => {
    const saved = savePersonaAs(persona)
    if (saved) changeSessionPersona(tab, saved)
  }

  // 清空会话：先取消该书排队中与进行中的请求，否则名额释放后模型仍会被调用，
  // 而对应的轮次已经被清掉，回答无处落地。
  const clearLiveSession = async (tab: ConversationTab): Promise<void> => {
    if (sessionTransitionsRef.current.has(tab.id) || closingRef.current) return
    setSessionChanging(tab.id, true)
    setPendingClearSession(false)
    try {
      await cancelTabRequests(tab.id)
      // Finish older writes before deleting, so they cannot recreate the cleared conversation.
      await sessionSaves.wait(tab.bookId).catch(() => undefined)
      await window.readerApi.deleteBookSession(tab.bookId, tab.conversationId)
      sessionSaves.forget(tab.bookId)
      updateConversationTab(tab.id, (current) => ({
        ...current,
        conversationId: crypto.randomUUID(),
        scope: 'book',
        persona: defaultPersona(personaSettings),
        webSearch: webSearchEnabled ? 'auto' : 'off',
        selection: null,
        draft: '',
        turns: []
      }))
    } catch {
      pushToast(copy('assistant.sessionSaveFailed'), 'error')
    } finally {
      setSessionChanging(tab.id, false)
    }
  }

  const sessionOperationInProgress = useCallback(() => Boolean(
    sessionTransitionsRef.current.size || deletingBooksRef.current.size || deletingInsightsRef.current.size
  ), [sessionTransitionsRef])
  const prepareClose = useCallback(async (): Promise<void> => {
    if (progressTimerRef.current) {
      clearTimeout(progressTimerRef.current)
      progressTimerRef.current = null
    }
    await cancelAllRequests()
    await flushProgress()
  }, [cancelAllRequests, flushProgress])
  const { closing, closeSaveFailed, retryingSaves, retrySessionSaves, storageWorking, runStorageOperation } = useAppClose({
    closingRef, canLeaveWorkspace: highlightEditor.canLeaveWorkspace, isBusy: sessionOperationInProgress, prepareClose, flushSessions: flushSessionSaves,
    closeWorkbenches, resumeWorkbenches, retryWorkbenchSaves, retryTabRestoration
  })

  useEffect(() => {
    const dispose = (): void => coverCache.dispose()
    window.addEventListener('unload', dispose)
    return () => window.removeEventListener('unload', dispose)
  }, [coverCache])

  const showLibraryAfterImport = useCallback(() => selectLeftView('library'), [selectLeftView])
  const { importing, importDialogState, dropOverlay, importReturnFocusRef, importBooks, cancelBookImport, closeBookImportDialog } = useBookImport({
    refreshBooks, openBook, onShowLibrary: showLibraryAfterImport, pushToast, dismissToast, dropsBlocked: isHighlightEditorOpen
  })

  const focusAssistantComposer = useCallback((): void => followupRef.current?.focus({ preventScroll: true }), [])
  const { fullscreen, toggleFullscreen, openAssistant, assistantContainer } = useReadingFullscreen({
    reading: page === 'reading' && Boolean(activeBook),
    blocked: closing || settingsOpen || Boolean(preparationBookId || detailsBook || highlightEditor.draft || selectionDraft || imageRegionDraft || importDialogState),
    theme: resolvedTheme,
    scale: interfaceScale,
    language: uiLanguage,
    focusComposer: focusAssistantComposer,
    onError: pushToast
  })
  const fullscreenReading = fullscreen && page === 'reading' && Boolean(activeBook)
  const focusReadingArea = useCallback(() => {
    const host = hostRef.current
    const readingArea = translationPane === 'open' ? readerSurfaceRef.current?.querySelector<HTMLElement>('.translation-body') : ocrReadingOpen
      ? readerSurfaceRef.current?.querySelector<HTMLElement>('.ocr-reading-text')
      : host?.querySelector<HTMLElement>('.epub-container') ?? host
    readingArea?.focus({ preventScroll: true })
  }, [ocrReadingOpen, translationPane])
  useLayoutEffect(() => {
    if (fullscreenReading) focusReadingArea()
  }, [fullscreenReading, focusReadingArea])

  const openSearchView = useCallback((): void => {
    if (!activeBookRef.current || !adapterRef.current) return
    selectLeftView('search')
    focusSearchInput(searchInputRef.current)
  }, [searchInputRef, selectLeftView])

  const drawerRailRef = useRef<HTMLElement>(null)
  const closeReaderDrawer = (): void => {
    drawerRailRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true })
    setLeftPanelOpen(false)
  }

  const toggleLeftPanelView = useCallback((view: Exclude<LeftView, 'library'>): void => {
    if (leftPanelOpen && leftView === view) {
      setLeftPanelOpen(false)
      return
    }
    if (view === 'search') openSearchView()
    else selectLeftView(view)
  }, [leftPanelOpen, leftView, openSearchView, selectLeftView])

  // 正文首次可见时，快捷键就要使用当前页面和就绪状态。
  useLayoutEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (isHighlightEditorOpen() || event.isComposing || event.defaultPrevented) return
      if (isFindShortcut(event)) {
        if (document.querySelector('[aria-modal="true"]') || document.activeElement?.closest('[role="dialog"]')) return
        if (page === 'reading' && bookState === 'ready') {
          event.preventDefault()
          openSearchView()
          return
        }
        const input = page === 'library' ? librarySearchRef.current :
          assistantDialogRef.current?.querySelector<HTMLInputElement>('input[type="search"]')
        if (input) {
          event.preventDefault()
          focusSearchInput(input)
        } else {
          const search = assistantDialogRef.current?.querySelector<HTMLButtonElement>('.workbench-search-open')
          if (search) {
            event.preventDefault()
            search.click()
          }
        }
        return
      }
      if (event.key === 'Escape' && !isSelectPickerOpen(event.target) && !settingsOpen && !assistantDialogOpen && !detailsBook) {
        const focused = document.activeElement
        if (!selection && page === 'reading' && leftPanelOpen && focused &&
          (drawerRef.current?.parentElement?.contains(focused) || drawerRailRef.current?.contains(focused))) {
          event.preventDefault()
          closeReaderDrawer()
          return
        }
        adapterRef.current?.clearSelection()
        setSelection(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [assistantDialogOpen, bookState, detailsBook, drawerRef, isHighlightEditorOpen, leftPanelOpen, openSearchView, page, selection, settingsOpen])

  const enqueueRequest = async (action: LlmAction, question: string, tabId: string, sourceSelection?: ReaderSource,
    replaceTurnId?: string, personalNotes?: QuestionNote[], replayPersonalNotes?: QuestionNoteReplay): Promise<boolean> => {
    const cleanQuestion = question.trim()
    if (!cleanQuestion || !providerIsConfigured(provider)) return false
    let tab = conversationTabsRef.current.find((candidate) => candidate.id === tabId)
    if (!tab || closingRef.current || tabHasActiveRequest(tab.id)) return false
    if (!replaceTurnId && archiveAtLimit(tab)) { pushToast(copy('branch.limit'), 'error'); return false }
    const scope = sourceSelection ? 'selection' : tab.scope
    const context = scope === 'book' ? null : sourceSelection ?? tab.selection
    if (scope === 'selection' && !context) return false

    if (replayPersonalNotes) {
      try {
        if (tab.kind === 'live') await persistLiveSession(tab)
        else if (tab.insightId) await persistArchiveHistory(tab.bookId, tab.insightId, tab.turns, tab.persona, tab.webSearch)
      } catch { pushToast(copy('assistant.sessionSaveFailed'), 'error'); return false }
    }

    let imageDataUrl: string | undefined
    if (isPdfImageRegion(context)) {
      try {
        imageDataUrl = await adapterRef.current?.captureImageRegion?.(context)
        if (!imageDataUrl) throw new Error(copy('visual.renderFailed'))
      } catch { pushToast(copy('visual.renderFailed'), 'error'); return false }
    }
    if (closingRef.current || tabHasActiveRequest(tab.id) || conversationTabsRef.current.find((candidate) => candidate.id === tabId) !== tab) return false
    const newContext = scope !== tab.scope || (scope === 'selection' && tab.selection?.anchor !== context?.anchor)
    if (newContext) {
      if (!await replaceSession(tab, async () => ({ conversationId: crypto.randomUUID(), scope, selection: context, turns: [], draft: '', persona: defaultPersona(personaSettings), webSearch: webSearchEnabled ? 'auto' : 'off' }))) return false
      tab = conversationTabsRef.current.find((candidate) => candidate.id === tabId)!
    }
    if (closingRef.current || tabHasActiveRequest(tab.id)) return false
    const conversationId = tab.conversationId
    const priorTurns = newContext ? [] : tab.turns.filter((turn) => turn.id !== replaceTurnId && turn.status === 'completed' && turn.answer)
    const requestId = createId()
    const turn: ConversationTurn = {
      ...(replaceTurnId && personalNotes?.length ? { replacing: tab.turns.at(-1) } : {}),
      id: createId(),
      requestId,
      selection: context,
      action,
      actionLabel: assistantActionLabel(assistantActions, action),
      question: cleanQuestion,
      answer: '',
      model: provider.model,
      persona: tab.persona,
      status: 'queued'
    }

    updateConversationTab(tab.id, (current) => ({
      ...current,
      conversationId,
      selection: context,
      scope,
      turns: newContext ? [turn] : [...current.turns.filter((item) => item.id !== replaceTurnId), turn],
      draft: replaceTurnId ? current.draft : '',
      draftNotes: replaceTurnId ? current.draftNotes : undefined
    }))
    focusConversationTab(tab.id)
    adapterRef.current?.clearSelection()
    setSelection(null)
    enqueueConversationRequest(tab.id, {
      ...(personalNotes?.length ? { personalNotes, replayPersonalNotes } : {}),
      requestId,
      conversationId,
      action,
      question: cleanQuestion,
      ...(tab.persona ? { persona: tab.persona.prompt } : {}),
      webSearch: isPdfImageRegion(context) ? 'off' : tab.webSearch,
      ...(scope === 'book' ? { scope: 'book' as const, bookId: tab.bookId }
        : isPdfImageRegion(context) ? { scope: 'visual' as const, selection: context, imageDataUrl: imageDataUrl! }
          : { scope: 'selection' as const, selection: context! }),
      historyCandidateMessages: Math.min(priorTurns.length * 2, 1_000_000),
      ...followupHistory(priorTurns.slice(-15))
    }, getProviderRevision())
    return true
  }
  // 划词工具栏跟随选区:出现时同步定位,滚动/缩放时按帧重算并直接写样式,
  // 避免经过 React 状态造成级联渲染。
  useSelectionToolbar({
    hostRef, surfaceRef: readerSurfaceRef, toolbarRef: selectionToolbarRef,
    selection, ready: bookState === 'ready', interfaceScale
  })

  const handleSelectionAction = async (action: LlmAction, trigger: HTMLButtonElement): Promise<void> => {
    if (compactWindow) setLeftPanelOpen(false)
    if (!selection || !activeBook) return
    const liveTabId = ensureLiveTab(activeBook)
    readingGuide.dismiss('reading')
    if (action !== 'ask' && !providerIsConfigured(provider)) {
      const tab = conversationTabsRef.current.find((item) => item.id === liveTabId)
      if (!tab || tabHasActiveRequest(tab.id)) return
      setPendingSelectionAction({ tabId: tab.id, conversationId: tab.conversationId, source: selection, action,
        question: isPdfImageRegion(selection) ? copy('assistant.pdfRegionPrompt') : assistantActions[action].prompt })
      openSettings('model', trigger)
      return
    }
    setPendingSelectionAction(null)
    if (action === 'ask') {
      const liveTab = conversationTabsRef.current.find((tab) => tab.id === liveTabId)
      if (!liveTab || tabHasActiveRequest(liveTab.id)) return
      const isNew = liveTab.scope !== 'selection' || liveTab.selection?.anchor !== selection.anchor
      if (isNew && !await replaceSession(liveTab, async () => ({ conversationId: crypto.randomUUID(), selection, scope: 'selection', turns: [], draft: '', persona: defaultPersona(personaSettings), webSearch: webSearchEnabled ? 'auto' : 'off' }))) return
      focusConversationTab(liveTabId)
      adapterRef.current?.clearSelection()
      setSelection(null)
      if (fullscreenReading) void openAssistant('composer')
      else window.setTimeout(focusAssistantComposer, 0)
      return
    }
    if (fullscreenReading) void openAssistant()
    await enqueueRequest(action, isPdfImageRegion(selection) ? copy('assistant.pdfRegionPrompt') : assistantActions[action].prompt, liveTabId, selection)
  }

  const continueSelectionAction = async (): Promise<void> => {
    const pending = pendingSelectionAction
    if (!pending) return
    const tab = conversationTabsRef.current.find((item) => item.id === pending.tabId)
    if (activeBookRef.current?.id !== pending.source.bookId || tab?.conversationId !== pending.conversationId) {
      setPendingSelectionAction(null)
      return
    }
    if (await enqueueRequest(pending.action, pending.question, pending.tabId, pending.source)) setPendingSelectionAction(null)
  }

  const submitTabQuestion = (tabId: string): void => {
    const tab = conversationTabsRef.current.find((candidate) => candidate.id === tabId)
    if (!tab || tabHasActiveRequest(tab.id) || !providerIsConfigured(provider) || (tab.scope === 'book' ? analysis.states[tab.bookId]?.document?.status !== 'ready' : !tab.selection) || !tab.draft.trim()) return
    void enqueueRequest('ask', tab.draft, tabId, undefined, undefined, tab.draftNotes)
  }

  // 重新生成 / 改写问题只作用于最后一轮：截断到该轮之前再重新发送。
  const lastTurnIndex = (tab: ConversationTab, turnId: string): number => {
    const index = tab.turns.findIndex((turn) => turn.id === turnId)
    return index === tab.turns.length - 1 ? index : -1
  }
  const regenerateTurn = (tab: ConversationTab, turnId: string, notes?: QuestionNote[], replay?: boolean): void => {
    const index = lastTurnIndex(tab, turnId)
    if (index < 0 || tabHasActiveRequest(tab.id)) return
    const turn = tab.turns[index]
    const scope = turn.selection ? 'selection' : 'book'
    if (!providerIsConfigured(provider)) return
    if (scope === 'book' && analysis.states[tab.bookId]?.document?.status !== 'ready') return
    const origin = replay ? (tab.insightId ? { insightId: tab.insightId } : { turnId }) : undefined
    void enqueueRequest(turn.action, turn.question, tab.id, turn.selection ?? undefined, turnId, notes, origin)
  }
  const editTurnQuestion = (tab: ConversationTab, turnId: string): void => {
    const index = lastTurnIndex(tab, turnId)
    if (index < 0) return
    const turn = tab.turns[index]
    updateConversationTab(tab.id, (current) => ({
      ...current,
      turns: current.turns.filter((item) => item.id !== turnId),
      draft: turn.question
    }))
    window.setTimeout(() => followupRef.current?.focus(), 0)
  }

  const submitActiveQuestion = (event: FormEvent): void => {
    event.preventDefault()
    const tabId = activeTabIdRef.current
    if (!tabId) return
    submitTabQuestion(tabId)
  }

  const submitSidebarQuestion = (event: FormEvent): void => {
    event.preventDefault()
    const bookId = activeBookRef.current?.id
    const tab = bookId ? conversationTabsRef.current.find((candidate) => candidate.id === activeTabIdRef.current && candidate.bookId === bookId)
      ?? conversationTabsRef.current.find((candidate) => candidate.kind === 'live' && candidate.bookId === bookId) : undefined
    if (!tab) return
    submitTabQuestion(tab.id)
  }

  const navigateToAnchor = useCallback(async (
    anchor: string, showSelection = false, chapterTitle?: string | ReaderTitleCopy, currentSearch?: () => boolean
  ): Promise<boolean> => {
    const adapter = adapterRef.current
    if (!adapter) return false
    const visit = readingVisitRef.current
    const isCurrent = () => readingVisitRef.current === visit && adapterRef.current === adapter && (!currentSearch || currentSearch())
    if (!currentSearch) dismissResult()
    setTranslationPane((current) => current && 'page')
    setOcrReadingOpen(false)
    setPage('reading')
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (!isCurrent()) return false
    try {
      if (currentSearch) {
        adapter.clearSelection()
        setSelection(null)
      }
      const selected = showSelection && await adapter.selectAnchor(anchor)
      if (!isCurrent()) return false
      if (!selected) {
        await adapter.goTo(anchor, isCurrent)
        if (!isCurrent()) return false
        if (showSelection) await adapter.selectAnchor(anchor)
      }
      if (!isCurrent()) return false
      await adapter.highlight(anchor, isCurrent)
      if (!isCurrent()) return false
      if (chapterTitle) {
        chapterTitleOverrideRef.current = chapterTitle
        setCurrentChapterLabel(chapterTitle)
        setCurrentLocator(anchor)
      }
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = setTimeout(() => {
        adapter.clearHighlight()
        highlightTimerRef.current = null
      }, 2_800)
      return true
    } catch (error) {
      if (isCurrent()) pushToast(readableError(error, copy('reader.navigateSourceFailed')), 'error')
      return false
    }
  }, [dismissResult, pushToast])

  const navigateTranslationPage = useCallback((page: number) => {
    void navigateToAnchor('pdfpos:' + page + ':0')
  }, [navigateToAnchor])

  const navigateConversationSource = useCallback((anchor: string, chapterTitle?: string): void => {
    if (!adapterRef.current) return
    rememberConversation()
    void navigateToAnchor(anchor, false, chapterTitle)
  }, [navigateToAnchor, rememberConversation])

  const navigateToSidebarAnswerSource = useCallback((anchor: string, chapterTitle?: string): void => {
    dismissReadingGuide('answer')
    void navigateToAnchor(anchor, false, chapterTitle)
  }, [dismissReadingGuide, navigateToAnchor])

  const navigateWorkbenchSource = useCallback(async (bookId: string, anchor: string, chapterTitle?: string): Promise<void> => {
    const book = books.find((item) => item.id === bookId)
    if (!book) { pushToast(copy('workbench.missingSource'), 'error'); return }
    const keyboard = document.activeElement?.matches(':focus-visible')
    rememberWorkbench()
    const visit = readingVisitRef.current
    await openBook(book, 'reading', { focusLiveTab: false })
    if (readingVisitRef.current === visit && activeBookRef.current?.id === bookId && adapterRef.current) {
      const jumped = await navigateToAnchor(anchor, false, chapterTitle)
      if (jumped && keyboard && document.activeElement === document.body) focusReadingArea()
    }
  }, [books, focusReadingArea, navigateToAnchor, openBook, pushToast, rememberWorkbench])

  const navigateToSearchResult = async (index: number): Promise<void> => {
    const viewRevision = leftViewRevisionRef.current
    const jumped = await readerSearch.navigateResult(index, (result, isCurrent) =>
      navigateToAnchor(result.anchor, false, result.chapterTitleCopy ?? result.chapterTitle, isCurrent))
    if (jumped && compactWindow && leftViewRevisionRef.current === viewRevision) setLeftPanelOpen(false)
  }

  const navigateOcrPage = useCallback(async (pageNumber: number): Promise<void> => {
    const adapter = adapterRef.current
    if (!adapter) return
    dismissResult()
    adapter.clearSelection(); setSelection(null)
    chapterTitleOverrideRef.current = null
    await adapter.goTo(`pdfpos:${pageNumber}:0`)
  }, [dismissResult])
  const closeOcrReader = useCallback((restoreFocus = true): void => {
    adapterRef.current?.clearSelection(); setSelection(null); setOcrReadingOpen(false)
    if (restoreFocus) requestAnimationFrame(() => ocrReadingToggleRef.current?.focus({ preventScroll: true }))
  }, [])

  const openInsight = useCallback(async (insight: InsightArchivePreview, signal: AbortSignal, position: ResultPosition, hit?: ConversationHit): Promise<void> => {
    const isCurrent = (): boolean => !signal.aborted && !closingRef.current &&
      !deletingBooksRef.current.has(insight.bookId) && !deletingInsightsRef.current.has(insight.id)
    if (!isCurrent()) return
    const book = books.find((candidate) => candidate.id === insight.bookId)
    if (activeBookRef.current?.id !== insight.bookId && !book) {
      pushToast(copy('insights.bookMissing'), 'error')
      return
    }

    const findTab = (): ConversationTab | undefined => conversationTabsRef.current.find(
      (tab) => tab.kind === 'archive' && tab.insightId === insight.id
    )
    let tab = findTab()
    if (!tab) {
      let record: InsightArchiveRecord | undefined
      try {
        const records = await window.readerApi.readInsightArchives([insight.id])
        record = records[0]
      } catch (error) {
        if (isCurrent()) pushToast(readableError(error, copy('insights.readFailed')), 'error')
        return
      }
      if (!isCurrent()) return
      if (!record || record.bookId !== insight.bookId) {
        setInsights((current) => current.filter((candidate) => candidate.id !== insight.id))
        pushToast(copy('insights.alreadyRemoved'), 'neutral')
        return
      }
      tab = findTab()
      if (!tab) {
        const archiveTab = createArchiveTab(record)
        commitConversationTabs((current) => [...current, archiveTab])
        tab = archiveTab
      }
    }
    // 先进入对话页，目标书籍在后台打开，避免先跳到书籍页面。
    markArchiveOpened(insight.id)
    rememberArchive(position)
    if (hit && (hit.field === 'quote' || tab.turns[0]?.[hit.field] === insight[hit.field])) {
      openHit(conversationKey(tab), { ...hit, turnId: tab.turns[0]?.id })
    }
    focusConversationTab(tab.id)
    setPage('conversation')
    if (!book || activeBookRef.current?.id === insight.bookId) return
    adapterRef.current?.clearSelection()
    setSelection(null)
    await openBook(book, null, { focusLiveTab: false })
    if (activeBookRef.current?.id === insight.bookId && !adapterRef.current) {
      pushToast(copy('reader.openFailed'), 'error')
    }
  }, [books, commitConversationTabs, conversationTabsRef, focusConversationTab, markArchiveOpened, openBook, openHit, pushToast, rememberArchive])

  const activateSessionTab = useCallback(async (tabId: string): Promise<void> => {
    const tab = conversationTabsRef.current.find((candidate) => candidate.id === tabId)
    if (!tab) return
    if (activeBookRef.current?.id !== tab.bookId) {
      const book = books.find((candidate) => candidate.id === tab.bookId)
      if (!book) {
        pushToast(copy('insights.bookMissing'), 'error')
        return
      }
      // 先切到对话页并在后台打开书籍：切换到其他书的会话时不闪回书籍页面。
      focusConversationTab(tabId)
      setPage('conversation')
      await openBook(book, null, { focusLiveTab: false })
      if (activeBookRef.current?.id === tab.bookId && !adapterRef.current) {
        pushToast(copy('reader.openFailed'), 'error')
      }
      return
    }
    focusConversationTab(tabId)
    setPage('conversation')
  }, [books, conversationTabsRef, focusConversationTab, openBook, pushToast])
  const toggleTocItem = useCallback((id: string) => {
    setCollapsedTocItems(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  const navigateToToc = useCallback(async (item: ReaderTocItem, trigger: HTMLButtonElement): Promise<void> => {
    const adapter = adapterRef.current
    if (!adapter) return
    const viewRevision = leftViewRevisionRef.current
    const { href } = item
    const chapterTitle = item.labelCopy ?? item.label
    try {
      dismissResult()
      clearNavigationHighlight()
      setTranslationPane((current) => current && 'page')
      await adapter.goTo(href)
      if (adapterRef.current !== adapter) return
      if (compactWindow && leftViewRevisionRef.current === viewRevision) {
        if (document.activeElement === trigger) focusReadingArea()
        setLeftPanelOpen(false)
      }
      if (chapterTitle) {
        chapterTitleOverrideRef.current = chapterTitle
        setCurrentChapterLabel(chapterTitle)
        setCurrentChapterHref(href)
        setCurrentChapterProgress(0)
      }
    } catch (error) {
      pushToast(readableError(error, copy('reader.navigateChapterFailed')), 'error')
    }
  }, [clearNavigationHighlight, compactWindow, dismissResult, focusReadingArea, pushToast])

  const returnToReading = useCallback(async (trigger: HTMLButtonElement): Promise<void> => {
    const target = naturalPositionRef.current.locator
    const adapter = adapterRef.current
    if (!target || !adapter) return
    try {
      dismissResult()
      clearNavigationHighlight()
      setTranslationPane((current) => current && 'page')
      const chapter = naturalChapterRef.current
      chapterTitleOverrideRef.current = chapter?.title ?? null
      // The return control disappears on relocation. Move focus before the
      // async jump so its completion cannot steal focus from a later action.
      if (document.activeElement === trigger) focusReadingArea()
      await adapter.goTo(target)
      if (adapterRef.current !== adapter) return
      if (compactWindow) setLeftPanelOpen(false)
      setCurrentLocator(target)
      if (chapter) { setCurrentChapterLabel(chapter.title); setCurrentChapterHref(chapter.href); setCurrentChapterProgress(chapter.progress) }
    } catch (error) {
      pushToast(readableError(error, copy('reader.navigateChapterFailed')), 'error')
    }
  }, [clearNavigationHighlight, compactWindow, dismissResult, focusReadingArea, pushToast])

  const saveSelectionHighlight = async (): Promise<void> => {
    if (!selection || isPdfImageRegion(selection) || !activeBook) return
    const target = selection
    try {
      await window.readerApi.saveHighlight({
        bookId: target.bookId,
        quote: target.quote,
        anchor: target.anchor,
        chapterTitle: target.chapterTitle
      })
      adapterRef.current?.clearSelection()
      setSelection(null)
      await refreshHighlights(activeBook.id)
      pushToast(copy('highlights.savedToast'), 'success')
    } catch (error) {
      pushToast(readableError(error, copy('highlights.saveFailed')), 'error')
    }
  }

  const closeBookSession = async (bookId: string, options: { dropConversations?: boolean } = {}): Promise<void> => {
    if (activeBookRef.current?.id !== bookId) return
    openSequenceRef.current += 1
    const savedProgress = flushProgress()
    destroyReader()
    activeBookRef.current = null
    setActiveBook(null)
    setBookState('idle')
    setBookError('')
    setSelection(null)
    setPage('library')
    setPreparationBookId(null)
    setToc([])
    setCollapsedTocItems(new Set())
    setHighlights([])
    highlightsRequestRef.current += 1
    setHighlightsLoading(false)
    setHighlightsError('')
    setPendingDeleteHighlightId(null)
    setCurrentLocator(null)
    setNaturalLocator(null)
    setCurrentChapterProgress(0)
    setCurrentChapterLabel('')
    setCurrentChapterHref(null)
    resetSearch()
    naturalPositionRef.current = { locator: null, progress: 0 }
    if (detailsBook?.id === bookId) setDetailsBook(null)
    setLeftView('library')

    await savedProgress
    if (options.dropConversations) {
      // 书籍被删除时丢弃它的会话与请求；关闭标签只是回到书库，保留逐书草稿与历史。
      await cancelBookRequests(bookId)
      removeConversationTabsForBook(bookId)
    }
  }

  const removeBookTab = (bookId: string): void => {
    setBookTabs((current) => current.filter((tab) => tab.bookId !== bookId))
  }

  // 拖拽重排标签：只改变标签顺序，不改变活动书籍。
  const moveBookTab = (sourceId: string, targetId: string): void => {
    if (sourceId === targetId) return
    setBookTabs((current) => {
      const from = current.findIndex((tab) => tab.bookId === sourceId)
      const to = current.findIndex((tab) => tab.bookId === targetId)
      if (from < 0 || to < 0) return current
      const next = [...current]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  const activateBookTab = (tab: BookTabState): void => {
    const book = books.find((candidate) => candidate.id === tab.bookId)
    if (!book) {
      removeBookTab(tab.bookId)
      return
    }
    if (activeBookRef.current?.id === tab.bookId && adapterRef.current) {
      setPage(tab.page)
      return
    }
    void openBook(book, tab.page)
  }

  const closeBookTab = (bookId: string): void => {
    removeBookTab(bookId)
    if (activeBookRef.current?.id === bookId) void closeBookSession(bookId)
  }

  // 会话标签拖拽重排：顺序即会话列表顺序，live 不再固定置顶。
  const moveConversationTab = (sourceId: string, targetId: string): void => {
    if (sourceId === targetId) return
    commitConversationTabs((current) => {
      const from = current.findIndex((tab) => tab.id === sourceId)
      const to = current.findIndex((tab) => tab.id === targetId)
      if (from < 0 || to < 0) return current
      const next = [...current]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  const deleteBook = async (book: BookRecord): Promise<void> => {
    if (deletingBookId || isHighlightEditorOpen()) return
    setDeletingBookId(book.id)
    deletingBooksRef.current.add(book.id)
    const archiveIds = conversationTabsRef.current.filter((tab) => tab.bookId === book.id && tab.insightId).map((tab) => tab.insightId!)
    try {
      await cancelBookRequests(book.id)
      await Promise.allSettled([sessionSaves.wait(book.id), tabSaves.wait('tabs'), ...archiveIds.map((id) => archiveSaves.wait(id))])
      const deleted = await window.readerApi.deleteBook(book.id)
      sessionSaves.forget(book.id)
      for (const id of archiveIds) archiveSaves.forget(id)
      await closeBookSession(book.id, { dropConversations: true })
      removeConversationTabsForBook(book.id)
      deletingBooksRef.current.delete(book.id)
      void persistSessionTabs().catch(() => undefined)
      coverCache.remove(book.id)
      if (detailsBook?.id === book.id) setDetailsBook(null)
      if (deleted) {
        setBooks((current) => current.filter((item) => item.id !== book.id))
        removeConversationTabsForBook(book.id)
        removeBookTab(book.id)
        await refreshInsights()
        pushToast(copy('library.deletedToast', { title: book.title }), 'success')
      } else {
        removeBookTab(book.id)
        await Promise.all([refreshBooks(), refreshInsights()])
        pushToast(copy('library.alreadyRemoved'), 'neutral')
      }
    } catch (error) {
      pushToast(readableError(error, copy('library.deleteFailed')), 'error')
    } finally {
      deletingBooksRef.current.delete(book.id)
      setDeletingBookId(null)
    }
  }

  const deleteHighlight = async (highlightId: string): Promise<void> => {
    if (isHighlightEditorOpen()) return
    try {
      const deleted = await window.readerApi.deleteHighlight(highlightId)
      setPendingDeleteHighlightId(null)
      if (activeBook) await refreshHighlights(activeBook.id)
      pushToast(deleted ? copy('highlights.removed') : copy('highlights.removed'), 'neutral')
    } catch (error) {
      pushToast(readableError(error, copy('highlights.removeFailed')), 'error')
    }
  }

  const deleteInsight = async (insightId: string): Promise<void> => {
    if (deletingInsightsRef.current.has(insightId)) return
    deletingInsightsRef.current.add(insightId)
    try {
      const tab = conversationTabsRef.current.find((candidate) => candidate.insightId === insightId)
      if (tab) await cancelTabRequests(tab.id)
      await Promise.allSettled([archiveSaves.wait(insightId), tabSaves.wait('tabs')])
      const target = insights.find((insight) => insight.id === insightId)
      const deleted = await window.readerApi.deleteInsight(insightId)
      archiveSaves.forget(insightId)
      setPendingDeleteInsightId(null)
      setInsights((current) => current.filter((insight) => insight.id !== insightId))

      const removedTab = conversationTabsRef.current.find((tab) => tab.kind === 'archive' && tab.insightId === insightId)
      const remaining = commitConversationTabs((current) => {
        let next = current.filter((tab) => tab.kind !== 'archive' || tab.insightId !== insightId)
        if (target) {
          next = next.map((tab) => ({
            ...tab,
            turns: tab.turns.map((turn) => (
              turn.question === target.question && turn.answer === target.answer
                ? { ...turn, saved: false }
                : turn
            ))
          }))
        }
        return next
      })
      if (removedTab && activeTabIdRef.current === removedTab.id) {
        const activeBookId = activeBookRef.current?.id
        const fallback = remaining.find((tab) => tab.kind === 'live' && tab.bookId === activeBookId) ?? remaining[0]
        focusConversationTab(fallback?.id ?? null)
      }

      deletingInsightsRef.current.delete(insightId)
      void persistSessionTabs().catch(() => undefined)
      if (!deleted) void refreshInsights()
      pushToast(deleted ? copy('insights.removed') : copy('insights.alreadyRemoved'), 'neutral')
    } catch (error) {
      pushToast(readableError(error, copy('insights.removeFailed')), 'error')
    } finally { deletingInsightsRef.current.delete(insightId) }
  }

  const handleExportInsights = async (scope: InsightExportScope): Promise<void> => {
    if (exportingInsights) return
    setExportingInsights(true)
    try {
      const result = await window.readerApi.exportInsights(scope)
      if (!result.canceled) {
        pushToast(copy('insights.exportedToast', { fileName: result.fileName }), 'success')
      }
    } catch (error) {
      pushToast(readableError(error, copy('insights.exportFailed')), 'error')
    } finally {
      setExportingInsights(false)
    }
  }

  const saveTurn = useCallback(async (tabId: string, turn: ConversationTurn): Promise<void> => {
    const tab = conversationTabsRef.current.find((candidate) => candidate.id === tabId)
    if (!tab || turn.status !== 'completed' || !turn.answer || turn.saved) return
    try {
      await window.readerApi.saveInsight({
        bookId: tab.bookId,
        conversationId: tab.conversationId,
        selection: turn.selection,
        context: turn.context,
        question: turn.question,
        answer: turn.answer,
        model: turn.model || provider.model,
        webSearch: tab.webSearch,
        ...(turn.persona ? { persona: turn.persona } : {})
      })
      updateConversationTab(tabId, (current) => ({
        ...current,
        turns: current.turns.map((item) => item.id === turn.id ? { ...item, saved: true } : item)
      }))
      await refreshInsights()
      pushToast(copy('insights.savedToast'), 'success')
    } catch (error) {
      pushToast(readableError(error, copy('insights.saveFailed')), 'error')
    }
  }, [conversationTabsRef, provider.model, pushToast, refreshInsights, updateConversationTab])

  const activeConversationTab = useMemo(() => conversationTabs.find((tab) => tab.id === activeTabId), [conversationTabs, activeTabId])
  const sidebarTab = activeBook
    ? activeConversationTab?.bookId === activeBook.id ? activeConversationTab : conversationTabs.find((tab) => tab.kind === 'live' && tab.bookId === activeBook.id)
    : undefined
  const sidebarTabId = sidebarTab?.id
  const saveSidebarTurn = useCallback((turn: ConversationTurn): void => {
    dismissReadingGuide('answer')
    if (sidebarTabId) void saveTurn(sidebarTabId, turn)
  }, [dismissReadingGuide, saveTurn, sidebarTabId])
  const saveConversationTurn = useCallback((turn: ConversationTurn): void => {
    if (activeTabId) void saveTurn(activeTabId, turn)
  }, [activeTabId, saveTurn])
  const pendingActionVisible = pendingSelectionAction && pendingSelectionAction.source.bookId === activeBook?.id &&
    conversationTabs.some((tab) => tab.id === pendingSelectionAction.tabId && tab.conversationId === pendingSelectionAction.conversationId)
  const pendingActionLabel = pendingSelectionAction ? copy('guide.continue') + ' ' + assistantActionLabel(assistantActions, pendingSelectionAction.action) : ''
  const visibleAnalysisBookId = page === 'conversation' ? activeConversationTab?.bookId ?? activeBook?.id
    : page === 'reading' || page === 'notes' ? activeBook?.id : undefined
  useEffect(() => {
    if (visibleAnalysisBookId) void refreshAnalysis(visibleAnalysisBookId)
    if (preparationBookId && preparationBookId !== visibleAnalysisBookId) void refreshAnalysis(preparationBookId)
  }, [visibleAnalysisBookId, preparationBookId, refreshAnalysis, analysis.settingsVersion])
  const activeDocument = searchAnalysis?.document
  useEffect(() => {
    const adapter = adapterRef.current
    if (bookState === 'ready') {
      adapter?.setPreparedOcrRevision?.(activeDocument?.status === 'ready' ? activeDocument.jobId : null)
    }
  }, [activeBook?.id, activeDocument?.jobId, activeDocument?.status, bookState])

  useLayoutEffect(() => {
    const adapter = adapterRef.current
    if (bookState === 'ready') adapter?.refreshUiLanguage?.()
  }, [activeBook?.id, bookState, uiLanguage])
  const webSearchControl = (tab: ConversationTab): ReactNode => {
    return <WebSearchControl mode={tab.webSearch} enabled={webSearchEnabled} busy={Boolean(streamingRequestId(tab))}
      imageQuestion={isPdfImageRegion(tab.selection)} changing={changingSessions.includes(tab.id)}
      onChange={(webSearch) => {
        updateConversationTab(tab.id, (current) => ({ ...current, webSearch }))
        if (tab.kind === 'archive' && tab.insightId) void persistArchiveHistory(tab.bookId, tab.insightId, tab.turns, tab.persona, webSearch).catch(() => undefined)
      }} />
  }
  const changeConversationScope = async (tab: ConversationTab, scope: 'selection' | 'book'): Promise<void> => {
    if (scope === tab.scope || tabHasActiveRequest(tab.id)) return
    // A new scope from an archived insight starts a live conversation, preserving the archive.
    const book = books.find((item) => item.id === tab.bookId)
    const target = tab.kind === 'archive' && book
      ? conversationTabsRef.current.find((item) => item.id === ensureLiveTab(book))!
      : tab
    const context = scope === 'selection' ? (selection?.bookId === tab.bookId ? selection : tab.selection) : null
    if (await replaceSession(target, async () => ({ conversationId: crypto.randomUUID(), scope, selection: context, turns: [], draft: '', persona: defaultPersona(personaSettings), webSearch: webSearchEnabled ? 'auto' : 'off' }))) focusConversationTab(target.id)
  }
  const askPreparedBook = async (book: BookRecord): Promise<void> => {
    if (activeBookRef.current?.id !== book.id) await openBook(book, 'reading')
    if (activeBookRef.current?.id !== book.id || !adapterRef.current) return
    const tabId = ensureLiveTab(book)
    const tab = conversationTabsRef.current.find((item) => item.id === tabId)
    if (!tab) return
    if (tab.scope !== 'book') await changeConversationScope(tab, 'book')
    if (conversationTabsRef.current.find((item) => item.id === tabId)?.scope !== 'book') return
    setPendingSelectionAction(null)
    readingGuide.dismiss('reading')
    focusConversationTab(tabId)
    closePreparation()
    setPage('reading')
    requestAnimationFrame(() => followupRef.current?.focus())
  }
  const listRecentConversations = async (tab: ConversationTab) => {
    const current = conversationTabsRef.current.find((item) => item.id === tab.id)
    if (current) await persistLiveSession(current)
    return window.readerApi.listRecentBookSessions(tab.bookId)
  }
  const restoreRecentConversation = async (
    bookId: string, conversationId: string, signal: AbortSignal, result?: RecentSelection, keepReading = false
  ): Promise<RecentConversationOutcome> => {
    const book = books.find((item) => item.id === bookId)
    if (!book) return 'missing'
    const isCurrent = () => !signal.aborted && !closingRef.current && !isHighlightEditorOpen() && !deletingBooksRef.current.has(bookId)
    if (!isCurrent()) return 'blocked'
    const current = conversationTabsRef.current.find((tab) => tab.id === activeTabIdRef.current)
    if (current?.kind === 'archive') await persistSessionTabs()
    else if (current && current.bookId !== bookId) await persistLiveSession(current)
    const tabId = await restoreRecentSession(book, conversationId, isCurrent, hasConversationRequest)
    if (tabId === null) return 'missing'
    if (!tabId || !isCurrent()) return 'blocked'
    recentReturn.remember(result?.position ?? null)
    setPendingClearSession(false)
    if (keepReading && activeBookRef.current?.id === bookId) focusConversationTab(tabId)
    else {
      const tab = conversationTabsRef.current.find((item) => item.id === tabId && item.conversationId === conversationId)
      const hit = result?.hit && tab && recentConversationHit(tab.turns, result.hit)
      if (tab && hit) openHit(conversationKey(tab), hit)
      await activateSessionTab(tabId)
      if (hit) return 'restored'
    }
    requestAnimationFrame(() => { if (activeTabIdRef.current === tabId) focusAssistantComposer() })
    return 'restored'
  }
  const activeConversationBook = books.find((book) => book.id === activeConversationTab?.bookId)
  const canAskTab = (tab: ConversationTab | undefined): boolean => Boolean(tab && (tab.kind !== 'live' || loadedSessions.has(tab.bookId)) &&
    providerIsConfigured(provider) && !streamingRequestId(tab) && (tab.scope === 'book' ? analysis.states[tab.bookId]?.document?.status === 'ready' : tab.selection))
  const createBranch = async (tab: ConversationTab, turnId: string, evictId: string | null) => {
    if (tabHasActiveRequest(tab.id)) throw new Error(copy('branch.failed'))
    await createTabBranch(tab, turnId, evictId)
    if (tab.kind === 'archive') await refreshInsights()
  }
  const canAskSidebar = canAskTab(sidebarTab) && !(sidebarTab && archiveAtLimit(sidebarTab))
  const canAskWorkbench = canAskTab(activeConversationTab) && !(activeConversationTab && archiveAtLimit(activeConversationTab))
  const blockedReason = (tab: ConversationTab | undefined): string => {
    if (tab?.kind === 'live' && !loadedSessions.has(tab.bookId)) return copy(failedSessionLoads.includes(tab.bookId) ? 'assistant.sessionRestoreFailed' : 'assistant.sessionLoading')
    if (streamingRequestId(tab)) return copy('assistant.busyHint')
    if (tab && archiveAtLimit(tab)) return copy('branch.limit')
    if (!providerIsConfigured(provider)) return copy('assistant.needModel')
    if (tab?.scope === 'book' && analysis.states[tab.bookId]?.document?.status !== 'ready') return copy('assistant.needDocument')
    return ''
  }
  const resolveProps = (tab: ConversationTab | undefined, showSelectionPending = false) => ({
    blockedReason: blockedReason(tab) || (showSelectionPending && tab?.scope === 'selection' && !tab.selection ? copy('assistant.selectionPending') : ''),
    ...(tab?.kind === 'live' && !loadedSessions.has(tab.bookId) ?
      failedSessionLoads.includes(tab.bookId) ? { resolveLabel: copy('common.retry') } : {} :
      !streamingRequestId(tab) && !providerIsConfigured(provider) ? {
      resolveLabel: copy('preparation.configureModel')
    } : !streamingRequestId(tab) && tab?.scope === 'book' && analysis.states[tab.bookId]?.document?.status !== 'ready' ? {
      resolveLabel: copy('workspace.prepare')
    } : {})
  })
  const resolveBlocker = (tab: ConversationTab | undefined, trigger: HTMLButtonElement): void => {
    if (tab?.kind === 'live' && failedSessionLoads.includes(tab.bookId)) {
      retrySessionRestoration(tab.bookId)
      return
    }
    if (streamingRequestId(tab)) return
    if (!providerIsConfigured(provider)) openSettings('model', trigger)
    else if (tab?.scope === 'book') openPreparation(tab.bookId, trigger)
  }
  const preparationBook = books.find((book) => book.id === preparationBookId)
  const { filteredBooks, resumeBook } = useLibraryBooks(books, libraryQuery, page === 'library')
  // 标签需要记住每本书上次停在哪一页，而 page 的变更分散在多个回调里；
  // 按 React 官方推荐的渲染期派生写法同步，避免 effect 里的额外渲染级联。
  const activeTabPage = bookTabPage(page)
  if (activeBook?.id && activeTabPage) {
    const activeIndex = bookTabs.findIndex((tab) => tab.bookId === activeBook.id)
    if (activeIndex >= 0 && bookTabs[activeIndex].page !== activeTabPage) {
      setBookTabs(bookTabs.map((tab, position) => position === activeIndex ? { ...tab, page: activeTabPage } : tab))
    }
  }
  const bookTabStripRef = useRef<HTMLDivElement | null>(null)
  const activeBookTabRef = useRef<HTMLDivElement | null>(null)
  // 标签条宽度不足时会横向滚动，切换书籍后需要把活动标签带回可见范围。
  // 只调整标签条自身的滚动位置：scrollIntoView 会连带滚动上层容器，影响阅读区布局。
  useEffect(() => {
    const strip = bookTabStripRef.current
    const tab = activeBookTabRef.current
    if (!strip || !tab) return
    const stripRect = strip.getBoundingClientRect()
    const tabRect = tab.getBoundingClientRect()
    if (tabRect.left < stripRect.left) strip.scrollLeft -= stripRect.left - tabRect.left
    else if (tabRect.right > stripRect.right) strip.scrollLeft += tabRect.right - stripRect.right
  }, [activeBook?.id, bookTabs.length])

  const sessionTabStripRef = useRef<HTMLDivElement | null>(null)
  const activeSessionTabRef = useRef<HTMLDivElement | null>(null)
  // 会话标签不再把当前 live 置顶，活动标签可能滚出可视区，需要带回视野。
  useEffect(() => {
    const strip = sessionTabStripRef.current
    const tab = activeSessionTabRef.current
    if (!strip || !tab) return
    const stripRect = strip.getBoundingClientRect()
    const tabRect = tab.getBoundingClientRect()
    if (tabRect.left < stripRect.left) strip.scrollLeft -= stripRect.left - tabRect.left
    else if (tabRect.right > stripRect.right) strip.scrollLeft += tabRect.right - stripRect.right
  }, [activeTabId, assistantDialogOpen])

  const sessionSaveFailure = sessionSaves.failed || tabSaves.failed || archiveSaves.failed ||
    Object.values(workbenches.errors).some(Boolean) || closeSaveFailed
  const sessionRecoveryVisible = sessionSaveFailure || Boolean(sessionTabsRestoreError)

  return (
    <>
      {closing && <div className="session-close-saving" data-interface-scale={interfaceScale} role="status" data-testid="session-close-saving"><LoaderCircle className="spin" size="1.25em" />{copy(storageWorking ? 'backup.working' : 'assistant.savingBeforeClose')}</div>}
    <div
      className="app-shell workspace-shell"
      data-page={page}
      data-reading-fullscreen={fullscreenReading}
      data-left-open={leftPanelOpen}
      data-pdf-display={pdfDisplayOpen}
      data-workspace-ready={workspaceReady}
      data-session-tabs-state={sessionTabsRestoreState}
      data-session-recovery={sessionRecoveryVisible ? 'visible' : undefined}
      inert={closing || Boolean(highlightEditor.draft)}
      data-testid="app-shell"
      data-theme={resolvedTheme}
      data-theme-preference={themePreference}
      data-interface-scale={interfaceScale}
    >
      <header className="workspace-topbar">
        <strong className="workspace-brand">{copy('app.name')}</strong>
        <nav aria-label={copy('workspace.navigation')}>
          <button type="button" data-testid="nav-library" aria-current={page === 'library' ? 'page' : undefined} onClick={() => setPage('library')}><Library size={17} />{copy('workspace.library')}</button>
          <button type="button" data-testid="nav-archives" aria-current={page === 'archives' ? 'page' : undefined} onClick={() => setPage('archives')}><Bookmark size={17} />{copy('workspace.archives')}</button>
        </nav>
        <div className="workspace-book-tabs" role="tablist" aria-label={copy('workspace.bookTabs')} data-testid="book-tabs" ref={bookTabStripRef}>
          {bookTabs.map((tab) => {
            const book = books.find((candidate) => candidate.id === tab.bookId)
            if (!book) return null
            const isActive = activeBook?.id === tab.bookId && !['library', 'archives'].includes(page)
            return (
              <div
                className={'workspace-book-tab ' + (isActive ? 'is-active ' : '') + (draggingTabId === tab.bookId ? 'is-dragging' : '')}
                data-book-id={tab.bookId}
                key={tab.bookId}
                ref={isActive ? activeBookTabRef : undefined}
                draggable
                onDragStart={(event) => {
                  setDraggingTabId(tab.bookId)
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', tab.bookId)
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  const sourceId = event.dataTransfer.getData('text/plain') || draggingTabId
                  setDraggingTabId(null)
                  if (sourceId) moveBookTab(sourceId, tab.bookId)
                }}
                onDragEnd={() => setDraggingTabId(null)}
              >
                <button
                  className="workspace-book-tab-select"
                  data-testid="book-tab"
                  data-book-id={tab.bookId}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={book.title}
                  onClick={() => activateBookTab(tab)}
                ><span>{book.title}</span></button>
                <button
                  className="workspace-book-tab-close"
                  data-testid="book-tab-close"
                  data-book-id={tab.bookId}
                  type="button"
                  aria-label={copy('workspace.closeBookTab', { title: book.title })}
                  title={copy('workspace.closeBookTab', { title: book.title })}
                  onClick={() => closeBookTab(tab.bookId)}
                ><X size={12} /></button>
              </div>
            )
          })}
        </div>
        <button ref={settingsButtonRef} className="workspace-settings" data-testid="settings-button" type="button" onClick={(event) => openSettings('appearance', event.currentTarget)}><Settings size={17} />{copy('settings.title')}
          <i className={'connection-status-dot is-' + providerConnection.status} data-testid="provider-connection-status" role="status" aria-label={providerLabel}
            title={providerDetail?.language === uiLanguage && providerDetail.message ? providerDetail.message : providerLabel} />
        </button><WindowControls />
      </header>
      <div className="session-recovery-stack">
      {sessionSaveFailure && <div className="session-tabs-recovery session-save-recovery" data-testid="session-save-recovery" role="alert">
        <AlertCircle size={18} />
        <span>{copy(closeSaveFailed ? 'assistant.closeSaveFailed' : 'assistant.unsavedSessions')}</span>
        <button className="secondary-button" data-testid="session-save-retry" type="button" disabled={retryingSaves || closing || changingSessions.length > 0 || Boolean(deletingBookId)} onClick={() => void retrySessionSaves()}>
          {retryingSaves ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}{copy('common.retry')}
        </button>
      </div>}
      {sessionTabsRestoreError && <div className="session-tabs-recovery" data-testid="session-tabs-recovery" role="alert">
        <AlertCircle size={18} />
        <span>{copy('assistant.tabsRestoreFailed')}</span>
        <button className="secondary-button" data-testid="session-tabs-retry" type="button" disabled={sessionTabsRestoreState === 'loading'} onClick={() => retryTabRestoration()}>
          {sessionTabsRestoreState === 'loading' ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}{copy('common.retry')}
        </button>
      </div>}
      </div>
      {activeBook && !['library', 'archives'].includes(page) && <header className="workspace-bookbar">
        <div className="workspace-book-title">
          <span className="format-chip">{activeBook.sourceFormat.toUpperCase()}</span>
          <div className="workspace-book-identity">
            <h1 title={activeBook.title}>{activeBook.title}</h1>
            {page === 'reading' && (
              <div className="workspace-reading-position reader-heading" data-testid="workspace-reading-position"
                aria-label={copy('reader.progressAria', { percent: Math.round(currentChapterProgress * 100) })}>
                <span title={currentChapterTitle}>{currentChapterTitle || copy('common.currentChapter')}</span>
                <strong>{Math.round(currentChapterProgress * 100)}%</strong>
                <div className="workspace-reading-progress" data-testid="workspace-reading-progress" aria-hidden="true">
                  <i style={{ transform: 'scaleX(' + Math.max(0, Math.min(1, currentChapterProgress)) + ')' }} />
                </div>
              </div>
            )}
          </div>
        </div>
        <nav aria-label={copy('workspace.tabs')}>{(['reading', 'notes', 'conversation'] as const).map((item) => <button type="button" key={item} data-testid={'workspace-tab-' + item} aria-current={page === item ? 'page' : undefined} onClick={() => setPage(item)}>{copy(('workspace.' + item) as 'workspace.reading' | 'workspace.notes' | 'workspace.conversation')}</button>)}</nav>
        <div className="workspace-book-actions">
          <button className="secondary-button" type="button" data-testid="workspace-prepare" onClick={(event) => openPreparation(activeBook.id, event.currentTarget)}>{copy('workspace.prepare')}</button>
          {page === 'reading' && <button ref={fullscreenButtonRef} className="icon-button reader-fullscreen-button" data-testid="reader-fullscreen" type="button"
            aria-label={copy(fullscreenReading ? 'reader.fullscreenExit' : 'reader.fullscreenEnter')}
            title={copy(fullscreenReading ? 'reader.fullscreenExit' : 'reader.fullscreenEnter')}
            aria-pressed={fullscreenReading} aria-keyshortcuts="F11" onClick={toggleFullscreen}>
            {fullscreenReading ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>}
        </div>
      </header>}
      <aside className="left-sidebar" inert={page !== 'library' && (page !== 'reading' || !leftPanelOpen)}>
        <header className="brand-row">
          <div className="brand-copy">
            <strong>{copy('app.name')}</strong>
          </div>
        </header>

        {page === 'library' && <header className="library-page-toolbar"><div><h1>{copy('workspace.library')}</h1><p>{copy('workspace.libraryCount', { count: books.length })}</p></div><label className="library-page-search"><Search size={17} /><input
          ref={librarySearchRef} data-testid="library-search"
          type="search"
          aria-label={copy('workspace.librarySearch')}
          placeholder={copy('workspace.librarySearch')}
          value={libraryQuery}
          onChange={(event) => {
            if (libraryListRef.current) libraryListRef.current.scrollTop = 0
            setLibraryQuery(event.target.value)
          }}
        /></label>
          <RecentConversations resultReturn={recentReturn} disabled={libraryState !== 'ready' || closing} onRestore={restoreRecentConversation} />
          <button className="primary-button" data-testid="import-book" type="button" disabled={importing} onClick={(event) => void importBooks(event.currentTarget)}><Import size={17} />{copy(importing ? 'library.importing' : 'library.import')}</button></header>}
        {page === 'library' && resumeBook && (
          <div className="library-resume" data-testid="library-resume">
            <span className="library-resume-icon" aria-hidden="true"><BookOpen size={16} /></span>
            <span className="library-resume-title" title={resumeBook.title}>{copy('library.resumeTitle', { title: resumeBook.title })}</span>
            <small>{copy('workspace.readingProgress', { percent: Math.round(resumeBook.progress * 100) })}</small>
            <button className="secondary-button" data-testid="library-resume-open" type="button" onClick={() => void openBook(resumeBook, 'reading')}>{copy('workspace.continue')}</button>
          </div>
        )}
        {page === 'reading' && leftView !== 'library' && (
          <div className="reader-drawer-heading">
            <h2>{leftView === 'toc' ? copy('library.tocAria') : leftView === 'search' ? copy('reader.searchTitle')
              : copy('highlights.count', { count: highlights.length })}</h2>
            <button type="button" className="icon-button" data-testid="reader-drawer-close"
              aria-label={copy('reader.drawerClose')} title={copy('reader.drawerClose')} onClick={closeReaderDrawer}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="sidebar-content" ref={drawerRef}>
          {page === 'library' && (
            <div className="library-list" data-testid="library-list" ref={libraryListRef}>
              {libraryState === 'loading' && (
                <div className="sidebar-loading"><LoaderCircle className="spin" size={17} /> {copy('library.loading')}</div>
              )}
              {libraryState === 'error' && (
                <EmptyState
                  icon={<AlertCircle size={20} />}
                  title={copy('library.unavailableTitle')}
                  detail={libraryError}
                  action={<button className="text-button" type="button" onClick={() => void refreshBooks()}><RefreshCw size={14} />{copy('common.retry')}</button>}
                />
              )}
              {libraryState === 'ready' && books.length === 0 && (
                <EmptyState icon={<BookOpen size={24} />} title={copy('reader.welcomeTitle')} detail={copy('guide.importDetail')}
                  action={<div className="library-getting-started">
                    <button className="primary-button" data-testid="library-first-import" type="button" disabled={importing} onClick={(event) => void importBooks(event.currentTarget)}><Import size={16} />{copy('guide.importButton')}</button>
                    <p>{copy('guide.formatsHint')}</p>
                    <button className="text-button" type="button" data-testid="library-quick-start" onClick={(event) => openSettings('about', event.currentTarget)}>{copy('guide.quickStart')}</button>
                  </div>} />
              )}
              {books.length > 0 && !filteredBooks.length && <EmptyState icon={<SearchX size={20} />} title={copy('workspace.libraryNoResults')} detail={copy('workspace.libraryNoResultsHint')} />}
              <LibraryBookGrid
                books={filteredBooks}
                columns={compactWindow ? 2 : 3}
                activeBookId={activeBook?.id}
                coverCache={coverCache}
                onOpen={openBook}
                onDetails={openBookDetails}
              />
            </div>
          )}

          {page === 'reading' && leftView === 'toc' && (
            <div className="toc-list" aria-label={copy('library.tocAria')}>
              {bookState === 'loading' && <div className="sidebar-loading"><LoaderCircle className="spin" size={17} /> {copy('library.tocLoading')}</div>}
              {bookState === 'ready' && toc.length === 0 && (
                <EmptyState icon={<SearchX size={20} />} title={copy('library.tocEmptyTitle')} detail={copy('library.tocEmptyDetail')} />
              )}
              <ReaderContents items={toc} collapsed={collapsedTocItems} currentHref={currentChapterHref}
                currentTitle={currentChapterTitle} language={uiLanguage} onNavigate={navigateToToc} onToggle={toggleTocItem} />
            </div>
          )}

          {page === 'reading' && leftView === 'highlights' && (
            <HighlightsPanel key={activeBook?.id} bookId={activeBook?.id} records={highlights}
              filter={highlightFilter} onFilterChange={setHighlightFilter}
              loading={highlightsLoading} error={highlightsError} pendingDeleteId={pendingDeleteHighlightId}
              onRetry={() => { if (activeBook) void refreshHighlights(activeBook.id) }}
              onNavigate={async (anchor) => { if (await navigateToAnchor(anchor, true) && compactWindow) setLeftPanelOpen(false) }}
              onEdit={highlightEditor.open} onDelete={(id) => void deleteHighlight(id)}
              onConfirmDelete={setPendingDeleteHighlightId} />
          )}

          {page === 'reading' && leftView === 'search' && <ReaderSearchPanel search={readerSearch} uiLanguage={uiLanguage}
            onNavigate={navigateToSearchResult} />}
        </div>


      </aside>

      {activeBook && page === 'reading' && <nav ref={drawerRailRef} className="reader-rail" aria-label={copy('reader.toolsAria')}>
        <div className="reader-rail-tools">
          <button className="reader-rail-button" type="button" data-testid="reader-contents-button" aria-label={copy('reader.contentsButton')} title={copy('reader.contentsButton')} aria-pressed={leftPanelOpen && leftView === 'toc'} onClick={() => toggleLeftPanelView('toc')}><List size={19} /></button>
          <button ref={highlightsButtonRef} className="reader-rail-button" data-testid="highlights-tab" type="button" aria-label={copy('library.tabHighlights')} title={copy('library.tabHighlights')} aria-pressed={leftPanelOpen && leftView === 'highlights'} onClick={() => toggleLeftPanelView('highlights')}><Bookmark size={19} /></button>
          <button className="reader-rail-button" data-testid="reader-search-button" type="button" aria-label={copy('reader.searchOpen')} title={copy('reader.searchOpen')} aria-pressed={leftPanelOpen && leftView === 'search'} onClick={() => toggleLeftPanelView('search')}><Search size={19} /></button>
          <button ref={translationToggleRef} className="reader-rail-button" type="button" data-testid="translation-toggle"
            aria-label={copy('translation.title')} title={copy('translation.title')} disabled={bookState !== 'ready'}
            aria-pressed={translationPane === 'open'} onClick={() => {
              adapterRef.current?.clearSelection(); setSelection(null); setOcrReadingOpen(false)
              if (compactWindow) setLeftPanelOpen(false)
              setTranslationPane(translationPane === 'open' ? null : 'open')
            }}><Languages size={19} /></button>
          {activeBook.format === 'pdf' && <button ref={ocrReadingToggleRef} className="reader-rail-button" data-testid="ocr-reading-toggle" type="button" aria-label={copy('ocrReading.title')} title={copy('ocrReading.title')} aria-pressed={ocrReadingOpen} disabled={bookState !== 'ready'}
            onClick={() => { if (ocrReadingOpen) closeOcrReader(); else { adapterRef.current?.clearSelection(); setSelection(null); setTranslationPane(null); setOcrReadingOpen(true) } }}><FileText size={19} /></button>}
          <button className="reader-rail-button" data-testid="reader-settings-button" type="button" aria-label={copy(activeBook.format === 'pdf' ? 'reader.displayButton' : 'reader.layoutButton')} title={copy(activeBook.format === 'pdf' ? 'reader.displayButton' : 'reader.layoutButton')} aria-expanded={activeBook.format === 'pdf' ? pdfDisplayOpen : undefined} onClick={(event) => { if (activeBook.format === 'pdf') setPdfDisplayOpen((open) => !open); else openSettings('reading', event.currentTarget) }}>{activeBook.format === 'pdf' ? <PanelTop size={19} /> : <SlidersHorizontal size={19} />}</button>
          <button className="reader-rail-button" data-testid="book-details-button" type="button" aria-label={copy('bookDetails.openAria', { title: activeBook.title })} title={copy('bookDetails.openAria', { title: activeBook.title })} onClick={(event) => openBookDetails(activeBook, event.currentTarget)}><Info size={19} /></button>
          {fullscreenReading && <button className="reader-rail-button" data-testid="reader-assistant-window" type="button"
            aria-label={copy('assistant.windowOpen')} title={copy('assistant.windowOpen')} onClick={() => void openAssistant('window')}><MessageSquareText size={19} /></button>}
        </div>
        <button className="reader-rail-button reader-return" data-testid="reader-return-button" type="button" aria-label={copy('reader.returnToReading')} title={copy('reader.returnToReading')} hidden={bookState !== 'ready' || !naturalLocator || currentLocator === naturalLocator} onClick={(event) => void returnToReading(event.currentTarget)}><Undo2 size={19} /></button>
      </nav>}

      <main className="reader-column" inert={page !== 'reading'} data-current-chapter-title={currentChapterTitle}>
        <section ref={readerSurfaceRef} className={`reader-surface is-${bookState}`} data-paper-theme={effectivePaperTheme}>
          <div className="reader-host" data-testid="reader-host" ref={hostRef} tabIndex={-1} inert={readingOverlay} aria-hidden={readingOverlay} aria-label={copy('reader.areaAria')} />
          {translationPane && page === 'reading' && activeBook && bookState === 'ready' && <TranslationPanel
            key={activeBook.id + ':' + activeDocument?.jobId + ':' + activeDocument?.status}
            book={activeBook} profiles={providerOverview} viewingPage={translationPane === 'page'}
            onPrepare={(trigger) => openPreparation(activeBook.id, trigger)} onConfigure={(trigger) => openSettings('model', trigger)}
            onPage={navigateTranslationPage}
            onReturn={() => { adapterRef.current?.clearSelection(); setSelection(null); setTranslationPane('open') }}
            onClose={() => { setTranslationPane(null); translationToggleRef.current?.focus({ preventScroll: true }) }} />}
          {ocrReadingOpen && page === 'reading' && activeBook?.format === 'pdf' && bookState === 'ready' && <OcrPageReader
            key={`${activeBook.id}:${pdfPageFromLocator(currentLocator)}:${activeDocument?.jobId}:${activeDocument?.status}`}
            bookId={activeBook.id} pageNumber={pdfPageFromLocator(currentLocator)} onSelection={setSelection} onNavigate={navigateOcrPage} onClose={() => closeOcrReader()}
            onPrepare={() => { closeOcrReader(false); openPreparation(activeBook.id, ocrReadingToggleRef.current ?? undefined) }} />}

          {!activeBook && libraryState !== 'loading' && (
            libraryState === 'ready' && books.length === 0 ? (
              <div className="reader-overlay welcome-state is-empty" aria-label={copy('reader.emptyAria')} data-testid="welcome-state">
                <div className="welcome-symbol" aria-hidden="true"><BookOpen size={28} /></div>
                <h2>{copy('reader.welcomeTitle')}</h2>
                <p>{copy('reader.welcomeDetail')}</p>
                <button
                  className="primary-button welcome-import"
                  data-testid="welcome-import"
                  type="button"
                  onClick={(event) => void importBooks(event.currentTarget)}
                  disabled={importing}
                >
                  {importing ? <LoaderCircle className="spin" size={15} /> : <Import size={15} />}
                  {importing ? copy('library.importing') : copy('library.import')}
                </button>
              </div>
            ) : (
              <div className="reader-overlay welcome-state" aria-label={copy('reader.emptyAria')}><span className="visually-hidden">{copy('reader.emptyText')}</span></div>
            )
          )}

          {bookState === 'loading' && (
            <div className="reader-overlay loading-state">
              <LoaderCircle className="spin" size={25} />
              <strong>{copy('reader.opening', { title: activeBook?.title ?? '' })}</strong>
              <span>{copy('reader.openingDetail')}</span>
            </div>
          )}

          {bookState === 'error' && (
            <div className="reader-overlay error-state">
              <div className="empty-icon is-error"><AlertCircle size={22} /></div>
              <strong>{copy('reader.openFailedTitle')}</strong>
              <p>{bookError}</p>
              {activeBook && <button className="secondary-button" type="button" onClick={() => void openBook(activeBook)}><RefreshCw size={15} />{copy('reader.openAgain')}</button>}
            </div>
          )}

          {page === 'reading' && bookState === 'ready' && !selection && !selectionDraft && !imageRegionDraft &&
            !readingOverlay && !(compactWindow && leftPanelOpen) &&
            <ReaderSearchNavigation search={readerSearch} onNavigate={navigateToSearchResult} />}

          {selection && bookState === 'ready' && (
            <div
              className="selection-toolbar"
              ref={selectionToolbarRef}
              data-testid="selection-toolbar"
              role="toolbar"
              aria-label={copy('assistant.selectionToolbarAria')}
              onMouseDown={(event) => event.preventDefault()}
            >
              <span className="selection-spark"><Sparkles size={15} /></span>
              {isPdfImageRegion(selection) ? <>
                <button data-testid="action-visual-explain" type="button" onClick={(event) => void handleSelectionAction('explain', event.currentTarget)}><Sparkles size={15} />{copy('visual.explain')}</button>
                <button data-testid="action-visual-ask" type="button" onClick={(event) => void handleSelectionAction('ask', event.currentTarget)}><MessageSquareText size={15} />{copy('visual.ask')}</button>
              </> : <>
                <button data-testid="action-explain" data-icon={assistantActions.explain.icon} type="button" title={assistantActions.explain.label} onClick={(event) => void handleSelectionAction('explain', event.currentTarget)}><AssistantActionIconView icon={assistantActions.explain.icon} size={15} />{assistantActions.explain.label}</button>
                <button data-testid="action-context" data-icon={assistantActions.context.icon} type="button" title={assistantActions.context.label} onClick={(event) => void handleSelectionAction('context', event.currentTarget)}><AssistantActionIconView icon={assistantActions.context.icon} size={15} />{assistantActions.context.label}</button>
                <button data-testid="action-ask" data-icon={assistantActions.ask.icon} type="button" title={assistantActions.ask.label} onClick={(event) => void handleSelectionAction('ask', event.currentTarget)}><AssistantActionIconView icon={assistantActions.ask.icon} size={15} />{assistantActions.ask.label}</button>
                <button data-testid="action-save-highlight" type="button" onClick={() => void saveSelectionHighlight()}><Bookmark size={15} />{copy('assistant.actionSaveHighlight')}</button>
              </>}
              <button className="toolbar-close" type="button" onClick={() => { adapterRef.current?.clearSelection(); setSelection(null) }} aria-label={copy('assistant.selectionCloseAria')}><X size={14} /></button>
            </div>
          )}
        </section>
      </main>

      <ReadingAssistant
        fullscreen={fullscreenReading}
        container={assistantContainer}
        inactive={page !== 'reading' || Boolean(sidebarTab && changingSessions.includes(sidebarTab.id))}
        actions={page === 'reading' && sidebarTab?.kind === 'live' && <RecentConversations
          resultReturn={recentReturn}
          key={`${sidebarTab.id}:${sidebarTab.conversationId}`}
          current={{ bookId: sidebarTab.bookId, conversationId: sidebarTab.conversationId, onList: () => listRecentConversations(sidebarTab) }}
          disabled={!loadedSessions.has(sidebarTab.bookId) || Boolean(streamingRequestId(sidebarTab)) || changingSessions.includes(sidebarTab.id)}
          onRestore={(bookId, conversationId, signal, result) => restoreRecentConversation(bookId, conversationId, signal, result, true)} />}
        notice={!assistantDialogOpen && pendingActionVisible && pendingSelectionAction && <section className="pending-selection-action" data-testid="pending-selection-action" role="status">
          <button className="icon-button guide-dismiss" type="button" data-testid="pending-action-dismiss" aria-label={copy('guide.cancelAction')} onClick={() => setPendingSelectionAction(null)}><X size={14} /></button>
          <p>{copy(providerIsConfigured(provider) ? 'guide.pendingReady' : 'guide.pendingModel')}</p>
          <button className="secondary-button" type="button" data-testid="pending-action-continue" disabled={Boolean(streamingRequestId(sidebarTab))}
            onClick={(event) => { if (providerIsConfigured(provider)) void continueSelectionAction(); else openSettings('model', event.currentTarget) }}>
            {providerIsConfigured(provider) ? pendingActionLabel : copy('preparation.configureModel')}
          </button>
        </section>}
        conversationKey={sidebarTab ? conversationKey(sidebarTab) : 'empty-sidebar'}
        conversation={assistantDialogOpen ? undefined : {
          emptyState: !pendingActionVisible && readingGuide.showReading && bookState === 'ready' ? <ReadingGuide
            onDismiss={() => readingGuide.dismiss('reading')}
            onSelection={() => { readingGuide.dismiss('reading'); if (sidebarTab) void changeConversationScope(sidebarTab, 'selection'); pushToast(copy('guide.selectHint')) }}
            onPrepare={(trigger) => { readingGuide.dismiss('reading'); if (activeBook) openPreparation(activeBook.id, trigger, true) }} /> : undefined,
          completionHint: readingGuide.showAnswer ? <AnswerGuide onDismiss={() => readingGuide.dismiss('answer')} /> : undefined,
          markdownBook: sidebarTab?.kind === 'live' ? books.find((book) => book.id === sidebarTab.bookId) : undefined,
          noteTab: sidebarTab,
          onBranch: createBranch,
          onNotesChange: (draftNotes) => { if (sidebarTab) updateConversationTab(sidebarTab.id, (tab) => ({ ...tab, draftNotes })) },
          bookTitle: activeBook?.title,
          scope: sidebarTab?.scope,
          controls: <AssistantContextControls tab={sidebarTab} state={sidebarTab ? analysis.states[sidebarTab.bookId] : undefined} busy={Boolean(streamingRequestId(sidebarTab)) || Boolean(sidebarTab && changingSessions.includes(sidebarTab.id))} onScope={(scope) => { if (sidebarTab) void changeConversationScope(sidebarTab, scope) }} />,
          composerControls: sidebarTab && (sidebarTab.kind !== 'live' || loadedSessions.has(sidebarTab.bookId)) && <>{webSearchControl(sidebarTab)}<PersonaSessionControl key={`${sidebarTab.id}:${sidebarTab.conversationId}`} persona={sidebarTab.persona} settings={personaSettings}
            onChange={(persona) => changeSessionPersona(sidebarTab, persona)} onSaveAs={(persona) => saveSessionPersonaAs(sidebarTab, persona)} /></>,
          conversationSelection: sidebarTab?.selection ?? null,
          turns: sidebarTab?.turns ?? [],
          provider,
          activeRequestId: streamingRequestId(sidebarTab),
          draft: sidebarTab?.draft ?? '',
          canAsk: canAskSidebar,
          ...resolveProps(sidebarTab),
          onResolve: (trigger) => resolveBlocker(sidebarTab, trigger),
          followupRef,
          onDraftChange: (value) => {
            if (sidebarTab) updateConversationTab(sidebarTab.id, (tab) => ({ ...tab, draft: value }))
          },
          onNavigate: navigateToSidebarAnswerSource,
          onSave: saveSidebarTurn,
          showSave: sidebarTab?.kind === 'live',
          onCancel: () => void cancelRequest(streamingRequestId(sidebarTab)),
          onRegenerate: (turnId, notes, replay) => { if (sidebarTab) regenerateTurn(sidebarTab, turnId, notes, replay) },
          onEditQuestion: (turnId) => { if (sidebarTab) editTurnQuestion(sidebarTab, turnId) },
          canRegenerate: canAskTab(sidebarTab),
          onSubmit: submitSidebarQuestion
        }}
      />

      {activeBook && page === 'notes' && <BookNotesView key={activeBook.id} book={activeBook} state={analysis.states[activeBook.id]} onNavigate={(anchor, title) => void navigateToAnchor(anchor, false, title)} />}
      {preparationBook && <div className="modal-backdrop preparation-backdrop" hidden={settingsOpen} onMouseDown={(event) => { if (event.target === event.currentTarget) closePreparation() }}>
        <section ref={preparationDialogRef} className="preparation-dialog" data-testid="book-preparation-dialog" role="dialog" aria-modal="true" aria-labelledby="preparation-title">
          <header className="modal-header"><div><h2 id="preparation-title">{copy('preparation.title')}</h2><p title={preparationBook.title}>{preparationBook.title}</p></div><button className="icon-button" type="button" data-testid="preparation-close" aria-label={copy('preparation.close')} onClick={closePreparation}><X size={18} /></button></header>
          <BookAnalysisControls key={preparationBook.id} book={preparationBook} state={analysis.states[preparationBook.id]} error={analysis.errors[preparationBook.id]} profiles={providerOverview} suspended={settingsOpen}
            onStart={(profileId, rebuild) => analysis.start(preparationBook.id, profileId, rebuild)} onCancel={() => void analysis.cancel(preparationBook.id)}
            onPrepare={(rebuild) => analysis.prepare(preparationBook.id, rebuild)} onCancelPreparation={() => void analysis.cancelPreparation(preparationBook.id)} onConfigure={openSettings}
            onAsk={() => void askPreparedBook(preparationBook)} collapseOptionalAfterReady={guidedPreparation} />
        </section>
      </div>}
      {selectionDraft && <PdfSelectionReviewDialog draft={selectionDraft} />}
      {imageRegionDraft && <PdfImageRegionReviewDialog draft={imageRegionDraft} />}

      {assistantDialogOpen && (
        <div className="modal-backdrop assistant-dialog-backdrop" role="presentation">
          <section ref={assistantDialogRef} className="assistant-dialog" data-testid="assistant-dialog" role="region" aria-labelledby="assistant-dialog-title">
            {assistantDialogView === 'conversation' && <header className="modal-header">
              <div><h2 id="assistant-dialog-title">{copy('workspace.conversation')}</h2></div>
            </header>}
            {(assistantDialogView !== 'insights' || archiveView === 'archived') && <nav className="assistant-workspace-nav" aria-label={copy('assistant.viewsAria')}>
              <div className="assistant-session-tabs" role="tablist" aria-label={copy('assistant.viewsAria')} ref={sessionTabStripRef}>
                {visibleSessionTabs.map((tab) => {
                  const isActive = assistantDialogView === 'conversation' && activeTabId === tab.id
                  const isCurrentLive = tab.kind === 'live' && tab.bookId === activeBook?.id
                  const closable = !isCurrentLive
                  const answering = Boolean(streamingRequestId(tab))
                  return (
                    <div
                      className={`assistant-session-tab ${isActive ? 'is-active' : ''}${draggingSessionTabId === tab.id ? ' is-dragging' : ''}`}
                      key={tab.id}
                      ref={isActive ? activeSessionTabRef : undefined}
                      draggable
                      onDragStart={(event) => {
                        setDraggingSessionTabId(tab.id)
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', tab.id)
                      }}
                      onDragOver={(event) => {
                        event.preventDefault()
                        event.dataTransfer.dropEffect = 'move'
                      }}
                      onDrop={(event) => {
                        event.preventDefault()
                        const sourceId = event.dataTransfer.getData('text/plain') || draggingSessionTabId
                        setDraggingSessionTabId(null)
                        if (sourceId) moveConversationTab(sourceId, tab.id)
                      }}
                      onDragEnd={() => setDraggingSessionTabId(null)}
                    >
                      <button
                        className="assistant-session-tab-select"
                        data-testid="assistant-session-tab"
                        data-tab-id={tab.id}
                        data-tab-kind={tab.kind}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        title={isCurrentLive ? copy('assistant.tabCurrent') : tab.title}
                        onClick={() => void activateSessionTab(tab.id)}
                      >
                        <span>{isCurrentLive ? copy('assistant.tabCurrent') : tab.title}</span>
                      </button>
                      {closable && (
                        <button
                          className="assistant-session-tab-close"
                          data-testid="assistant-session-tab-close"
                          type="button"
                          disabled={answering || changingSessions.includes(tab.id)}
                          title={answering ? copy('assistant.closeTabBusy') : undefined}
                          aria-label={copy(answering ? 'assistant.closeTabBusy' : 'assistant.closeTab')}
                          onClick={() => closeConversationTab(tab.id)}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
              {assistantDialogView === 'conversation' && <div className="conversation-search-slot" ref={setConversationSearchTarget} />}
              {assistantDialogView === 'conversation' && activeConversationTab?.kind === 'live' && <div className="conversation-markdown-slot" ref={setConversationMarkdownTarget} inert={changingSessions.includes(activeConversationTab.id)} />}
              {assistantDialogView === 'conversation' && activeConversationTab?.kind === 'live' && <RecentConversations
                resultReturn={recentReturn}
                key={`${activeConversationTab.id}:${activeConversationTab.conversationId}`}
                current={{ bookId: activeConversationTab.bookId, conversationId: activeConversationTab.conversationId, onList: () => listRecentConversations(activeConversationTab) }}
                disabled={!loadedSessions.has(activeConversationTab.bookId) || Boolean(streamingRequestId(activeConversationTab)) || changingSessions.includes(activeConversationTab.id)}
                onRestore={restoreRecentConversation} />}
              {assistantDialogView === 'conversation' && activeConversationTab?.kind === 'live' && (activeConversationTab.turns.length > 0 || activeConversationTab.draft) && (
                pendingClearSession ? (
                  <span className="assistant-session-clear is-confirming">
                    <span>{copy('assistant.clearSessionQuestion')}</span>
                    <button data-testid="conversation-clear-confirm" type="button" disabled={changingSessions.includes(activeConversationTab.id)} onClick={() => clearLiveSession(activeConversationTab)}>{copy('common.confirm')}</button>
                    <button data-testid="conversation-clear-cancel" type="button" onClick={() => setPendingClearSession(false)}>{copy('common.back')}</button>
                  </span>
                ) : (
                  <button className="assistant-session-clear" data-testid="conversation-clear" type="button" onClick={() => setPendingClearSession(true)}>{copy('assistant.clearSession')}</button>
                )
              )}
            </nav>}
            <div className="assistant-dialog-body" inert={assistantDialogView === 'conversation' && Boolean(activeConversationTab && changingSessions.includes(activeConversationTab.id))}>
              {assistantDialogView === 'insights' ? (archiveView === 'workbenches' ? <WorkbenchesView
                answerReturn={workbenchReturn}
                controller={workbenches} books={books} coverCache={coverCache} states={analysis.states} refresh={analysis.refresh} settingsVersion={analysis.settingsVersion} provider={provider} personas={personaSettings} webSearchEnabled={webSearchEnabled} onSavePersonaAs={savePersonaAs} onArchiveViewChange={setArchiveView}
                onPrepare={(id) => openPreparation(id)} onNavigate={navigateWorkbenchSource} onConfigure={(trigger) => openSettings('model', trigger)} /> :
                <InsightsView
                  resultReturn={archiveReturn}
                  viewSwitch={<ArchiveViewSwitch value={archiveView} onChange={setArchiveView} />}
                  insights={insights}
                  loading={insightsLoading}
                  error={insightsError}
                  onRetry={() => void refreshInsights()}
                  activeBookId={activeBook?.id ?? null}
                  pendingDeleteInsightId={pendingDeleteInsightId}
                  exporting={exportingInsights}
                  onOpenInsight={openInsight}
                  onRequestDeleteInsight={(id) => setPendingDeleteInsightId(id)}
                  onDeleteInsight={(id) => void deleteInsight(id)}
                  onCancelDeleteInsight={() => setPendingDeleteInsightId(null)}
                  onExportInsights={(scope) => void handleExportInsights(scope)}
                />
              ) : activeConversationTab ? (
                <ConversationPane
                  key={conversationKey(activeConversationTab)}
                  noteTab={activeConversationTab}
                  onBranch={createBranch}
                  onNotesChange={(draftNotes) => updateConversationTab(activeConversationTab.id, (tab) => ({ ...tab, draftNotes }))}
                  markdownBook={activeConversationTab.kind === 'live' ? activeConversationBook : undefined}
                  bookTitle={activeConversationBook?.title}
                  markdownToolsTarget={conversationMarkdownTarget}
                  scope={activeConversationTab.scope}
                  scopeControls={<AssistantScopeControls tab={activeConversationTab} busy={Boolean(streamingRequestId(activeConversationTab)) || changingSessions.includes(activeConversationTab.id)} onScope={(scope) => void changeConversationScope(activeConversationTab, scope)} />}
                  composerControls={<>
                    {(activeConversationTab.kind !== 'live' || loadedSessions.has(activeConversationTab.bookId)) && webSearchControl(activeConversationTab)}
                    {(activeConversationTab.kind !== 'live' || loadedSessions.has(activeConversationTab.bookId)) && <PersonaSessionControl key={`${activeConversationTab.id}:${activeConversationTab.conversationId}`} persona={activeConversationTab.persona} settings={personaSettings}
                      onChange={(persona) => changeSessionPersona(activeConversationTab, persona)} onSaveAs={(persona) => saveSessionPersonaAs(activeConversationTab, persona)} />}</>}
                  conversationSelection={activeConversationTab.selection}
                  turns={activeConversationTab.turns}
                  provider={provider}
                  activeRequestId={streamingRequestId(activeConversationTab)}
                  draft={activeConversationTab.draft}
                  canAsk={canAskWorkbench}
                  {...resolveProps(activeConversationTab, true)}
                  onResolve={(trigger) => resolveBlocker(activeConversationTab, trigger)}
                  followupRef={followupRef}
                  onDraftChange={(value) => updateConversationTab(activeConversationTab.id, (tab) => ({ ...tab, draft: value }))}
                  onNavigate={navigateConversationSource}
                  onSave={activeConversationTab.kind === 'live' ? saveConversationTurn : undefined}
                  showSave={activeConversationTab.kind === 'live'}
                  onRegenerate={(turnId, notes, replay) => regenerateTurn(activeConversationTab, turnId, notes, replay)}
                  onEditQuestion={(turnId) => editTurnQuestion(activeConversationTab, turnId)}
                  canRegenerate={canAskTab(activeConversationTab)}
                  search={{ session: conversationKey(activeConversationTab), target: conversationSearchTarget, history: conversationReturn }}
                  onCancel={() => void cancelRequest(streamingRequestId(activeConversationTab))}
                  onSubmit={submitActiveQuestion}
                />
              ) : (
                <div className="assistant-dialog-empty">
                  <EmptyState icon={<Sparkles size={21} />} title={copy('assistant.emptyTitle')} detail={copy('assistant.emptyDetail')} />
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          initialOverview={providerOverview}
          initialSection={settingsInitialSection}
          initialService={settingsInitialService}
          themePreference={themePreference}
          interfaceScale={interfaceScale}
          uiLanguage={uiLanguage}
          readingPreferences={readingPreferences}
          textReading={activeBook?.format === 'txt' && bookState === 'ready' ? { mode: textReadingMode, rendering: textRendering, onChange: (mode) => void changeTextReadingMode(mode) } : undefined}
          paperThemePreference={paperThemePreference}
          assistantActions={assistantActions}
          personaSettings={personaSettings}
          onWebSearchChange={setWebSearchEnabled}
          runStorageOperation={runStorageOperation}
          returnFocusRef={settingsReturnFocusRef}
          onClose={closeSettings}
          continueLabel={pendingActionVisible ? pendingActionLabel : copy('guide.returnReading')}
          onContinue={activeBook ? () => {
            closeSettings()
            closePreparation()
            setPage('reading')
            if (pendingActionVisible) void continueSelectionAction()
            else requestAnimationFrame(() => followupRef.current?.focus())
          } : undefined}
          onReplayGuide={() => { readingGuide.replay(); closeSettings(); setPage(activeBook ? 'reading' : 'library') }}
          onOverviewChange={handleProviderOverviewChange}
          onThemeChange={setThemePreference}
          onInterfaceScaleChange={setInterfaceScale}
          onUiLanguageChange={changeUiLanguage}
          onReadingPreferencesChange={setReadingPreferences}
          onPaperThemePreferenceChange={setPaperThemePreference}
          onAssistantActionsChange={setAssistantActions}
          onPersonaSettingsChange={changePersonaSettings}
          pushToast={pushToast}
        />
      )}

      {detailsBook && (
        <BookDetailsModal
          key={`details:${detailsBook.id}`}
          book={detailsBook}
          returnFocusRef={detailsReturnFocusRef}
          deleting={deletingBookId === detailsBook.id}
          onClose={closeBookDetails}
          onDelete={(book) => void deleteBook(book)}
        />
      )}

      {importDialogState && (
        <BookImportDialog
          state={importDialogState}
          returnFocusRef={importReturnFocusRef}
          onCancel={() => void cancelBookImport()}
          onClose={closeBookImportDialog}
        />
      )}

      {dropOverlay && (
        <div
          className={`book-drop-overlay is-${dropOverlay}`}
          data-testid="book-drop-overlay"
          role="status"
          aria-live="polite"
        >
          <div>
            {dropOverlay === 'busy' ? <LoaderCircle className="spin" size={28} /> : <Import size={28} />}
            <strong>{copy(dropOverlay === 'busy' ? 'library.dropBusyTitle' : 'library.dropTitle')}</strong>
            <p>{copy(dropOverlay === 'busy' ? 'library.dropBusyDetail' : 'library.dropDetail')}</p>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast is-${toast.tone}`} key={toast.id} role="status">
          {toast.tone === 'success' ? <Check size={16} /> : toast.tone === 'error' ? <AlertCircle size={16} /> : <Sparkles size={16} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
    {!closing && <HighlightEditDialog editor={highlightEditor} fallbackFocusRef={highlightsButtonRef} />}
    </>
  )
}
