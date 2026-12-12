import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { deferred } from './support/deferred'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CONVERSATION_COPY_MAX_LENGTH, CONVERSATION_EXPORT_MAX_LENGTH, HIGHLIGHT_EXPORT_MAX_COUNT, IPC_CHANNELS, RECENT_BOOK_SESSION_QUERY_LIMIT } from '../../src/shared/contracts'
import { pdfImageRegionAnchor } from '../../src/shared/pdf-image-region'

type InvokeHandler = (event: unknown, ...values: unknown[]) => Promise<unknown>

const electronMocks = vi.hoisted(() => ({
  handlers: new Map<string, InvokeHandler>(),
  removeHandler: vi.fn(),
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
  writeText: vi.fn(),
  openExternal: vi.fn(),
  setFullscreen: vi.fn(),
  reserveAssistant: vi.fn(),
  presentAssistant: vi.fn(),
  respondToClose: vi.fn(),
  getVersion: vi.fn(() => '0.3.0')
}))
const fonts = vi.hoisted(() => ({ list: vi.fn() }))
const conversationFile = vi.hoisted(() => ({ defaultName: vi.fn(), write: vi.fn() }))
vi.mock('../../src/main/conversation-export', () => ({ conversationExportDefaultName: conversationFile.defaultName, writeConversationMarkdown: conversationFile.write }))
vi.mock('../../src/main/fonts', () => ({ listSystemFonts: fonts.list }))

vi.mock('electron', () => ({
  app: { getVersion: electronMocks.getVersion },
  clipboard: { writeText: electronMocks.writeText },
  shell: { openExternal: electronMocks.openExternal },
  dialog: { showOpenDialog: electronMocks.showOpenDialog, showSaveDialog: electronMocks.showSaveDialog },
  ipcMain: {
    removeHandler: electronMocks.removeHandler,
    handle: vi.fn((channel: string, handler: InvokeHandler) => electronMocks.handlers.set(channel, handler))
  }
}))

import { registerIpcHandlers } from '../../src/main/ipc'
import { LibraryStorage } from '../../src/main/library-storage'

function trustedEvent(): unknown {
  const frame = { url: 'llm-reader://app/index.html' }
  const sender = { id: 17, mainFrame: frame, isDestroyed: () => false }
  return { sender, senderFrame: frame }
}

function register(bookImporter: {
  isBusy: () => boolean
  importPaths: (paths: ReadonlyArray<string>) => Promise<unknown>
  cancel: () => void
}, extras: { library?: unknown; llm?: unknown; storage?: unknown; database?: unknown; knowledge?: unknown; semantic?: unknown; analysis?: unknown } = {}): void {
  registerIpcHandlers({
    window: {
      webContents: { id: 17 },
      once: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      unmaximize: vi.fn(),
      isMaximized: vi.fn(() => false),
      isFullScreen: vi.fn(() => true),
      setFullScreen: electronMocks.setFullscreen,
      close: vi.fn()
    },
    library: extras.library ?? {},
    bookImporter,
    provider: {},
    llm: extras.llm ?? {},
    storage: extras.storage,
    database: extras.database,
    knowledge: extras.knowledge,
    semantic: extras.semantic,
    analysis: extras.analysis,
    allowedRendererOrigins: new Set<string>(),
    readingWindow: {
      reserveAssistantWindow: electronMocks.reserveAssistant,
      presentAssistantWindow: electronMocks.presentAssistant,
      focusedAssistantWindow: () => undefined
    },
    respondToClose: electronMocks.respondToClose
  } as unknown as Parameters<typeof registerIpcHandlers>[0])
}

describe('book import IPC', () => {
  it('validates semantic lookup and cancellation at the main frame and storage boundary', async () => {
    const lookup = vi.fn(() => ({ status: 'ready', results: [] }))
    const cancelSearch = vi.fn()
    const storage = { locked: false }
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, { knowledge: {}, semantic: { lookup, cancelSearch }, storage })
    const search = electronMocks.handlers.get(IPC_CHANNELS.semanticSearch)!
    const cancel = electronMocks.handlers.get(IPC_CHANNELS.semanticSearchCancel)!
    const input = { bookId: randomUUID(), requestId: randomUUID(), query: ' 找相关段落 ' }
    await expect(search({ sender: { id: 18 } }, input)).rejects.toThrow('[UNTRUSTED_SENDER]')
    await expect(cancel({ sender: { id: 18 } }, input.requestId)).rejects.toThrow('[UNTRUSTED_SENDER]')
    storage.locked = true
    await expect(search(trustedEvent(), input)).rejects.toThrow('[BACKUP_BUSY]')
    storage.locked = false
    await expect(search(trustedEvent(), { ...input, query: '😀'.repeat(101) })).rejects.toThrow('[INVALID_INPUT]')
    await expect(search(trustedEvent(), { ...input, query: 'a\0b' })).rejects.toThrow('[INVALID_INPUT]')
    await expect(cancel(trustedEvent(), 'wrong-identity')).rejects.toThrow('[INVALID_INPUT]')
    expect(lookup).not.toHaveBeenCalled()
    expect(cancelSearch).not.toHaveBeenCalled()
    await expect(search(trustedEvent(), input)).resolves.toEqual({ status: 'ready', results: [] })
    expect(lookup).toHaveBeenCalledExactlyOnceWith({ ...input, query: '找相关段落' })
    await cancel(trustedEvent(), input.requestId)
    expect(cancelSearch).toHaveBeenCalledExactlyOnceWith(input.requestId)
  })

  it('searches recent conversations only from the trusted main frame with bounded literal input', async () => {
    const response = { matches: [], hasMore: false }
    const searchRecentBookSessions = vi.fn(() => response)
    const storage = { locked: false }
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, { library: { searchRecentBookSessions }, storage })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.sessionsSearchRecent)!
    await expect(handler({ sender: { id: 18 } }, '中文')).rejects.toThrow('[UNTRUSTED_SENDER]')
    storage.locked = true
    await expect(handler(trustedEvent(), '中文')).rejects.toThrow('[BACKUP_BUSY]')
    storage.locked = false
    for (const query of ['', '   ', '中\0文', ' '.repeat(RECENT_BOOK_SESSION_QUERY_LIMIT) + '字', { query: '中文' }]) {
      await expect(handler(trustedEvent(), query)).rejects.toThrow('[INVALID_INPUT]')
    }
    expect(searchRecentBookSessions).not.toHaveBeenCalled()
    await expect(handler(trustedEvent(), ' 中文 C++[1]_% ')).resolves.toEqual(response)
    expect(searchRecentBookSessions).toHaveBeenCalledExactlyOnceWith('中文 C++[1]_%', expect.any(AbortSignal))
  })

  it('aborts only the matching local scan and rejects invalid or untrusted cancellations', async () => {
    const pending = deferred<void>()
    const sessions = vi.fn<(query: string, signal: AbortSignal) => Promise<void>>(() => pending.promise)
    const document = vi.fn<(book: string, query: string, signal: AbortSignal) => Promise<void>>(() => pending.promise)
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, {
      library: { searchRecentBookSessions: sessions }, analysis: { store: { searchDocument: document } }
    })
    const search = electronMocks.handlers.get(IPC_CHANNELS.sessionsSearchRecent)!
    const pdf = electronMocks.handlers.get(IPC_CHANNELS.documentSearch)!
    const cancel = electronMocks.handlers.get(IPC_CHANNELS.localSearchCancel)!
    const oldId = randomUUID(), currentId = randomUUID(), pdfId = randomUUID()
    const old = search(trustedEvent(), '旧查询', oldId)
    const current = search(trustedEvent(), '新查询', currentId)
    const prepared = pdf(trustedEvent(), { bookId: randomUUID(), query: '正文', requestId: pdfId })
    expect(sessions.mock.calls[0][1].aborted).toBe(true)
    await expect(search(trustedEvent(), '非法', 'wrong-id')).rejects.toThrow('[INVALID_INPUT]')
    await expect(pdf(trustedEvent(), { bookId: randomUUID(), query: '正文', requestId: 1 })).rejects.toThrow('[INVALID_INPUT]')
    await expect(cancel({ sender: { id: 18 } }, currentId)).rejects.toThrow('[UNTRUSTED_SENDER]')
    await expect(cancel(trustedEvent(), undefined)).rejects.toThrow('[INVALID_INPUT]')
    await cancel(trustedEvent(), oldId)
    expect(sessions.mock.calls[1][1].aborted).toBe(false)
    await cancel(trustedEvent(), currentId)
    expect(sessions.mock.calls[1][1].aborted).toBe(true)
    expect(document.mock.calls[0][2].aborted).toBe(false)
    await cancel(trustedEvent(), pdfId)
    expect(document.mock.calls[0][2].aborted).toBe(true)
    pending.resolve()
    await Promise.all([old, current, prepared])
  })

  it('validates annotation updates at the trusted window and storage boundary', async () => {
    const updateHighlight = vi.fn()
    const storage = { locked: false }
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, { library: { updateHighlight }, storage })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.highlightsUpdate)!
    const input = { bookId: randomUUID(), highlightId: randomUUID(), note: '首行\n  次行', tags: [' Test ', 'ｔｅｓｔ'] }
    await expect(handler({ sender: { id: 18 } }, input)).rejects.toThrow('[UNTRUSTED_SENDER]')
    storage.locked = true
    await expect(handler(trustedEvent(), input)).rejects.toThrow('[BACKUP_BUSY]')
    storage.locked = false
    await expect(handler(trustedEvent(), { ...input, anchor: 'txt:0:5' })).rejects.toThrow('[INVALID_INPUT]')
    expect(updateHighlight).not.toHaveBeenCalled()
    await handler(trustedEvent(), input)
    expect(updateHighlight).toHaveBeenCalledExactlyOnceWith({ ...input, tags: ['Test'] })
  })

  it('opens the extract save dialog only after validating and preparing a selection', async () => {
    const prepareHighlightExport = vi.fn(() => ({ title: '书/名', markdown: '# 书名' }))
    const storage = { locked: false }
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, { library: { prepareHighlightExport }, storage })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.highlightsExport)!
    const id = randomUUID()
    const input = { bookId: randomUUID(), highlightIds: [id] }
    await expect(handler({ sender: { id: 18 } }, input)).rejects.toThrow('[UNTRUSTED_SENDER]')
    storage.locked = true
    await expect(handler(trustedEvent(), input)).rejects.toThrow('[BACKUP_BUSY]')
    storage.locked = false
    for (const invalid of [
      { ...input, filePath: 'arbitrary.md' },
      { ...input, highlightIds: [id, id] },
      { ...input, highlightIds: Array.from({ length: HIGHLIGHT_EXPORT_MAX_COUNT + 1 }, () => randomUUID()) }
    ]) await expect(handler(trustedEvent(), invalid)).rejects.toThrow('[INVALID_INPUT]')
    expect(prepareHighlightExport).not.toHaveBeenCalled()
    expect(electronMocks.showSaveDialog).not.toHaveBeenCalled()
    electronMocks.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await expect(handler(trustedEvent(), input)).resolves.toEqual({ canceled: true })
    expect(prepareHighlightExport).toHaveBeenCalledExactlyOnceWith(input)
    expect(electronMocks.showSaveDialog).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      defaultPath: expect.stringMatching(/^LLM-Reader-书_名-摘录-\d{8}-\d{4}\.md$/u)
    }))
  })

  it('allows backup while settings enumerate fonts and allows font queries during maintenance', async () => {
    const storage = await LibraryStorage.open(join(tmpdir(), `reader-ipc-${randomUUID()}`))
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, { storage, database: {} })
    let finishFonts!: (value: string[]) => void
    const fontResult = new Promise<string[]>(resolve => { finishFonts = resolve })
    fonts.list.mockReturnValue(fontResult)
    let cancelPicker!: (value: { canceled: boolean; filePaths: string[] }) => void
    electronMocks.showOpenDialog.mockReturnValue(new Promise(resolve => { cancelPicker = resolve }))
    const fontQuery = electronMocks.handlers.get(IPC_CHANNELS.fontsList)!(trustedEvent())
    const backup = electronMocks.handlers.get(IPC_CHANNELS.backupCreate)!(trustedEvent(), {})
    try {
      expect(electronMocks.showOpenDialog).toHaveBeenCalledOnce()
      expect(storage.locked).toBe(true)
      const secondFontQuery = electronMocks.handlers.get(IPC_CHANNELS.fontsList)!(trustedEvent())
      finishFonts(['Synthetic font'])
      await expect(fontQuery).resolves.toEqual(['Synthetic font'])
      await expect(secondFontQuery).resolves.toEqual(['Synthetic font'])
      cancelPicker({ canceled: true, filePaths: [] })
      await expect(backup).resolves.toBeNull()
      expect(storage.locked).toBe(false)
    } finally {
      finishFonts([]); cancelPicker({ canceled: true, filePaths: [] })
      await Promise.allSettled([fontQuery, backup])
    }
  })

  it('still refuses backup while a library import IPC is pending even before its busy flag is set', async () => {
    const storage = await LibraryStorage.open(join(tmpdir(), `reader-ipc-${randomUUID()}`))
    let finish!: () => void
    const importing = new Promise<void>(resolve => { finish = resolve })
    register({ isBusy: () => false, importPaths: () => importing, cancel: vi.fn() }, { storage, database: {} })
    const operation = electronMocks.handlers.get(IPC_CHANNELS.booksImportDropped)!(trustedEvent(), ['/tmp/sample.txt'])
    try {
      await expect(electronMocks.handlers.get(IPC_CHANNELS.backupCreate)!(trustedEvent(), {})).rejects.toThrow('BACKUP_BUSY')
      expect(electronMocks.showOpenDialog).not.toHaveBeenCalled()
    } finally { finish(); await operation }
    electronMocks.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    await expect(electronMocks.handlers.get(IPC_CHANNELS.backupCreate)!(trustedEvent(), {})).resolves.toBeNull()
  })

  it('keeps backup IPC behind the trusted main-frame boundary', async () => {
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() }, { storage: { pendingPreferences: { token: 'private' } } })
    await expect(electronMocks.handlers.get(IPC_CHANNELS.backupPreferences)!({ sender: { id: 99 } })).rejects.toThrow('UNTRUSTED_SENDER')
    expect(electronMocks.showOpenDialog).not.toHaveBeenCalled()
  })

  it('refuses arbitrary storage keys before opening a backup destination dialog', async () => {
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() })
    await expect(electronMocks.handlers.get(IPC_CHANNELS.backupCreate)!(trustedEvent(), { 'api-key': 'synthetic-secret' })).rejects.toThrow('INVALID_INPUT')
    expect(electronMocks.showOpenDialog).not.toHaveBeenCalled()
  })

  it('blocks new library mutations while maintenance owns the storage lock', async () => {
    const importPaths = vi.fn()
    register({ isBusy: () => false, importPaths, cancel: vi.fn() }, { storage: { locked: true } })
    await expect(electronMocks.handlers.get(IPC_CHANNELS.booksImportDropped)!(trustedEvent(), ['/tmp/sample.txt'])).rejects.toThrow('BACKUP_BUSY')
    expect(importPaths).not.toHaveBeenCalled()
  })

  it('opens only recorded HTTP(S) web sources for the requested book and trusted main frame', async () => {
    const bookId = randomUUID(), otherBookId = randomUUID(), url = 'https://evidence.example/recorded'
    const recorded = vi.fn((id: string, value: string) => id === bookId && value === url)
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined }, { library: { hasRecordedWebSource: recorded } })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.webSourceOpen)!
    electronMocks.openExternal.mockReset()
    await expect(handler(trustedEvent(), { bookId, url })).resolves.toBe(true)
    expect(electronMocks.openExternal).toHaveBeenCalledExactlyOnceWith(url)
    for (const bad of ['javascript:alert(1)', 'file:///C:/secret', 'data:text/html,script', 'https://user:password@example.com']) {
      await expect(handler(trustedEvent(), { bookId, url: bad })).rejects.toThrow('[INVALID_INPUT]')
    }
    await expect(handler(trustedEvent(), { bookId: otherBookId, url })).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent(), { bookId, url: 'https://unrecorded.example' })).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler({ sender: { id: 99 }, senderFrame: null }, { bookId, url })).rejects.toThrow('[UNTRUSTED_SENDER]')
    expect(electronMocks.openExternal).toHaveBeenCalledOnce()
  })

  beforeEach(() => {
    electronMocks.handlers.clear()
    electronMocks.removeHandler.mockClear()
    electronMocks.showOpenDialog.mockReset()
    electronMocks.showSaveDialog.mockReset().mockResolvedValue({ canceled: true })
    conversationFile.defaultName.mockReset().mockReturnValue('conversation.md')
    conversationFile.write.mockReset().mockResolvedValue('conversation.md')
    electronMocks.writeText.mockReset()
    electronMocks.respondToClose.mockReset()
    electronMocks.setFullscreen.mockReset()
    electronMocks.reserveAssistant.mockReset()
    electronMocks.presentAssistant.mockReset()
    fonts.list.mockReset().mockResolvedValue([])
  })

  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('accepts only validated close decisions from the trusted renderer', async () => {
    vi.useFakeTimers()
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.appCloseReady)!
    const response = { requestId: 2, approved: false }
    await handler(trustedEvent(), response)
    expect(electronMocks.respondToClose).not.toHaveBeenCalled()
    await vi.runAllTimersAsync()
    expect(electronMocks.respondToClose).toHaveBeenCalledExactlyOnceWith(response)
    for (const value of [undefined, { approved: true }, { requestId: 0, approved: true }, { requestId: 2, approved: 'yes' }, { ...response, ignored: true }]) {
      await expect(handler(trustedEvent(), value)).rejects.toThrow('[INVALID_INPUT]')
    }
    await expect(handler({ sender: { id: 99 }, senderFrame: null }, response)).rejects.toThrow('[UNTRUSTED_SENDER]')
    await vi.runAllTimersAsync()
    expect(electronMocks.respondToClose).toHaveBeenCalledOnce()
  })

  it('validates fullscreen and assistant window requests at the trusted main frame', async () => {
    const token = randomUUID()
    electronMocks.reserveAssistant.mockReturnValue(token)
    register({ isBusy: () => false, importPaths: vi.fn(), cancel: vi.fn() })
    const setFullscreen = electronMocks.handlers.get(IPC_CHANNELS.windowSetFullscreen)!
    const reserve = electronMocks.handlers.get(IPC_CHANNELS.assistantWindowReserve)!
    const present = electronMocks.handlers.get(IPC_CHANNELS.assistantWindowPresent)!
    const subframe = { ...trustedEvent() as object, senderFrame: { url: 'llm-reader://app/index.html' } }
    for (const handler of [setFullscreen, reserve, present]) {
      await expect(handler(subframe)).rejects.toThrow('[UNTRUSTED_SENDER]')
      await expect(handler({ sender: { id: 99 } })).rejects.toThrow('[UNTRUSTED_SENDER]')
    }
    await expect(setFullscreen(trustedEvent(), 'true')).rejects.toThrow('[INVALID_INPUT]')
    await expect(setFullscreen(trustedEvent(), true, false)).rejects.toThrow('[INVALID_INPUT]')
    await expect(reserve(trustedEvent(), { url: 'about:blank' })).rejects.toThrow('[INVALID_INPUT]')
    await expect(present(trustedEvent(), { token, mode: 'focused', url: 'https://example.test' })).rejects.toThrow('[INVALID_INPUT]')
    await expect(present(trustedEvent(), { token: 'forged', mode: 'hidden' })).rejects.toThrow('[INVALID_INPUT]')
    await expect(present(trustedEvent(), { token, mode: 'close' })).rejects.toThrow('[INVALID_INPUT]')
    expect(electronMocks.setFullscreen).not.toHaveBeenCalled()
    expect(electronMocks.reserveAssistant).not.toHaveBeenCalled()
    expect(electronMocks.presentAssistant).not.toHaveBeenCalled()

    await expect(electronMocks.handlers.get(IPC_CHANNELS.windowIsFullscreen)!(trustedEvent())).resolves.toBe(true)
    await setFullscreen(trustedEvent(), false)
    await expect(reserve(trustedEvent())).resolves.toBe(token)
    await present(trustedEvent(), { token, mode: 'inactive' })
    expect(electronMocks.setFullscreen).toHaveBeenCalledExactlyOnceWith(false)
    expect(electronMocks.reserveAssistant).toHaveBeenCalledOnce()
    expect(electronMocks.presentAssistant).toHaveBeenCalledExactlyOnceWith({ token, mode: 'inactive' })
  })

  it.each([
    { windowsStore: true, distribution: 'store' },
    { windowsStore: undefined, distribution: 'standalone' }
  ])('reports version and $distribution distribution to the trusted renderer', async ({ windowsStore, distribution }) => {
    vi.stubGlobal('process', Object.create(process, { windowsStore: { value: windowsStore } }))
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.appInfo)!
    await expect(handler({ sender: { id: 99 } })).rejects.toThrow('[UNTRUSTED_SENDER]')
    await expect(handler(trustedEvent())).resolves.toEqual({ version: '0.3.0', distribution })
    expect([...electronMocks.handlers.keys()].some((channel) => channel.startsWith('app:update-'))).toBe(false)
  })

  it('opens the fixed AI content report page without forwarding app data', async () => {
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined })
    electronMocks.openExternal.mockReset().mockResolvedValue(undefined)
    const handler = electronMocks.handlers.get(IPC_CHANNELS.appReportAiContent)!
    await expect(handler({ sender: { id: 99 } })).rejects.toThrow('[UNTRUSTED_SENDER]')
    await expect(handler(trustedEvent(), 'https://other.example')).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent())).resolves.toBeUndefined()
    expect(electronMocks.openExternal).toHaveBeenCalledExactlyOnceWith('https://github.com/maaoding/llm-reader/issues/new')
  })

  it('validates conversation copy independently of OCR and rejects forged senders', async () => {
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.conversationMarkdownCopy)!
    await handler(trustedEvent(), 'x'.repeat(CONVERSATION_COPY_MAX_LENGTH))
    expect(electronMocks.writeText).toHaveBeenCalledOnce()
    await expect(handler(trustedEvent(), 'x'.repeat(CONVERSATION_COPY_MAX_LENGTH + 1))).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent(), 'before\0after')).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent(), { markdown: 'forged' })).rejects.toThrow('[INVALID_INPUT]')
    const frame = { url: 'llm-reader://app/index.html' }
    await expect(handler({ sender: { id: 99, mainFrame: frame }, senderFrame: frame }, 'forged')).rejects.toThrow('UNTRUSTED_SENDER')
    await expect(handler({ ...trustedEvent() as object, senderFrame: { url: 'llm-reader://app/book.html' } }, 'forged')).rejects.toThrow('UNTRUSTED_SENDER')
    expect(electronMocks.writeText).toHaveBeenCalledOnce()
  })

  it('exports only validated Markdown to a native-dialog destination and treats cancellation neutrally', async () => {
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.conversationMarkdownExport)!
    const input = { title: '当前会话', markdown: 'x'.repeat(CONVERSATION_EXPORT_MAX_LENGTH) }
    await expect(handler(trustedEvent(), input)).resolves.toEqual({ canceled: true })
    expect(conversationFile.write).not.toHaveBeenCalled()
    electronMocks.showSaveDialog.mockResolvedValue({ canceled: false, filePath: 'C:/chosen/conversation.md' })
    await expect(handler(trustedEvent(), input)).resolves.toEqual({ canceled: false, fileName: 'conversation.md' })
    expect(conversationFile.write).toHaveBeenCalledExactlyOnceWith('C:/chosen/conversation.md', input.markdown)
    const dialogs = electronMocks.showSaveDialog.mock.calls.length
    await expect(handler(trustedEvent(), { ...input, markdown: 'x'.repeat(CONVERSATION_EXPORT_MAX_LENGTH + 1) })).rejects.toThrow('INVALID_INPUT')
    await expect(handler(trustedEvent(), { ...input, filePath: 'C:/forged.md' })).rejects.toThrow('INVALID_INPUT')
    await expect(handler({ sender: { id: 99 } }, input)).rejects.toThrow('UNTRUSTED_SENDER')
    await expect(handler({ ...trustedEvent() as object, senderFrame: { url: 'llm-reader://app/book.html' } }, input)).rejects.toThrow('UNTRUSTED_SENDER')
    expect(electronMocks.showSaveDialog).toHaveBeenCalledTimes(dialogs)
    conversationFile.write.mockRejectedValueOnce(new Error('private-path-and-content'))
    await expect(handler(trustedEvent(), { title: 'small', markdown: '# 保留' })).rejects.not.toThrow('private-path-and-content')
  })

  it('writes bounded text to the clipboard only from the trusted main frame', async () => {
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.clipboardWriteText)!
    const text = '# 原文\n\n**逐字复制**'
    await handler(trustedEvent(), text)
    expect(electronMocks.writeText).toHaveBeenCalledWith(text)
    await expect(handler(trustedEvent(), 'x'.repeat(40_001))).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent(), { text })).rejects.toThrow('[INVALID_INPUT]')
    const frame = { url: 'llm-reader://app/index.html' }
    await expect(handler({ sender: { id: 99, mainFrame: frame }, senderFrame: frame }, text)).rejects.toThrow('[UNTRUSTED_SENDER]')
    const childFrame = { url: 'llm-reader://app/book.html' }
    await expect(handler({ ...trustedEvent() as object, senderFrame: childFrame }, text)).rejects.toThrow('[UNTRUSTED_SENDER]')
    expect(electronMocks.writeText).toHaveBeenCalledTimes(1)
  })

  it('opens the native picker with multi-selection and forwards the ordered paths', async () => {
    const paths = ['C:\\books\\first.epub', 'C:\\books\\second.txt']
    const batch = { total: 2, processed: 2, imported: 2, duplicates: 0, failed: 0, skipped: 0, canceled: false, items: [] }
    const bookImporter = {
      isBusy: vi.fn(() => false),
      importPaths: vi.fn(async () => batch),
      cancel: vi.fn()
    }
    electronMocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: paths })
    register(bookImporter)

    await expect(electronMocks.handlers.get(IPC_CHANNELS.booksImport)?.(trustedEvent())).resolves.toEqual(batch)

    expect(electronMocks.showOpenDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ properties: ['openFile', 'multiSelections'] })
    )
    expect(bookImporter.importPaths).toHaveBeenCalledWith(paths)
  })

  it('rejects empty or forged dropped-path invocations before import', async () => {
    const bookImporter = {
      isBusy: vi.fn(() => false),
      importPaths: vi.fn(async () => null),
      cancel: vi.fn()
    }
    register(bookImporter)
    const handler = electronMocks.handlers.get(IPC_CHANNELS.booksImportDropped)

    await expect(handler?.(trustedEvent(), [])).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler?.(trustedEvent(), [''])).rejects.toThrow('[INVALID_INPUT]')

    const forgedFrame = { url: 'llm-reader://app/index.html' }
    const forgedEvent = { sender: { id: 99, mainFrame: forgedFrame }, senderFrame: forgedFrame }
    await expect(handler?.(forgedEvent, ['C:\\books\\forged.epub'])).rejects.toThrow('[UNTRUSTED_SENDER]')
    expect(bookImporter.importPaths).not.toHaveBeenCalled()
  })

  it('reports the batch-size limit before parsing oversized imports', async () => {
    const oversized = Array.from({ length: 301 }, (_, index) => `C:\\books\\book-${index}.epub`)
    const bookImporter = {
      isBusy: vi.fn(() => false),
      importPaths: vi.fn(async () => null),
      cancel: vi.fn()
    }
    register(bookImporter)

    electronMocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: oversized })
    const picker = electronMocks.handlers.get(IPC_CHANNELS.booksImport)
    await expect(picker?.(trustedEvent())).rejects.toThrow('[IMPORT_BATCH_TOO_LARGE]')

    const dropped = electronMocks.handlers.get(IPC_CHANNELS.booksImportDropped)
    await expect(dropped?.(trustedEvent(), oversized)).rejects.toThrow('[IMPORT_BATCH_TOO_LARGE]')

    expect(bookImporter.importPaths).not.toHaveBeenCalled()
  })

  it('forwards cancel only from the trusted renderer', async () => {
    const bookImporter = {
      isBusy: vi.fn(() => true),
      importPaths: vi.fn(async () => null),
      cancel: vi.fn()
    }
    register(bookImporter)
    const handler = electronMocks.handlers.get(IPC_CHANNELS.booksImportCancel)

    await expect(handler?.(trustedEvent())).resolves.toBeUndefined()
    expect(bookImporter.cancel).toHaveBeenCalledOnce()
  })

  it('accepts visual requests only for an existing PDF book after validating the image and rectangle', async () => {
    const bookId = randomUUID()
    const bounds = { pageNumber: 1, left: 0.1, top: 0.2, right: 0.7, bottom: 0.8 }
    const request = { requestId: randomUUID(), conversationId: randomUUID(), scope: 'visual', action: 'ask',
      question: '这里是什么？', history: [], imageDataUrl: 'data:image/jpeg;base64,/9j/2Q==',
      selection: { kind: 'pdf-image-region', bookId, ...bounds, anchor: pdfImageRegionAnchor(bounds) } }
    const start = vi.fn()
    const listBooks = vi.fn(() => [{ id: bookId, format: 'txt' }])
    register({ isBusy: () => false, importPaths: async () => null, cancel: () => undefined },
      { library: { listBooks }, llm: { start } })
    const handler = electronMocks.handlers.get(IPC_CHANNELS.llmStart)!
    await expect(handler(trustedEvent(), request)).rejects.toThrow('[BOOK_NOT_FOUND]')
    expect(start).not.toHaveBeenCalled()
    listBooks.mockReturnValue([{ id: bookId, format: 'pdf' }])
    await expect(handler(trustedEvent(), { ...request, imageDataUrl: 'data:text/plain;base64,QQ==' })).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent(), { ...request, selection: { ...request.selection, right: 1.2 } })).rejects.toThrow('[INVALID_INPUT]')
    await expect(handler(trustedEvent(), request)).resolves.toBeUndefined()
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ scope: 'visual', imageDataUrl: request.imageDataUrl }), expect.any(Function))
  })
})
