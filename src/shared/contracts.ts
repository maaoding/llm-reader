import type { ReaderSearchResult } from './reader-search'
import type { UiLanguage } from './copy'

export interface AppCloseResponse {
  requestId: number
  approved: boolean
}

export type LibraryPreferences = Record<string, string>
export interface LibraryBackupSummary {
  createdAt: string
  appVersion: string
  books: number
  highlights: number
  insights: number
  sessions: number
  workbenches: number
  bytes: number
}
export interface LibraryBackupPreview { token: string; summary: LibraryBackupSummary }
export interface RestoredPreferences { token: string; values: LibraryPreferences }

export const IPC_CHANNELS = {
  backupCreate: 'backup:create',
  backupPreview: 'backup:preview',
  backupRestore: 'backup:restore',
  backupPreferences: 'backup:preferences',
  backupPreferencesApplied: 'backup:preferences-applied',
  workbenchesList: 'workbenches:list',
  branchCreate: 'conversations:branch',
  workbenchesListSummaries: 'workbenches:list-summaries',
  workbenchesGet: 'workbenches:get',
  workbenchesCreate: 'workbenches:create',
  workbenchesSave: 'workbenches:save',
  workbenchesDelete: 'workbenches:delete',
  workbenchesExport: 'workbenches:export',
  clipboardWriteText: 'clipboard:write-text',
  conversationMarkdownCopy: 'conversation:copy-markdown',
  conversationMarkdownExport: 'conversation:export-markdown',
  documentOcrPage: 'document:ocr-page',
  appBeforeClose: 'app:before-close',
  appCloseReady: 'app:close-ready',
  appInfo: 'app:info',
  appReportAiContent: 'app:report-ai-content',
  uiLanguageSet: 'app:ui-language-set',
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  windowMaximizedChange: 'window:maximized-change',
  windowIsFullscreen: 'window:is-fullscreen',
  windowSetFullscreen: 'window:set-fullscreen',
  windowFullscreenChange: 'window:fullscreen-change',
  windowFullscreenShortcut: 'window:fullscreen-shortcut',
  assistantWindowReserve: 'assistant-window:reserve',
  assistantWindowPresent: 'assistant-window:present',
  assistantWindowClosed: 'assistant-window:closed',
  booksList: 'books:list',
  booksImport: 'books:import',
  booksImportDropped: 'books:import-dropped',
  booksImportCancel: 'books:import-cancel',
  booksImportEvent: 'books:import-event',
  booksDelete: 'books:delete',
  booksRead: 'books:read',
  booksUpdateMetadata: 'books:update-metadata',
  booksCover: 'books:cover',
  booksDetails: 'books:details',
  booksUpdateProgress: 'books:update-progress',
  highlightsList: 'highlights:list',
  highlightsSave: 'highlights:save',
  highlightsUpdate: 'highlights:update',
  highlightsDelete: 'highlights:delete',
  highlightsExport: 'highlights:export',
  insightsList: 'insights:list',
  insightsListAll: 'insights:list-all',
  insightsListPreviews: 'insights:list-previews',
  insightsReadArchives: 'insights:read-archives',
  insightsSave: 'insights:save',
  insightsDelete: 'insights:delete',
  insightsUpdateHistory: 'insights:update-history',
  insightsExport: 'insights:export',
  sessionsGet: 'sessions:get',
  sessionsRecent: 'sessions:recent',
  sessionsSearchRecent: 'sessions:search-recent',
  sessionsReadRecent: 'sessions:read-recent',
  sessionsSave: 'sessions:save',
  sessionsDelete: 'sessions:delete',
  sessionTabsList: 'session-tabs:list',
  sessionTabsSave: 'session-tabs:save',
  providerOverview: 'provider:overview',
  providerCreate: 'provider:create',
  providerUpdate: 'provider:update',
  providerActivate: 'provider:activate',
  providerDelete: 'provider:delete',
  providerTest: 'provider:test',
  providerTestConfiguration: 'provider:test-configuration',
  providerModels: 'provider:models',
  fontsList: 'fonts:list',
  knowledgeGet: 'knowledge:get',
  knowledgeSave: 'knowledge:save',
  knowledgeTest: 'knowledge:test',
  semanticStart: 'semantic:start',
  semanticCancel: 'semantic:cancel',
  semanticSearch: 'semantic:search',
  semanticSearchCancel: 'semantic:search-cancel',
  analysisGet: 'analysis:get',
  notesIndex: 'notes:index',
  notesChapter: 'notes:chapter',
  documentPrepare: 'document:prepare',
  translationRead: 'translation:read',
  translationTerm: 'translation:term',
  translationPreview: 'translation:preview',
  translationStart: 'translation:start',
  translationCancel: 'translation:cancel',
  translationProgress: 'translation:progress',
  documentCancel: 'document:cancel',
  documentSearch: 'document:search',
  localSearchCancel: 'search:cancel-local',
  documentPreview: 'document:preview',
  documentPreviewCancel: 'document:preview-cancel',
  analysisRead: 'analysis:read',
  analysisPdf: 'analysis:pdf',
  analysisPdfPageRequest: 'analysis:pdf-page-request',
  analysisPdfPageResult: 'analysis:pdf-page-result',
  analysisStart: 'analysis:start',
  analysisAppend: 'analysis:append',
  analysisFinish: 'analysis:finish',
  analysisCancel: 'analysis:cancel',
  analysisFail: 'analysis:fail',
  analysisEvent: 'analysis:event',
  analysisSettingsChanged: 'analysis:settings-changed',
  llmStart: 'llm:start',
  llmCancel: 'llm:cancel',
  llmEvent: 'llm:event',
  webSourceOpen: 'web-source:open'
} as const

export type BookFormat = 'epub' | 'txt' | 'pdf'

/** Presentation only: TXT storage, extraction and source coordinates stay unchanged. */
export type TextReadingMode = 'auto' | 'plain' | 'markdown'
export interface PreparedDocumentSearch {
  available: boolean
  results: ReaderSearchResult[]
}

export interface SemanticSearchInput {
  bookId: string
  requestId: string
  query: string
}

export type SemanticSearchFallbackReason =
  | 'disabled' | 'document-not-ready' | 'index-not-ready' | 'changed' | 'dimension' | 'timeout' | 'service-error'

export type SemanticSearchResult =
  | { status: 'ready'; results: Array<ReaderSearchResult & { page?: number }> }
  | { status: 'fallback'; reason: SemanticSearchFallbackReason }
  | { status: 'canceled' }

export interface BookPagePreviewInput {
  bookId: string
  requestId: string
  pageNumber: number
  pageCount: number
  imageDataUrl: string
  force?: boolean
}

export interface BookPagePreview {
  pageNumber: number
  pageCount: number
  text: string
  cached: boolean
  processor: DocumentProcessor
  model?: string
}

/** Code point offsets into the OCR text and normalized coordinates on the rendered PDF page. */
export interface OcrWordBox {
  start: number
  end: number
  left: number
  top: number
  right: number
  bottom: number
}

export type PreparedOcrPage =
  | { status: 'unprepared' | 'unsupported' }
  | { status: 'ready'; revision: string; pageNumber: number; pageCount: number; text: string; wordLines?: OcrWordBox[][] }
export type BookSourceFormat = BookFormat | 'mobi' | 'azw3'

export interface AppInfo {
  version: string
  distribution: 'store' | 'standalone'
}

export interface AssistantWindowPresentation {
  token: string
  mode: 'hidden' | 'inactive' | 'focused'
}

export interface BookRecord {
  id: string
  title: string
  author: string | null
  format: BookFormat
  sourceFormat: BookSourceFormat
  originalName: string
  importedAt: string
  lastOpenedAt: string | null
  lastLocator: string | null
  progress: number
}

export interface ImportedBookResult {
  book: BookRecord
  duplicate: boolean
}

export type BookImportItemResult =
  | { status: 'imported'; fileName: string; book: BookRecord }
  | { status: 'duplicate'; fileName: string; book: BookRecord }
  | { status: 'failed'; fileName: string; code: string; message: string }

export interface BookImportBatchResult {
  total: number
  processed: number
  imported: number
  duplicates: number
  failed: number
  skipped: number
  canceled: boolean
  items: BookImportItemResult[]
}

export type BookImportEvent =
  | { type: 'started'; total: number }
  | { type: 'itemStarted'; total: number; processed: number; fileName: string }
  | {
      type: 'progress'
      total: number
      processed: number
      fileName: string
      imported: number
      duplicates: number
      failed: number
    }
  | { type: 'cancelRequested'; total: number; processed: number }
  | { type: 'completed'; result: BookImportBatchResult }

export interface BookPayload {
  book: BookRecord
  bytes: Uint8Array
}

export type BookCoverMimeType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'

export interface BookCoverPayload {
  mimeType: BookCoverMimeType
  bytes: Uint8Array
}

export interface BookMetadata {
  language: string | null
  publisher: string | null
  publishedAt: string | null
  identifier: string | null
  description: string | null
}

export interface BookDetails {
  book: BookRecord
  fileSizeBytes: number
  metadata: BookMetadata
  cover: BookCoverPayload | null
}

export interface TocItem {
  id: string
  label: string
  href: string
  depth: number
}

export interface Passage {
  id: string
  bookId?: string
  bookTitle?: string
  text: string
  anchor: string
  chapterTitle?: string
  blockId?: string
  chapterId?: string
  /** Local evidence priority, retained across input-budget retries. */
  evidenceRole?: 'nearby' | 'chapter' | 'extension'
  nodeId?: string
  unitId?: string
  headingPath?: string[]
  sources?: SourceRange[]
  unitRange?: { start: number; end: number }
  tableSlice?: TableSlice
}

/** Character offsets use Unicode code points; PDF coordinates retain their supplied coordinate system. */
export interface SourceRange {
  anchor: string
  page?: number
  bbox?: { left: number; top: number; right: number; bottom: number; origin: 'TOPLEFT' | 'BOTTOMLEFT'; width?: number; height?: number }
  start?: number
  end?: number
  textStart?: number
  textEnd?: number
  /** A provider can locate the table but cannot identify the page of an individual row. */
  precision: 'text' | 'block' | 'table'
}
export interface DocumentNode {
  id: string
  parentId: string | null
  title: string
  level: number
  order: number
  anchor: string
  kind: 'section' | 'group'
}
export interface TableCell {
  id: string
  row: number
  column: number
  rowSpan: number
  columnSpan: number
  header: boolean
  rowHeader?: boolean
  text: string
  sources?: SourceRange[]
}
export interface DocumentTable {
  rows: number
  columns: number
  cells: TableCell[]
  captionIds: string[]
  noteIds: string[]
}
export interface TableSlice {
  rows: number[]
  cells: { id: string; start: number; end: number; textStart: number; textEnd: number; header: boolean; rows?: number[] }[]
}
export type DocumentUnitKind = 'heading' | 'paragraph' | 'list' | 'note' | 'table' | 'caption' | 'formula' | 'header' | 'footer' | 'unknown'
export interface DocumentUnit {
  id: string
  nodeId: string
  order: number
  kind: DocumentUnitKind
  text: string
  sources: SourceRange[]
  relatedIds: string[]
  table?: DocumentTable
  /** Only explicitly labelled furniture is excluded. Unknown content remains searchable. */
  searchable: boolean
}
export interface DocumentDiagnostic {
  code: 'missing-body' | 'unknown-structure' | 'unlinked-note' | 'table-degraded' | 'suspected-duplicate'
  page?: number
  unitId?: string
}
export interface NormalizedDocument {
  version: number
  nodes: DocumentNode[]
  units: DocumentUnit[]
  diagnostics: DocumentDiagnostic[]
  pageCount?: number
}
export type TranslationRange =
  | { kind: 'chapter'; nodeId: string }
  | { kind: 'pages' | 'paragraphs'; from: number; to: number }

export interface TranslationTerm { source: string; translation: string }
export interface TranslationQuery {
  bookId: string
  target: string
  range?: TranslationRange
}
export interface TranslationTermEdit {
  bookId: string
  target: string
  before: TranslationTerm | null
  after: TranslationTerm | null
}
export interface TranslationSource {
  id: string
  source: string
  heading: boolean
  paragraph?: number
  page?: number
  lastPage?: number
  anchor: string
  terms: TranslationTerm[]
}
export interface TranslationResult {
  text: string
  model: string
  requestedModel: string
  profileId: string
  promptVersion: number
  terms: TranslationTerm[]
}
export interface TranslationRow extends TranslationSource {
  result?: TranslationResult
  failed: boolean
  outdated: boolean
}
export interface TranslationView {
  target: string
  revision: string
  range: TranslationRange
  chapters: { id: string; title: string }[]
  total: number
  ocr: boolean
  excluded: number
  rows: TranslationRow[]
  glossary: TranslationTerm[]
}
export type TranslationMode = 'remaining' | 'failed' | 'all' | 'selected'
export interface TranslationPlan extends TranslationQuery {
  range: TranslationRange
  revision: string
  profileId: string
  mode: TranslationMode
  ids?: string[]
}
export interface TranslationPreview {
  ticket: string
  service: string
  model: string
  target: string
  rows: TranslationSource[]
}
export interface TranslationProgress { ticket: string; row: TranslationRow }

export interface BookDocumentState {
  status: 'empty' | 'preparing' | 'paused' | 'ready' | 'error'
  jobId: string
  version: number
  characters: number
  completed: number
  total: number
  message?: string
  diagnostics: DocumentDiagnostic[]
  ocrProgress?: { completed: number; total: number }
}
export interface PrepareBookDocumentInput { bookId: string; rebuild?: boolean }

export interface BookNotesIndex {
  bookId: string
  revision: string
  overview: string | null
  chapters: { id: string; title: string; headingPath: string[]; completed: number; total: number }[]
}
export interface BookChapterNotesInput { bookId: string; chapterId: string; cursor?: string }
export interface BookNotePoint {
  text: string
  sources: Passage[]
  missingSources: boolean
  term?: string
  aliases?: string[]
}
export interface BookChapterNotesPage {
  bookId: string
  chapterId: string
  revision: string
  summary: string | null
  notes: { id: string; summary: string; claims: BookNotePoint[]; conditions: BookNotePoint[]; exceptions: BookNotePoint[]; concepts: BookNotePoint[] }[]
  nextCursor?: string
}

export interface DocumentBlock extends Passage {
  kind: DocumentUnitKind
  searchable?: boolean
}

export interface DocumentSection {
  id: string
  chapterId: string
  chapterTitle: string
  order: number
  blocks: DocumentBlock[]
}

export type BookAnalysisStage = 'sections' | 'chapters' | 'overview'

export interface BookAnalysisProgress {
  stage: BookAnalysisStage
  completed: number
  total: number
  round?: number
  retryAttempt?: number
}

export interface BookAnalysisFailure {
  stage: BookAnalysisStage
  code: string
  message: string
  occurredAt: string
  attempt: number
  responseCharacters?: number
}

export interface BookAnalysisState {
  bookId: string
  jobId: string
  status: 'empty' | 'extracting' | 'analyzing' | 'paused' | 'ready' | 'error' | 'unsupported' | 'stale'
  profileId: string
  model: string
  sections: number
  completedSections: number
  characters: number
  message?: string
  usage?: LlmUsage
  progress?: BookAnalysisProgress
  failures?: BookAnalysisFailure[]
  semantic?: SemanticIndexState
  documentProcessor?: DocumentProcessor
  document?: BookDocumentState
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
export interface RequestSettings {
  timeoutMs?: number
  extraBody?: Record<string, JsonValue>
  /** Public settings only expose whether encrypted headers exist. */
  hasCustomHeaders?: boolean
}
export interface RequestSettingsInput extends RequestSettings {
  /** Omit to retain headers for the same endpoint; null clears them. */
  customHeaders?: Record<string, string> | null
}
export type ProviderProtocol = 'openai' | 'anthropic'
export type DocumentProcessor = 'none' | 'mineru-local' | 'mineru-cloud' | 'docling' | 'vision' | 'mistral-ocr' | 'unstructured' | 'paddle-ocr'
export interface EmbeddingSettings extends RequestSettings { enabled: boolean; baseUrl: string; model: string }
export interface RerankSettings extends RequestSettings { enabled: boolean; baseUrl: string; model: string }
export interface DocumentSettings extends RequestSettings {
  enabled: boolean; processor: DocumentProcessor; baseUrl: string; ocr: boolean; language: 'ch' | 'en'
  model?: string; compatibility?: ProviderCompatibility; protocol?: ProviderProtocol
}
export type WebSearchProvider = 'tavily' | 'brave' | 'exa'
/** Single-round search; omitted options preserve the legacy Tavily defaults. */
export interface WebSearchSettings extends RequestSettings {
  enabled: boolean
  baseUrl: string
  provider?: WebSearchProvider
  maxResults?: number
  includeDomains?: string[]
  excludeDomains?: string[]
}
export interface KnowledgeSettings {
  embedding: EmbeddingSettings & { hasApiKey: boolean }
  rerank: RerankSettings & { hasApiKey: boolean }
  document: DocumentSettings & { hasApiKey: boolean }
  webSearch: WebSearchSettings & { hasApiKey: boolean }
}
/** Omitted keys preserve the saved secret only when the endpoint is unchanged; null removes it. */
export interface SaveKnowledgeSettingsInput {
  /** Persist one service without writing unrelated settings; absent for older clients. */
  target?: 'embedding' | 'rerank' | 'document' | 'webSearch'
  embedding: EmbeddingSettings & RequestSettingsInput & { apiKey?: string | null }
  /** Older clients omit this field; preserve the existing configuration in that case. */
  rerank?: RerankSettings & RequestSettingsInput & { apiKey?: string | null }
  /** Older clients omit enabled; infer it from the selected processor. */
  document: Omit<DocumentSettings, 'enabled'> & { enabled?: boolean } & RequestSettingsInput & { apiKey?: string | null }
  /** Older clients omit this field; preserve the existing configuration in that case. */
  webSearch?: WebSearchSettings & RequestSettingsInput & { apiKey?: string | null }
}
export type TestKnowledgeSettingsInput =
  | { target: 'embedding'; embedding: SaveKnowledgeSettingsInput['embedding'] }
  | { target: 'rerank'; rerank: NonNullable<SaveKnowledgeSettingsInput['rerank']> }
  | { target: 'document'; document: SaveKnowledgeSettingsInput['document'] }
  | { target: 'webSearch'; webSearch: NonNullable<SaveKnowledgeSettingsInput['webSearch']> }
export interface SemanticIndexState {
  status: 'disabled' | 'empty' | 'indexing' | 'paused' | 'ready' | 'error' | 'stale'
  completed: number
  total: number
  model: string
  message?: string
}
export interface StartSemanticIndexInput { bookId: string; rebuild?: boolean }

export interface StartBookAnalysisInput {
  bookId: string
  profileId: string
  rebuild?: boolean
}

export interface BookExtractionInput {
  bookId: string
  jobId: string
}

export interface BookExtractionBatch extends BookExtractionInput {
  sections: DocumentSection[]
  document?: NormalizedDocument
}

export interface BookExtractionApi {
  read(): Promise<{ input: BookExtractionInput; payload: BookPayload; uiLanguage: UiLanguage }>
  append(input: BookExtractionBatch): Promise<void>
  finish(input: BookExtractionInput): Promise<void>
  fail(input: BookExtractionInput): Promise<void>
  processPdf(input: BookExtractionInput & { pageCount: number }): Promise<void>
  submitPdfPage(input: PdfOcrPageRequest & { imageDataUrl: string | null }): Promise<void>
  onPdfPageRequest(listener: (input: PdfOcrPageRequest) => void): () => void
}
export interface PdfOcrPageRequest extends BookExtractionInput { pageNumber: number }

export type RerankReason = 'ranked' | 'disabled' | 'not-ready' | 'insufficient-candidates' | 'configuration' |
  'timeout' | 'rate-limit' | 'authentication' | 'server' | 'http' | 'redirect' | 'too-large' | 'invalid-response' | 'network'
export interface RerankRecord {
  status: 'applied' | 'skipped' | 'fallback'
  model: string
  candidateCount: number
  elapsedMs: number
  reason: RerankReason
}

/** Per-conversation web search choice; sessions saved before this feature read as 'off'. */
export type WebSearchMode = 'off' | 'auto'

/** One web source exactly as sent to the model; internal citations use the [Wn] id. */
export interface WebSearchSource {
  id: string
  title: string
  url: string
  excerpt: string
}
export type WebSearchReason =
  | 'searched' | 'not-needed' | 'planning-failed' | 'budget'
  | 'configuration' | 'timeout' | 'rate-limit' | 'authentication' | 'server' | 'http' | 'redirect' | 'too-large' | 'invalid-response' | 'network'
export interface WebSearchRecord {
  status: 'searched' | 'skipped' | 'failed' | 'empty'
  /** The single planned query sent to the search service; absent when planning failed or search was not needed. */
  query?: string
  /** ISO time of the actual search request; absent when no request was made. */
  searchedAt?: string
  elapsedMs?: number
  reason: WebSearchReason
  /** Sources as actually sent to the model this round; empty unless status is 'searched'. */
  sources: WebSearchSource[]
}

/** Local attribution for an explicitly attached pair. Only quote and note go to the model. */
export type QuestionNote = Pick<HighlightRecord, 'id' | 'bookId' | 'quote' | 'note'>
export type QuestionNoteReplay = { turnId: string } | { insightId: string }

export interface ContextSnapshot {
  personalNotes?: QuestionNote[]
  scope: 'selection' | 'book' | 'books'
  bookId: string
  books?: Array<{ id: string; title: string }>
  selection: ReaderSource | null
  passages: Passage[]
  background: string
  coverage: { covered: number; total: number }
  /** Actual history sent with this request; absent in older saved conversations. */
  historySummary?: { includedMessages: number; truncated: boolean }
  planningUsage?: LlmUsage
  rerank?: RerankRecord
  webSearch?: WebSearchRecord
}

export interface SelectionContext {
  bookId: string
  quote: string
  anchor: string
  chapterTitle: string
  passages: Passage[]
}

/** Persistent source metadata only. The cropped bitmap never belongs in a session or archive. */
export interface PdfImageRegionSource {
  kind: 'pdf-image-region'
  bookId: string
  anchor: string
  pageNumber: number
  left: number
  top: number
  right: number
  bottom: number
}
export type ReaderSource = SelectionContext | PdfImageRegionSource
export function isPdfImageRegion(source: ReaderSource | null | undefined): source is PdfImageRegionSource {
  return Boolean(source && 'kind' in source && source.kind === 'pdf-image-region')
}

export type LlmAction = 'explain' | 'context' | 'ask'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Text limits count Unicode code points, matching the IPC string schemas. */
export const MAX_ANSWER_LENGTH = 2_000_000
export const MAX_MODEL_ID_LENGTH = 256
export const MAX_HISTORY_MESSAGE_LENGTH = 20_000
export const MAX_SESSION_TURNS = 20

interface LlmRequestBase {
  personalNotes?: QuestionNote[]
  replayPersonalNotes?: QuestionNoteReplay
  requestId: string
  conversationId: string
  action: LlmAction
  question: string
  history: ChatMessage[]
  persona?: string
  /** Web search choice for this round; omitted reads as 'off'. */
  webSearch?: WebSearchMode
  /** Eligible messages before the recent-turn cap; metadata only, no older content. */
  historyCandidateMessages?: number
  /** Whether the renderer shortened any candidate message before sending. */
  historyCandidateTruncated?: boolean
}

export type LlmRequest = LlmRequestBase & (
  | { scope?: 'selection'; selection: SelectionContext; imageDataUrl?: never }
  | { scope: 'visual'; selection: PdfImageRegionSource; imageDataUrl: string }
  | { scope: 'book'; bookId: string; selection?: never }
  | { scope: 'books'; bookIds: string[]; selection?: never }
)

export interface LlmUsage {
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
}

export type LlmEvent =
  | { requestId: string; type: 'context'; context: ContextSnapshot }
  | { requestId: string; type: 'delta'; delta: string }
  | { requestId: string; type: 'usage'; usage: LlmUsage }
  | { requestId: string; type: 'webSearch'; phase: 'deciding' | 'searching' }
  | { requestId: string; type: 'completed'; model: string }
  | { requestId: string; type: 'error'; code: string; message: string; retryable: boolean }

export type ProviderCompatibility = 'auto' | 'opencode-go'

export interface ProviderSettings extends RequestSettings {
  baseUrl: string
  model: string
  hasApiKey: boolean
  compatibility: ProviderCompatibility
  protocol?: ProviderProtocol
}

export interface ProviderProfile extends ProviderSettings {
  id: string
  name: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface ProviderOverview {
  profiles: ProviderProfile[]
  activeProfileId: string | null
}

export interface CreateProviderProfileInput extends RequestSettingsInput {
  name: string
  baseUrl: string
  model: string
  apiKey?: string
  compatibility?: ProviderCompatibility
  protocol?: ProviderProtocol
}

export interface UpdateProviderProfileInput extends CreateProviderProfileInput {
  id: string
}

export interface ProviderConfigurationInput extends RequestSettingsInput {
  testMode?: 'text' | 'stream'
  profileId?: string
  baseUrl: string
  model: string
  apiKey?: string
  compatibility?: ProviderCompatibility
  protocol?: ProviderProtocol
}

export interface ProviderModelListInput extends RequestSettingsInput {
  profileId?: string
  baseUrl: string
  apiKey?: string
  compatibility?: ProviderCompatibility
  protocol?: ProviderProtocol
}

export interface ProviderModelList {
  models: string[]
  truncated: boolean
}

export interface ProviderTestResult {
  ok: boolean
  message: string
}

export interface ArchivedChatMessage {
  role: 'user' | 'assistant'
  content: string
  model?: string
  context?: ContextSnapshot
  persona?: PersonaSelection | null
}

export interface AssistantPersona { id: string; name: string; prompt: string }
/** A copy of a preset, so edits or deletion never rewrite earlier conversations. */
export interface PersonaSelection { presetId: string | null; name: string; prompt: string }
export interface PersonaSettings { presets: AssistantPersona[]; defaultId: string | null }

export interface SavedInsight {
  branch?: ConversationBranch
  id: string
  conversationId: string
  bookId: string
  selection: ReaderSource | null
  context?: ContextSnapshot
  question: string
  answer: string
  model: string
  createdAt: string
  history: ArchivedChatMessage[]
  persona?: PersonaSelection | null
  webSearch?: WebSearchMode
}

export interface InsightBookRef {
  id: string
  title: string
  author: string | null
  format: BookFormat
}

export interface InsightArchiveRecord extends SavedInsight {
  book: InsightBookRef
}

export type InsightArchivePreview = Pick<InsightArchiveRecord,
  'id' | 'bookId' | 'book' | 'selection' | 'context' | 'question' | 'answer' | 'createdAt' | 'branch'> & { hasPersonalNotes?: boolean }

export type InsightExportScope = { includePersonalNotes?: boolean } & (
  | { kind: 'all' }
  | { kind: 'book'; bookId: string }
  | { kind: 'insight'; insightId: string }
)

export type InsightExportResult = { canceled: true } | { canceled: false; fileName: string }

/** Independent UTF-16 budgets; do not reuse or widen the single-page OCR limit. */
export const CONVERSATION_COPY_MAX_LENGTH = 1_000_000
export const CONVERSATION_EXPORT_MAX_LENGTH = 5_000_000
export interface ConversationMarkdownExportInput { markdown: string; title: string }

export interface SaveInsightInput {
  bookId: string
  conversationId?: string
  selection: ReaderSource | null
  context?: ContextSnapshot
  question: string
  answer: string
  model: string
  persona?: PersonaSelection | null
  webSearch?: WebSearchMode
}

export interface UpdateInsightHistoryInput {
  /** Inherited turns are read-only. Only new pairs cross the save boundary. */
  inherited?: number
  bookId: string
  id: string
  history: ArchivedChatMessage[]
  persona?: PersonaSelection | null
  webSearch?: WebSearchMode
}

/** 临时会话中可持久化的一轮：流式中的轮次不入库，状态只保留已结束的两种。 */
export interface BookSessionTurn {
  id: string
  action: LlmAction
  actionLabel: string
  question: string
  answer: string
  model: string
  status: 'completed' | 'error'
  saved?: boolean
  error?: string
  usage?: LlmUsage
  /** 生成耗时（毫秒）；旧数据可能缺失。 */
  durationMs?: number
  selection?: ReaderSource | null
  context?: ContextSnapshot | null
  persona?: PersonaSelection | null
}

/** 当前会话；最近的不同会话另行保留，切换选区不会覆盖它们。 */
export interface BookSessionRecord {
  branch?: ConversationBranch
  bookId: string
  conversationId: string
  scope: 'selection' | 'book'
  selection: ReaderSource | null
  draft: string
  turns: BookSessionTurn[]
  persona?: PersonaSelection | null
  /** Absent in sessions saved before web search; read as 'off'. */
  webSearch?: WebSearchMode
  updatedAt: string
}

export interface SaveBookSessionInput {
  bookId: string
  conversationId: string
  scope: 'selection' | 'book'
  selection: ReaderSource | null
  draft: string
  turns: BookSessionTurn[]
  persona?: PersonaSelection | null
  webSearch?: WebSearchMode
}

export interface BookSessionSummary {
  branch?: ConversationBranch
  conversationId: string
  scope: 'selection' | 'book'
  title: string
  turnCount: number
  updatedAt: string
}

export interface BookSessionSearchMatch extends BookSessionSummary {
  bookId: string
  bookTitle: string
  matchField: 'book' | 'question' | 'answer'
  excerpt: string
}

export interface BookSessionSearchResult {
  matches: BookSessionSearchMatch[]
  hasMore: boolean
}

export const MAX_WORKBENCH_BOOKS = 5
export const MAX_WORKBENCH_TURNS = 200
export const MAX_ARCHIVE_TURNS = 100
export interface ConversationBranch {
  at: number
  question: string
  inherited: number
  /** Remains meaningful after the oldest live turns fall out of retention. */
  turnId?: string
}
export type BranchRequest =
  | { kind: 'live'; bookId: string; conversationId: string; turnId: string; at: number; evictId: string | null; earlier?: SaveBookSessionInput }
  | { kind: 'archive'; insightId: string; at: number; question: string; answer: string }
  | { kind: 'workbench'; id: string; turnId: string; missingBookIds: string[] }
export type BranchResult =
  | { kind: 'live'; record: BookSessionRecord }
  | { kind: 'archive'; record: InsightArchiveRecord }
  | { kind: 'workbench'; record: WorkbenchRecord }
export interface WorkbenchTurn {
  id: string
  bookIds: string[]
  question: string
  answer: string
  model: string
  status: 'queued' | 'streaming' | 'completed' | 'error'
  error?: string
  context?: ContextSnapshot
  usage?: LlmUsage
  persona?: PersonaSelection | null
  durationMs?: number
}
export interface WorkbenchInput {
  inherited?: number
  id: string
  name: string
  bookIds: string[]
  draft: string
  turns: WorkbenchTurn[]
  webSearch: WebSearchMode
  persona: PersonaSelection | null
}
export interface WorkbenchRecord extends WorkbenchInput {
  branch?: ConversationBranch
  createdAt: string
  updatedAt: string
}

export interface WorkbenchSummary extends Pick<WorkbenchRecord, 'id' | 'name' | 'bookIds'> {
  turnCount: number
}

export const RECENT_BOOK_SESSION_LIMIT = 20
export const RECENT_BOOK_SESSION_SEARCH_LIMIT = 40
export const RECENT_BOOK_SESSION_QUERY_LIMIT = 200
export const MAX_SESSION_TABS = 20

/** 打开的会话标签：归档标签必须带 insightId，草稿只对归档标签生效。 */
export interface SessionTabRecord {
  kind: 'live' | 'archive'
  bookId: string
  insightId: string | null
  draft: string
  /** Absent in tab lists saved before web search; read as 'off'. */
  webSearch?: WebSearchMode
}

export interface SessionTabsState {
  activeIndex: number | null
  tabs: SessionTabRecord[]
}

export interface HighlightRecord {
  id: string
  bookId: string
  quote: string
  anchor: string
  chapterTitle: string
  createdAt: string
  note: string
  tags: string[]
}

export interface SaveHighlightInput {
  bookId: string
  quote: string
  anchor: string
  chapterTitle: string
}

export interface UpdateHighlightInput {
  bookId: string
  highlightId: string
  note: string
  tags: string[]
}

export const HIGHLIGHT_EXPORT_MAX_COUNT = 5_000
export const HIGHLIGHT_EXPORT_MAX_LENGTH = 5_000_000

export interface ExportHighlightsInput {
  bookId: string
  highlightIds: string[]
}

export interface ReaderApi {
  createLibraryBackup(preferences: LibraryPreferences): Promise<{ name: string; summary: LibraryBackupSummary } | null>
  previewLibraryBackup(): Promise<LibraryBackupPreview | null>
  restoreLibraryBackup(input: { token: string; preferences: LibraryPreferences }): Promise<void>
  getRestoredPreferences(): Promise<RestoredPreferences | null>
  acknowledgeRestoredPreferences(token: string): Promise<void>
  listWorkbenches(): Promise<WorkbenchRecord[]>
  createBranch(input: BranchRequest): Promise<BranchResult>
  listWorkbenchSummaries(): Promise<WorkbenchSummary[]>
  getWorkbench(id: string): Promise<WorkbenchRecord | null>
  createWorkbench(input: { name: string; bookIds: string[] }): Promise<WorkbenchRecord>
  saveWorkbench(input: WorkbenchInput): Promise<WorkbenchRecord>
  deleteWorkbench(id: string): Promise<boolean>
  exportWorkbench(id: string): Promise<InsightExportResult>
  copyText(text: string): Promise<void>
  copyConversationMarkdown(markdown: string): Promise<void>
  exportConversationMarkdown(input: ConversationMarkdownExportInput): Promise<InsightExportResult>
  getBookOcrPage(input: { bookId: string; pageNumber: number }): Promise<PreparedOcrPage>
  getAppInfo(): Promise<AppInfo>
  openAiContentReport(): Promise<void>
  setUiLanguage(language: UiLanguage): Promise<null>
  listBooks(): Promise<BookRecord[]>
  importBooks(): Promise<BookImportBatchResult | null>
  importDroppedBooks(files: File[]): Promise<BookImportBatchResult>
  cancelBookImport(): Promise<void>
  onBookImportEvent(listener: (event: BookImportEvent) => void): () => void
  deleteBook(bookId: string): Promise<boolean>
  readBook(bookId: string): Promise<BookPayload>
  getBookCover(bookId: string): Promise<BookCoverPayload | null>
  getBookDetails(bookId: string): Promise<BookDetails>
  updateBookMetadata(bookId: string, title: string, author: string | null): Promise<BookRecord>
  updateBookProgress(bookId: string, locator: string, progress: number): Promise<void>
  listHighlights(bookId: string): Promise<HighlightRecord[]>
  saveHighlight(input: SaveHighlightInput): Promise<HighlightRecord>
  updateHighlight(input: UpdateHighlightInput): Promise<HighlightRecord>
  deleteHighlight(id: string): Promise<boolean>
  exportHighlights(input: ExportHighlightsInput): Promise<InsightExportResult>
  listInsights(bookId: string): Promise<SavedInsight[]>
  listAllInsights(): Promise<InsightArchiveRecord[]>
  listInsightPreviews(): Promise<InsightArchivePreview[]>
  readInsightArchives(insightIds: string[]): Promise<InsightArchiveRecord[]>
  exportInsights(scope: InsightExportScope): Promise<InsightExportResult>
  saveInsight(input: SaveInsightInput): Promise<SavedInsight>
  deleteInsight(id: string): Promise<boolean>
  updateInsightHistory(input: UpdateInsightHistoryInput): Promise<SavedInsight>
  getBookSession(bookId: string): Promise<BookSessionRecord | null>
  listRecentBookSessions(bookId: string): Promise<BookSessionSummary[]>
  searchRecentBookSessions(query: string, requestId?: string): Promise<BookSessionSearchResult>
  getRecentBookSession(input: { bookId: string; conversationId: string }): Promise<BookSessionRecord | null>
  saveBookSession(input: SaveBookSessionInput): Promise<BookSessionRecord>
  deleteBookSession(bookId: string, conversationId?: string): Promise<boolean>
  listSessionTabs(): Promise<SessionTabsState>
  saveSessionTabs(input: SessionTabsState): Promise<SessionTabsState>
  getProviderOverview(): Promise<ProviderOverview>
  createProviderProfile(input: CreateProviderProfileInput): Promise<ProviderOverview>
  updateProviderProfile(input: UpdateProviderProfileInput): Promise<ProviderOverview>
  activateProviderProfile(id: string): Promise<ProviderOverview>
  deleteProviderProfile(id: string): Promise<ProviderOverview>
  testProvider(): Promise<ProviderTestResult>
  testProviderConfiguration(input: ProviderConfigurationInput): Promise<ProviderTestResult>
  listProviderModels(input: ProviderModelListInput): Promise<ProviderModelList>
  listSystemFonts(): Promise<string[]>
  getKnowledgeSettings(): Promise<KnowledgeSettings>
  saveKnowledgeSettings(input: SaveKnowledgeSettingsInput): Promise<KnowledgeSettings>
  testKnowledgeSettings(input: TestKnowledgeSettingsInput): Promise<ProviderTestResult>
  startSemanticIndex(input: StartSemanticIndexInput): Promise<BookAnalysisState>
  cancelSemanticIndex(bookId: string): Promise<void>
  searchBookSemantically(input: SemanticSearchInput): Promise<SemanticSearchResult>
  cancelSemanticSearch(requestId: string): Promise<void>
  getBookAnalysis(bookId: string): Promise<BookAnalysisState>
  getBookNotesIndex(bookId: string): Promise<BookNotesIndex>
  getBookChapterNotes(input: BookChapterNotesInput): Promise<BookChapterNotesPage>
  prepareBookDocument(input: PrepareBookDocumentInput): Promise<BookAnalysisState>
  readTranslation(input: TranslationQuery | { bookId: string }): Promise<TranslationView | null>
  editTranslationTerm(input: TranslationTermEdit): Promise<void>
  previewTranslation(input: TranslationPlan): Promise<TranslationPreview>
  startTranslation(ticket: string): Promise<void>
  cancelTranslation(ticket: string): Promise<void>
  onTranslationProgress(listener: (progress: TranslationProgress) => void): () => void
  cancelBookDocument(bookId: string): Promise<void>
  searchBookDocument(input: { bookId: string; query: string; requestId?: string }): Promise<PreparedDocumentSearch>
  cancelLocalSearch(requestId: string): Promise<void>
  previewBookPage(input: BookPagePreviewInput): Promise<BookPagePreview>
  cancelBookPagePreview(requestId: string): Promise<void>
  startBookAnalysis(input: StartBookAnalysisInput): Promise<BookAnalysisState>
  cancelBookAnalysis(bookId: string): Promise<void>
  onBookAnalysisEvent(listener: (state: BookAnalysisState) => void): () => void
  onBookAnalysisSettingsChanged(listener: () => void): () => void
  startLlm(request: LlmRequest): Promise<void>
  cancelLlm(requestId: string): Promise<void>
  /** Opens a recorded web source in the system browser; the main process re-checks the URL. */
  openWebSource(input: { bookId: string; url: string }): Promise<boolean>
  onLlmEvent(listener: (event: LlmEvent) => void): () => void
  onBeforeClose(listener: () => boolean | Promise<boolean>): () => void
  minimizeWindow(): Promise<void>
  toggleMaximizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  isWindowMaximized(): Promise<boolean>
  onWindowMaximizedChange(listener: (maximized: boolean) => void): () => void
  isWindowFullscreen(): Promise<boolean>
  setWindowFullscreen(fullscreen: boolean): Promise<void>
  onWindowFullscreenChange(listener: (fullscreen: boolean) => void): () => void
  onWindowFullscreenShortcut(listener: () => void): () => void
  reserveAssistantWindow(): Promise<string | null>
  presentAssistantWindow(presentation: AssistantWindowPresentation): Promise<void>
  onAssistantWindowClosed(listener: (token: string) => void): () => void
}
