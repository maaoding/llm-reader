import { contextBridge, ipcRenderer, webUtils } from 'electron'
import {
  IPC_CHANNELS,
  type BookExtractionApi,
  type BookImportEvent,
  type LlmEvent,
  type ReaderApi
} from '@shared/contracts'

export const readerApi: ReaderApi = {
  createLibraryBackup: (preferences) => ipcRenderer.invoke(IPC_CHANNELS.backupCreate, preferences),
  previewLibraryBackup: () => ipcRenderer.invoke(IPC_CHANNELS.backupPreview),
  restoreLibraryBackup: (input) => ipcRenderer.invoke(IPC_CHANNELS.backupRestore, input),
  getRestoredPreferences: () => ipcRenderer.invoke(IPC_CHANNELS.backupPreferences),
  acknowledgeRestoredPreferences: (token) => ipcRenderer.invoke(IPC_CHANNELS.backupPreferencesApplied, token),
  listWorkbenches: () => ipcRenderer.invoke(IPC_CHANNELS.workbenchesList),
  createBranch: (input) => ipcRenderer.invoke(IPC_CHANNELS.branchCreate, input),
  listWorkbenchSummaries: () => ipcRenderer.invoke(IPC_CHANNELS.workbenchesListSummaries),
  getWorkbench: (id) => ipcRenderer.invoke(IPC_CHANNELS.workbenchesGet, id),
  createWorkbench: (input) => ipcRenderer.invoke(IPC_CHANNELS.workbenchesCreate, input),
  saveWorkbench: (input) => ipcRenderer.invoke(IPC_CHANNELS.workbenchesSave, input),
  deleteWorkbench: (id) => ipcRenderer.invoke(IPC_CHANNELS.workbenchesDelete, id),
  exportWorkbench: (id) => ipcRenderer.invoke(IPC_CHANNELS.workbenchesExport, id),
  copyText: (text) => ipcRenderer.invoke(IPC_CHANNELS.clipboardWriteText, text),
  copyConversationMarkdown: (markdown) => ipcRenderer.invoke(IPC_CHANNELS.conversationMarkdownCopy, markdown),
  exportConversationMarkdown: (input) => ipcRenderer.invoke(IPC_CHANNELS.conversationMarkdownExport, input),
  getBookOcrPage: (input) => ipcRenderer.invoke(IPC_CHANNELS.documentOcrPage, input),
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appInfo),
  openAiContentReport: () => ipcRenderer.invoke(IPC_CHANNELS.appReportAiContent),
  setUiLanguage: (language) => ipcRenderer.invoke(IPC_CHANNELS.uiLanguageSet, language),
  listBooks: () => ipcRenderer.invoke(IPC_CHANNELS.booksList),
  importBooks: () => ipcRenderer.invoke(IPC_CHANNELS.booksImport),
  importDroppedBooks: (files) =>
    ipcRenderer.invoke(IPC_CHANNELS.booksImportDropped, files.map((file) => webUtils.getPathForFile(file))),
  cancelBookImport: () => ipcRenderer.invoke(IPC_CHANNELS.booksImportCancel),
  onBookImportEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: unknown): void =>
      listener(value as BookImportEvent)
    ipcRenderer.on(IPC_CHANNELS.booksImportEvent, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.booksImportEvent, handler)
  },
  deleteBook: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.booksDelete, bookId),
  readBook: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.booksRead, bookId),
  getBookCover: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.booksCover, bookId),
  getBookDetails: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.booksDetails, bookId),
  updateBookMetadata: (bookId, title, author) =>
    ipcRenderer.invoke(IPC_CHANNELS.booksUpdateMetadata, bookId, title, author),
  updateBookProgress: (bookId, locator, progress) =>
    ipcRenderer.invoke(IPC_CHANNELS.booksUpdateProgress, bookId, locator, progress),
  listHighlights: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.highlightsList, bookId),
  saveHighlight: (input) => ipcRenderer.invoke(IPC_CHANNELS.highlightsSave, input),
  updateHighlight: (input) => ipcRenderer.invoke(IPC_CHANNELS.highlightsUpdate, input),
  deleteHighlight: (id) => ipcRenderer.invoke(IPC_CHANNELS.highlightsDelete, id),
  exportHighlights: (input) => ipcRenderer.invoke(IPC_CHANNELS.highlightsExport, input),
  listInsights: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.insightsList, bookId),
  listAllInsights: () => ipcRenderer.invoke(IPC_CHANNELS.insightsListAll),
  listInsightPreviews: () => ipcRenderer.invoke(IPC_CHANNELS.insightsListPreviews),
  readInsightArchives: (insightIds) => ipcRenderer.invoke(IPC_CHANNELS.insightsReadArchives, insightIds),
  exportInsights: (scope) => ipcRenderer.invoke(IPC_CHANNELS.insightsExport, scope),
  saveInsight: (input) => ipcRenderer.invoke(IPC_CHANNELS.insightsSave, input),
  deleteInsight: (id) => ipcRenderer.invoke(IPC_CHANNELS.insightsDelete, id),
  updateInsightHistory: (input) => ipcRenderer.invoke(IPC_CHANNELS.insightsUpdateHistory, input),
  getBookSession: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.sessionsGet, bookId),
  listRecentBookSessions: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.sessionsRecent, bookId),
  searchRecentBookSessions: (query, requestId) => ipcRenderer.invoke(IPC_CHANNELS.sessionsSearchRecent, query, requestId),
  getRecentBookSession: (input) => ipcRenderer.invoke(IPC_CHANNELS.sessionsReadRecent, input),
  saveBookSession: (input) => ipcRenderer.invoke(IPC_CHANNELS.sessionsSave, input),
  deleteBookSession: (bookId, conversationId) => ipcRenderer.invoke(IPC_CHANNELS.sessionsDelete, conversationId ? { bookId, conversationId } : bookId),
  listSessionTabs: () => ipcRenderer.invoke(IPC_CHANNELS.sessionTabsList),
  saveSessionTabs: (input) => ipcRenderer.invoke(IPC_CHANNELS.sessionTabsSave, input),
  getProviderOverview: () => ipcRenderer.invoke(IPC_CHANNELS.providerOverview),
  createProviderProfile: (input) => ipcRenderer.invoke(IPC_CHANNELS.providerCreate, input),
  updateProviderProfile: (input) => ipcRenderer.invoke(IPC_CHANNELS.providerUpdate, input),
  activateProviderProfile: (id) => ipcRenderer.invoke(IPC_CHANNELS.providerActivate, id),
  deleteProviderProfile: (id) => ipcRenderer.invoke(IPC_CHANNELS.providerDelete, id),
  testProvider: () => ipcRenderer.invoke(IPC_CHANNELS.providerTest),
  testProviderConfiguration: (input) => ipcRenderer.invoke(IPC_CHANNELS.providerTestConfiguration, input),
  listProviderModels: (input) => ipcRenderer.invoke(IPC_CHANNELS.providerModels, input),
  listSystemFonts: () => ipcRenderer.invoke(IPC_CHANNELS.fontsList),
  getKnowledgeSettings: () => ipcRenderer.invoke(IPC_CHANNELS.knowledgeGet),
  saveKnowledgeSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.knowledgeSave, input),
  testKnowledgeSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.knowledgeTest, input),
  startSemanticIndex: (input) => ipcRenderer.invoke(IPC_CHANNELS.semanticStart, input),
  cancelSemanticIndex: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.semanticCancel, bookId),
  searchBookSemantically: (input) => ipcRenderer.invoke(IPC_CHANNELS.semanticSearch, input),
  cancelSemanticSearch: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.semanticSearchCancel, requestId),
  startLlm: (request) => ipcRenderer.invoke(IPC_CHANNELS.llmStart, request),
  getBookAnalysis: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.analysisGet, bookId),
  getBookNotesIndex: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.notesIndex, bookId),
  getBookChapterNotes: (input) => ipcRenderer.invoke(IPC_CHANNELS.notesChapter, input),
  prepareBookDocument: (input) => ipcRenderer.invoke(IPC_CHANNELS.documentPrepare, input),
  readTranslation: (input) => ipcRenderer.invoke(IPC_CHANNELS.translationRead, input),
  editTranslationTerm: (input) => ipcRenderer.invoke(IPC_CHANNELS.translationTerm, input),
  previewTranslation: (input) => ipcRenderer.invoke(IPC_CHANNELS.translationPreview, input),
  startTranslation: (ticket) => ipcRenderer.invoke(IPC_CHANNELS.translationStart, ticket),
  cancelTranslation: (ticket) => ipcRenderer.invoke(IPC_CHANNELS.translationCancel, ticket),
  onTranslationProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: Parameters<typeof listener>[0]): void => listener(progress)
    ipcRenderer.on(IPC_CHANNELS.translationProgress, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.translationProgress, handler)
  },
  cancelBookDocument: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.documentCancel, bookId),
  searchBookDocument: (input) => ipcRenderer.invoke(IPC_CHANNELS.documentSearch, input),
  cancelLocalSearch: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.localSearchCancel, requestId),
  previewBookPage: (input) => ipcRenderer.invoke(IPC_CHANNELS.documentPreview, input),
  cancelBookPagePreview: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.documentPreviewCancel, requestId),
  startBookAnalysis: (input) => ipcRenderer.invoke(IPC_CHANNELS.analysisStart, input),
  cancelBookAnalysis: (bookId) => ipcRenderer.invoke(IPC_CHANNELS.analysisCancel, bookId),
  onBookAnalysisEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: Parameters<typeof listener>[0]): void => listener(state)
    ipcRenderer.on(IPC_CHANNELS.analysisEvent, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.analysisEvent, handler)
  },
  onBookAnalysisSettingsChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on(IPC_CHANNELS.analysisSettingsChanged, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.analysisSettingsChanged, handler)
  },
  cancelLlm: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.llmCancel, requestId),
  openWebSource: (input) => ipcRenderer.invoke(IPC_CHANNELS.webSourceOpen, input),
  onLlmEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: unknown): void => listener(value as LlmEvent)
    ipcRenderer.on(IPC_CHANNELS.llmEvent, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.llmEvent, handler)
  },
  onBeforeClose: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, requestId: unknown): void => {
      if (!Number.isSafeInteger(requestId) || (requestId as number) < 1) return
      void Promise.resolve().then(listener)
        .then((approved) => approved === true, () => false)
        .then((approved) => ipcRenderer.invoke(IPC_CHANNELS.appCloseReady, { requestId, approved }))
        .catch(() => undefined)
    }
    ipcRenderer.on(IPC_CHANNELS.appBeforeClose, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.appBeforeClose, handler)
  },
  minimizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.windowMinimize),
  toggleMaximizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.windowToggleMaximize),
  closeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.windowClose),
  isWindowMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.windowIsMaximized),
  onWindowMaximizedChange: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: unknown): void =>
      listener(value as boolean)
    ipcRenderer.on(IPC_CHANNELS.windowMaximizedChange, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.windowMaximizedChange, handler)
  },
  isWindowFullscreen: () => ipcRenderer.invoke(IPC_CHANNELS.windowIsFullscreen),
  setWindowFullscreen: (fullscreen) => ipcRenderer.invoke(IPC_CHANNELS.windowSetFullscreen, fullscreen),
  onWindowFullscreenChange: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: unknown): void => {
      if (typeof value === 'boolean') listener(value)
    }
    ipcRenderer.on(IPC_CHANNELS.windowFullscreenChange, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.windowFullscreenChange, handler)
  },
  onWindowFullscreenShortcut: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on(IPC_CHANNELS.windowFullscreenShortcut, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.windowFullscreenShortcut, handler)
  },
  reserveAssistantWindow: () => ipcRenderer.invoke(IPC_CHANNELS.assistantWindowReserve),
  presentAssistantWindow: (presentation) => ipcRenderer.invoke(IPC_CHANNELS.assistantWindowPresent, presentation),
  onAssistantWindowClosed: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: unknown): void => {
      if (typeof value === 'string') listener(value)
    }
    ipcRenderer.on(IPC_CHANNELS.assistantWindowClosed, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.assistantWindowClosed, handler)
  }
}

if (process.argv.includes('--llm-reader-extraction')) {
  const api: BookExtractionApi = {
    processPdf: (input) => ipcRenderer.invoke(IPC_CHANNELS.analysisPdf, input),
    submitPdfPage: (input) => ipcRenderer.invoke(IPC_CHANNELS.analysisPdfPageResult, input),
    onPdfPageRequest: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, input: Parameters<typeof listener>[0]): void => listener(input)
      ipcRenderer.on(IPC_CHANNELS.analysisPdfPageRequest, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.analysisPdfPageRequest, handler)
    },
    read: () => ipcRenderer.invoke(IPC_CHANNELS.analysisRead),
    append: (input) => ipcRenderer.invoke(IPC_CHANNELS.analysisAppend, input),
    finish: (input) => ipcRenderer.invoke(IPC_CHANNELS.analysisFinish, input),
    fail: (input) => ipcRenderer.invoke(IPC_CHANNELS.analysisFail, input)
  }
  contextBridge.exposeInMainWorld('bookExtractor', api)
} else {
  contextBridge.exposeInMainWorld('readerApi', readerApi)
}
