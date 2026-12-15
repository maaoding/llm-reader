import type { BookFormat, SelectionContext, TextReadingMode } from '@shared/contracts'
import { looksLikeMarkdown, markdownAnchor, renderMarkdownDocument, type MarkdownParagraph } from './markdown-document'
import { copy } from '@shared/copy'
import { buildBoundedPassages, codePointLength } from './context'
import {
  cssFontFamily,
  fontFamilyStack,
  normalizeReadingPreferences,
  READING_CONTENT_WIDTH_PIXELS,
  READING_PAPER_THEME_TOKENS,
  READING_PARAGRAPH_SPACING_EM,
  readingPreferencesEqual
} from './reading-preferences'
import {
  literalSearchExpression,
  normalizeReaderSearchQuery,
  searchExcerpt,
  yieldSearchWork
} from './search'
import type {
  ReadingPreferences,
  ReaderAdapter,
  ReaderCallbacks,
  ReaderDocumentInfo,
  ReaderHighlightAnchor,
  ReaderRelocation,
  ReaderRelocationReason,
  ReaderSearchResult,
  ReaderTitleCopy,
  ReaderTocItem
} from './types'
import {
  DEFAULT_READING_PREFERENCES,
  readerRelocationTitle,
  readerSelectionBackground,
  readerTitle,
  READER_SEARCH_RESULT_LIMIT
} from './types'

const PERSISTENT_HIGHLIGHT_NAME = 'llm-reader-persistent'
const PERSISTENT_HIGHLIGHT_FALLBACK_CLASS = 'llm-reader-persistent-fallback'

const TXT_ANCHOR_PATTERN = /^txt:(\d+):(\d+)$/u
const TEXT_BLOCK_PATTERN = /[^\n]+(?:\n(?![\t ]*\n)[^\n]*)*/gu
const HEADING_PATTERNS = [
  /^#{1,6}\s+\S/u,
  /^第.{1,12}[章节部篇卷](?:\s|$)/u,
  /^(?:chapter|part)\s+(?:\d+|[ivxlcdm]+)(?:\s|[.:：-]|$)/iu,
  /^[一二三四五六七八九十百]+[、.．]\s*\S/u
]
const GENERIC_FRONT_MATTER_TITLE_PATTERNS = [
  /^图书在版编目(?:\s*\(\s*CIP\s*\))?\s*数据$/iu,
  /^(?:版权(?:信息|声明|页)?|内容简介|作者简介|出版说明|序言|前言|目录|目次)$/u
]
const TOC_LIKE_HEADING_GAP = 256
const TOC_LIKE_HEADING_RUN_MINIMUM = 4
// Only reserve space for books well beyond one screen. Markdown tables
// may have many mapped cells without a corresponding number of lines.
const LONG_PLAIN_TEXT_BLOCKS = 256
const SEARCH_SLICE_MS = 4
const DEFAULT_TXT_PAGE_MARGIN_BLOCK = '48px'
const DEFAULT_TXT_PAGE_MARGIN_INLINE = 'clamp(28px, 6vw, 72px)'
const TXT_BOTTOM_READING_TAIL = '35vh'

interface TextAnchor {
  start: number
  end: number
}

interface TextChapter {
  title: string | ReaderTitleCopy
  start: number
  paragraphIndexes: number[]
}

interface TextParagraph {
  index: number
  text: string
  start: number
  end: number
  chapterIndex: number
  element: HTMLElement
  markdown?: MarkdownParagraph
}

interface ParsedTextParagraph {
  index: number
  text: string
  start: number
  end: number
  heading: boolean
  label?: string
  level?: number
}

function isHeading(text: string, length: number): boolean {
  if (text.includes('\n') || length > 120) {
    return false
  }
  return HEADING_PATTERNS.some((pattern) => pattern.test(text))
}

function cleanHeading(text: string): string {
  return text.replace(/^#{1,6}\s+/u, '').trim()
}

function normalizedHeading(text: string): string {
  return cleanHeading(text).normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase()
}

function navigationalHeadingIndexes(paragraphs: ParsedTextParagraph[]): Set<number> {
  const headings = paragraphs.filter((paragraph) => paragraph.heading)
  if (headings.length < TOC_LIKE_HEADING_RUN_MINIMUM) {
    return new Set(headings.map((heading) => heading.index))
  }

  const denseRuns: ParsedTextParagraph[][] = []
  let run: ParsedTextParagraph[] = [headings[0]]
  for (const heading of headings.slice(1)) {
    const previous = run[run.length - 1]
    if (heading.start - previous.start <= TOC_LIKE_HEADING_GAP) {
      run.push(heading)
      continue
    }
    if (run.length >= TOC_LIKE_HEADING_RUN_MINIMUM) denseRuns.push(run)
    run = [heading]
  }
  if (run.length >= TOC_LIKE_HEADING_RUN_MINIMUM) denseRuns.push(run)

  const denseHeadingIndexes = new Set<number>()
  for (const denseRun of denseRuns) {
    denseRun.forEach((heading) => denseHeadingIndexes.add(heading.index))
  }
  if (!denseHeadingIndexes.size) return new Set(headings.map((heading) => heading.index))

  const documentEnd = paragraphs[paragraphs.length - 1]?.end ?? 0
  const indexed = headings.map((heading, index) => {
    const nextStart = headings[index + 1]?.start ?? documentEnd
    return { heading, label: normalizedHeading(heading.text), span: Math.max(0, nextStart - heading.start) }
  })
  interface LabelSpan { label: string; span: number; prefixSpan: number; descendantSpan: number; matchSpan: number }
  const labels = new Map<string, LabelSpan>()
  for (const { label, span } of indexed) {
    const record = labels.get(label)
    if (record) { record.span = Math.max(record.span, span); record.descendantSpan = record.span }
    else labels.set(label, { label, span, prefixSpan: 0, descendantSpan: span, matchSpan: span })
  }

  // UTF-16 lexical order keeps descendants together. Index only actual labels,
  // not every character prefix, and normalize each heading just once.
  const stack: LabelSpan[] = []
  const finish = (): void => {
    const record = stack.pop()!
    if (record.label.length < 4) return // Short labels match exact duplicates only.
    record.matchSpan = Math.max(record.matchSpan, record.descendantSpan)
    const parent = stack.at(-1)
    if (parent && parent.label.length >= 4) parent.descendantSpan = Math.max(parent.descendantSpan, record.descendantSpan)
  }
  for (const record of [...labels.values()].sort((a, b) => a.label < b.label ? -1 : a.label > b.label ? 1 : 0)) {
    while (stack.length && !record.label.startsWith(stack[stack.length - 1].label)) finish()
    record.prefixSpan = record.label.length >= 4 ? Math.max(record.span, stack.at(-1)?.prefixSpan ?? 0) : 0
    record.matchSpan = Math.max(record.span, record.prefixSpan)
    stack.push(record)
  }
  while (stack.length) finish()
  const retained = indexed.filter(({ heading, label, span }) =>
    !denseHeadingIndexes.has(heading.index) || labels.get(label)!.matchSpan <= span
  ).map(({ heading }) => heading)
  const selected = retained.length > 0 ? retained : headings
  return new Set(selected.map((heading) => heading.index))
}

function parseTextParagraphs(text: string): ParsedTextParagraph[] {
  const paragraphs: ParsedTextParagraph[] = []
  let utf16Cursor = 0, codePointCursor = 0

  for (const match of text.matchAll(TEXT_BLOCK_PATTERN)) {
    const raw = match[0]
    const trimmed = raw.trim()
    if (trimmed.length === 0 || match.index === undefined) {
      continue
    }

    const localStart = raw.indexOf(trimmed)
    const utf16Start = match.index + localStart
    const utf16End = utf16Start + trimmed.length
    // Matches are ordered and disjoint, so count each source span only once.
    const start = codePointCursor + codePointLength(text.slice(utf16Cursor, utf16Start))
    const end = start + codePointLength(trimmed)
    paragraphs.push({
      index: paragraphs.length,
      text: trimmed,
      start,
      end,
      heading: isHeading(trimmed, end - start)
    })
    utf16Cursor = utf16End
    codePointCursor = end
  }

  return paragraphs
}

function parseTextAnchor(anchor: string, maximum: number): TextAnchor | null {
  const match = TXT_ANCHOR_PATTERN.exec(anchor)
  if (!match) {
    return null
  }

  const start = Number(match[1])
  const end = Number(match[2])
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || end > maximum) {
    return null
  }
  return { start, end }
}

function makeTextAnchor(start: number, end = start): string {
  return `txt:${start}:${end}`
}

function decodeUtf8(bytes: Uint8Array): string {
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  return decoded.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n')
}

function titleFromParagraphs(paragraphs: ParsedTextParagraph[]): string {
  const first = paragraphs[0]?.text ?? ''
  if (!first.includes('\n') && codePointLength(first) <= 100) {
    const candidate = cleanHeading(first)
    const normalized = candidate.normalize('NFKC').replace(/\s+/gu, ' ').trim()
    if (!GENERIC_FRONT_MATTER_TITLE_PATTERNS.some((pattern) => pattern.test(normalized))) {
      return candidate
    }
  }
  return ''
}

export class TextReaderAdapter implements ReaderAdapter {
  readonly format: BookFormat = 'txt'

  private readonly host: HTMLElement
  private readonly callbacks: ReaderCallbacks
  private readonly document: Document
  private readonly originalOverflowY: string
  private readonly originalPosition: string
  private root: HTMLElement | null = null
  private text = ''
  private textMode: TextReadingMode = 'auto'
  private lastTextLocator: string | null = null
  private changingTextMode = false
  private textLength = 0
  private paragraphs: TextParagraph[] = []
  private chapters: TextChapter[] = []
  private selection: SelectionContext | null = null
  private temporaryHighlightElements: HTMLElement[] = []
  private temporaryHighlightRegistry: { delete(name: string): void; set(name: string, value: unknown): void } | null = null
  private persistentHighlightAnchors: ReaderHighlightAnchor[] = []
  private persistentHighlightElements: HTMLElement[] = []
  private persistentHighlightRegistry: { delete(name: string): void; set(name: string, value: unknown): void } | null = null
  private relocationFrame: number | null = null
  private programmaticScroll = false
  private programmaticReleaseTimer: ReturnType<typeof setTimeout> | null = null
  private preferences: ReadingPreferences = { ...DEFAULT_READING_PREFERENCES }
  private highlightStyleElement: HTMLStyleElement | null = null
  private searchRevision = 0
  private searchQueue: Promise<void> = Promise.resolve()

  constructor(host: HTMLElement, callbacks: ReaderCallbacks) {
    this.host = host
    this.callbacks = callbacks
    this.document = host.ownerDocument
    this.originalOverflowY = host.style.overflowY
    this.originalPosition = host.style.position
  }

  async open(bytes: Uint8Array, lastLocator?: string | null): Promise<ReaderDocumentInfo> {
    const nextText = decodeUtf8(bytes)
    let markdown: ReturnType<typeof renderMarkdownDocument> | null = null
    if (this.textMode === 'markdown' || this.textMode === 'auto' && looksLikeMarkdown(nextText)) {
      try { markdown = renderMarkdownDocument(nextText, this.document) }
      catch { this.callbacks.onNotice?.({ message: copy('reader.markdownFallback'), tone: 'info' }) }
    }
    this.resetDocument()
    this.text = nextText
    this.textLength = codePointLength(this.text)
    const originalParagraphs = parseTextParagraphs(this.text)
    const parsedParagraphs: ParsedTextParagraph[] = markdown?.paragraphs ?? originalParagraphs
    if (parsedParagraphs.length === 0) {
      throw new Error(copy('reader.txtEmpty'))
    }

    this.host.style.overflowY = 'auto'
    if (this.document.defaultView?.getComputedStyle(this.host).position === 'static') {
      this.host.style.position = 'relative'
    }

    const root = this.document.createElement('article')
    root.className = 'reader-document reader-document--txt'
    root.dataset.textRendering = markdown ? 'markdown' : 'plain'
    if (!markdown && parsedParagraphs.length >= LONG_PLAIN_TEXT_BLOCKS) root.dataset.longText = 'true'
    root.tabIndex = 0
    root.style.boxSizing = 'border-box'
    root.style.margin = '0 auto'
    root.style.maxWidth = '760px'
    root.style.minHeight = '100%'
    root.style.paddingTop = DEFAULT_TXT_PAGE_MARGIN_BLOCK
    root.style.paddingBottom = TXT_BOTTOM_READING_TAIL
    root.style.paddingLeft = DEFAULT_TXT_PAGE_MARGIN_INLINE
    root.style.paddingRight = DEFAULT_TXT_PAGE_MARGIN_INLINE
    root.style.whiteSpace = markdown ? 'normal' : 'pre-wrap'
    root.style.overflowWrap = 'break-word'
    root.style.lineHeight = '1.82'

    const style = this.document.createElement('style')
    style.textContent = this.highlightStylesCss()
    this.highlightStyleElement = style
    root.append(style)

    const chapterHeadingIndexes = markdown ? new Set(parsedParagraphs.filter((item) => item.heading).map((item) => item.index)) : navigationalHeadingIndexes(parsedParagraphs)
    this.chapters = this.buildChapters(parsedParagraphs, chapterHeadingIndexes)
    if (markdown) root.append(markdown.fragment)
    let chapterIndex = 0
    this.paragraphs = parsedParagraphs.map((paragraph) => {
      if (this.chapters[chapterIndex + 1]?.paragraphIndexes[0] === paragraph.index) chapterIndex++
      const isChapterHeading = chapterHeadingIndexes.has(paragraph.index)
      const mapped = markdown?.paragraphs[paragraph.index]
      const element = mapped?.element ?? this.document.createElement(isChapterHeading ? 'h2' : 'p')
      if (!mapped) element.textContent = paragraph.text
      element.dataset.readerParagraph = String(paragraph.index)
      element.dataset.readerStart = String(paragraph.start)
      element.dataset.readerEnd = String(paragraph.end)
      element.style.scrollMarginTop = '32px'
      if (!mapped && isChapterHeading) {
        element.style.margin = paragraph.index === 0 ? '0 0 1.2em' : '2.4em 0 1.2em'
      } else if (!mapped) {
        element.style.margin = '0 0 1.35em'
      }
      if (!mapped) root.append(element)

      return {
        ...paragraph,
        chapterIndex,
        element,
        ...(mapped ? { markdown: mapped } : {})
      }
    })

    this.root = root
    this.applyPreferences()
    this.host.replaceChildren(root)
    this.applyPersistentHighlights()
    this.bindUserScrollInput()
    this.document.addEventListener('selectionchange', this.handleSelectionChange)
    this.host.addEventListener('scroll', this.handleScroll, { passive: true })

    const toc: ReaderTocItem[] = this.chapters
      .filter((chapter) => this.chapters.length === 1 || typeof chapter.title === 'string' || chapter.title.key !== 'reader.txtOpening')
      .map((chapter, index) => ({
        id: `txt-toc-${index + 1}`,
        label: readerTitle(chapter.title),
        ...(typeof chapter.title === 'string' ? {} : { labelCopy: chapter.title }),
        href: makeTextAnchor(chapter.start),
        depth: markdown ? Math.max(0, (parsedParagraphs[chapter.paragraphIndexes[0]]?.level ?? 1) - 1) : 0
      }))

    this.programmaticScroll = true
    if (lastLocator && parseTextAnchor(lastLocator, this.textLength)) {
      await this.goToWithReason(lastLocator, 'restore')
    } else {
      this.emitRelocation({
        locator: makeTextAnchor(0),
        progress: 0,
        chapterProgress: this.chapterProgressAt(0),
        ...this.relocationTitle(0),
        chapterHref: this.chapters[0] ? makeTextAnchor(this.chapters[0].start) : null,
        reason: 'restore'
      })
      this.scheduleProgrammaticScrollRelease()
    }

    return {
      metadata: { title: titleFromParagraphs(originalParagraphs), author: null },
      toc,
      textRendering: markdown ? 'markdown' : 'plain'
    }
  }

  async setTextMode(mode: TextReadingMode): Promise<ReaderDocumentInfo | undefined> {
    if (mode !== 'auto' && mode !== 'plain' && mode !== 'markdown') return undefined
    if (mode === this.textMode) return undefined
    this.textMode = mode
    if (!this.root) return undefined
    const saved = this.persistentHighlightAnchors.slice()
    this.changingTextMode = true
    try {
      const info = await this.open(new TextEncoder().encode(this.text), this.lastTextLocator)
      await this.setHighlights(saved)
      return info
    } finally { this.changingTextMode = false }
  }

  destroy(): void {
    this.resetDocument()
    this.host.style.overflowY = this.originalOverflowY
    this.host.style.position = this.originalPosition
  }

  search(query: string, signal?: AbortSignal): Promise<ReadonlyArray<ReaderSearchResult>> {
    if (signal?.aborted) return Promise.resolve([])
    const normalized = normalizeReaderSearchQuery(query)
    if (!normalized) {
      return Promise.reject(new Error(copy('reader.searchInvalid')))
    }
    const revision = ++this.searchRevision
    const isCurrent = () => revision === this.searchRevision && !signal?.aborted
    const run = () => this.searchDocument(normalized, isCurrent)
    const result = this.searchQueue.then(run, run)
    this.searchQueue = result.then(() => undefined, () => undefined)
    return result
  }

  private async searchDocument(
    query: string,
    isCurrent: () => boolean
  ): Promise<ReadonlyArray<ReaderSearchResult>> {
    if (!isCurrent()) return []
    const results: ReaderSearchResult[] = []
    const expression = literalSearchExpression(query)
    // Give Cancel an early turn. After that, check the time in batches so
    // Chromium's nested timer delay doesn't accumulate on short paragraphs.
    let deadline = 0
    for (let paragraphIndex = 0; paragraphIndex < this.paragraphs.length; paragraphIndex += 1) {
      const paragraph = this.paragraphs[paragraphIndex]
      const searchText = paragraph.markdown?.visibleText ?? paragraph.text
      expression.lastIndex = 0
      let previousUtf16 = 0
      let previousCodePoints = 0
      let match = expression.exec(searchText)
      while (match) {
        const endUtf16 = match.index + match[0].length
        let anchor: string
        if (paragraph.markdown) {
          // Markdown already maps visible UTF-16 positions directly to original source anchors.
          anchor = markdownAnchor(paragraph.markdown, match.index, endUtf16)
        } else {
          const localStart = previousCodePoints + codePointLength(searchText.slice(previousUtf16, match.index))
          const localEnd = localStart + codePointLength(match[0])
          anchor = makeTextAnchor(paragraph.start + localStart, paragraph.start + localEnd)
          previousUtf16 = endUtf16
          previousCodePoints = localEnd
        }
        results.push({
          anchor,
          excerpt: searchExcerpt(searchText, match.index, endUtf16),
          ...this.relocationTitle(paragraph.chapterIndex)
        })
        if (results.length >= READER_SEARCH_RESULT_LIMIT) return results
        match = expression.exec(searchText)
      }
      if (paragraphIndex > 0 && paragraphIndex % 120 === 0 && performance.now() >= deadline) {
        await yieldSearchWork()
        if (!isCurrent()) return []
        deadline = performance.now() + SEARCH_SLICE_MS
      }
    }
    return results
  }

  async goTo(anchor: string): Promise<void> {
    await this.goToWithReason(anchor, 'navigation')
  }

  private async goToWithReason(anchor: string, reason: ReaderRelocationReason): Promise<void> {
    const parsed = parseTextAnchor(anchor, this.textLength)
    if (!parsed) {
      throw new Error(copy('reader.txtInvalidAnchor'))
    }

    const paragraph = this.findParagraphAt(parsed.start)
    if (!paragraph) {
      throw new Error(copy('reader.txtAnchorOutside'))
    }

    this.programmaticScroll = true
    // Separate hits in a long paragraph must reveal their own lines. Move only
    // the reading surface and keep this scroll out of the natural position.
    const hit = parsed.end > parsed.start ? this.rangeForAnchor(anchor)?.getClientRects?.()[0] : undefined
    if (hit?.height) {
      const viewport = this.host.getBoundingClientRect()
      this.host.scrollTop += hit.top - viewport.top - Math.round(viewport.height / 3)
    } else if (typeof paragraph.element.scrollIntoView === 'function') {
      paragraph.element.scrollIntoView({ behavior: 'auto', block: 'start' })
    } else {
      this.host.scrollTop = paragraph.element.offsetTop
    }

    this.emitRelocation({
      locator: makeTextAnchor(parsed.start),
      progress: this.textLength === 0 ? 0 : parsed.start / this.textLength,
      chapterProgress: this.chapterProgressAt(parsed.start),
      ...this.relocationTitle(paragraph.chapterIndex),
      chapterHref: makeTextAnchor(this.chapters[paragraph.chapterIndex]?.start ?? paragraph.start),
      reason
    })
    this.scheduleProgrammaticScrollRelease()
  }

  getSelection(): SelectionContext | null {
    return this.selection
  }

  clearSelection(): void {
    this.document.defaultView?.getSelection()?.removeAllRanges()
    this.setSelection(null)
  }

  async selectAnchor(anchor: string): Promise<boolean> {
    const range = this.rangeForAnchor(anchor)
    if (!range) {
      throw new Error(copy('reader.txtInvalidHighlight'))
    }
    const hostRect = this.host.getBoundingClientRect()
    const visible = Array.from(range.getClientRects()).some((rect) => (
      rect.bottom > hostRect.top && rect.top < hostRect.bottom && rect.right > hostRect.left && rect.left < hostRect.right
    ))
    if (!visible) return false
    const nativeSelection = this.document.defaultView?.getSelection()
    if (!nativeSelection) return false
    nativeSelection.removeAllRanges()
    nativeSelection.addRange(range)
    this.handleSelectionChange()
    return true
  }

  async highlight(anchor: string): Promise<void> {
    const range = this.rangeForAnchor(anchor)
    if (!range) {
      throw new Error(copy('reader.txtInvalidHighlight'))
    }

    this.clearTemporaryHighlight()
    const view = this.document.defaultView as
      | (Window & { Highlight?: new (...ranges: Range[]) => unknown })
      | null
    const cssWithHighlights = (view as unknown as {
      CSS?: { highlights?: { delete(name: string): void; set(name: string, value: unknown): void } }
    } | null)?.CSS
    if (view?.Highlight && cssWithHighlights?.highlights) {
      this.temporaryHighlightRegistry = cssWithHighlights.highlights
      this.temporaryHighlightRegistry.set('llm-reader-temporary', new view.Highlight(range))
      return
    }

    const rangeInfo = this.paragraphRangeForAnchor(anchor)
    if (!rangeInfo) return
    const { startParagraph, endParagraph } = rangeInfo
    this.temporaryHighlightElements = this.paragraphs
      .slice(startParagraph.index, endParagraph.index + 1)
      .map((paragraph) => paragraph.element)
    this.temporaryHighlightElements.forEach((element) =>
      element.classList.add('llm-reader-temporary-fallback')
    )
  }

  clearHighlight(): void {
    this.clearTemporaryHighlight()
  }

  async setHighlights(highlights: ReadonlyArray<ReaderHighlightAnchor>): Promise<void> {
    this.persistentHighlightAnchors = highlights.map((highlight) => ({ anchor: highlight.anchor }))
    this.applyPersistentHighlights()
  }

  async setPreferences(preferences: ReadingPreferences): Promise<void> {
    const normalized = normalizeReadingPreferences(preferences)
    if (readingPreferencesEqual(this.preferences, normalized)) {
      return
    }
    this.preferences = normalized
    this.applyPreferences()
  }

  private highlightStylesCss(): string {
    return `
      .reader-document ::selection { background: ${readerSelectionBackground(this.preferences.paperTheme)}; color: inherit; }
      ::highlight(llm-reader-temporary) { background: rgba(246, 190, 72, .36); }
      .llm-reader-temporary-fallback { background: rgba(246, 190, 72, .25); outline: 2px solid rgba(196, 130, 18, .45); }
      ::highlight(${PERSISTENT_HIGHLIGHT_NAME}) { background: rgba(126, 188, 148, .36); }
      .${PERSISTENT_HIGHLIGHT_FALLBACK_CLASS} { background: rgba(126, 188, 148, .30); outline: 1px solid rgba(61, 135, 91, .55); }
    `
  }

  private applyPreferences(): void {
    if (!this.root) {
      return
    }

    if (this.highlightStyleElement) {
      this.highlightStyleElement.textContent = this.highlightStylesCss()
    }

    if (this.preferences.fontScale === DEFAULT_READING_PREFERENCES.fontScale) {
      this.root.style.removeProperty('font-size')
    } else {
      this.root.style.fontSize = `${this.preferences.fontScale}%`
    }

    if (this.preferences.fontFamily === null) {
      this.root.style.removeProperty('font-family')
    } else {
      const stack = fontFamilyStack(this.preferences.fontFamily)
        .map(cssFontFamily)
        .join(', ')
      this.root.style.fontFamily = stack
    }

    this.root.style.maxWidth = this.preferences.contentWidth === 'original'
      ? '760px'
      : `${READING_CONTENT_WIDTH_PIXELS[this.preferences.contentWidth]}px`

    const paper = READING_PAPER_THEME_TOKENS[this.preferences.paperTheme]
    this.root.style.backgroundColor = paper.background
    this.root.style.color = paper.color
    this.root.style.colorScheme = paper.colorScheme

    this.root.style.paddingTop = DEFAULT_TXT_PAGE_MARGIN_BLOCK
    this.root.style.paddingBottom = TXT_BOTTOM_READING_TAIL
    this.root.style.paddingLeft = DEFAULT_TXT_PAGE_MARGIN_INLINE
    this.root.style.paddingRight = DEFAULT_TXT_PAGE_MARGIN_INLINE

    for (const paragraph of this.paragraphs) {
      if (paragraph.element.tagName !== 'P') {
        continue
      }
      if (this.preferences.lineHeight === 'original') {
        paragraph.element.style.removeProperty('line-height')
      } else {
        paragraph.element.style.lineHeight = this.preferences.lineHeight
      }
      if (this.preferences.indent === 'original') {
        paragraph.element.style.removeProperty('text-indent')
      } else {
        paragraph.element.style.textIndent = this.preferences.indent === 'none' ? '0' : '2em'
      }
      if (this.preferences.textAlign === 'original') {
        paragraph.element.style.removeProperty('text-align')
      } else {
        paragraph.element.style.textAlign = this.preferences.textAlign
      }
      paragraph.element.style.marginBottom = this.preferences.paragraphSpacing === 'original'
        ? '1.35em'
        : `${READING_PARAGRAPH_SPACING_EM[this.preferences.paragraphSpacing]}em`
    }
  }

  private readonly handleSelectionChange = (): void => {
    const nativeSelection = this.document.getSelection()
    if (!nativeSelection || nativeSelection.rangeCount === 0 || nativeSelection.isCollapsed) {
      this.setSelection(null)
      return
    }

    const range = nativeSelection.getRangeAt(0)
    if (!this.root?.contains(range.commonAncestorContainer)) {
      this.setSelection(null)
      return
    }

    const startParagraph = this.findParagraphForNode(range.startContainer)
    const endParagraph = this.findParagraphForNode(range.endContainer)
    if (!startParagraph || !endParagraph) {
      this.setSelection(null)
      return
    }

    const start = startParagraph.markdown ? startParagraph.markdown.sourceOffsetForPoint(range.startContainer, range.startOffset) : startParagraph.start + this.offsetWithinElement(
      startParagraph.element,
      range.startContainer,
      range.startOffset
    )
    const end = endParagraph.markdown ? endParagraph.markdown.sourceOffsetForPoint(range.endContainer, range.endOffset, true) : endParagraph.start + this.offsetWithinElement(
      endParagraph.element,
      range.endContainer,
      range.endOffset
    )
    if (end <= start) {
      this.setSelection(null)
      return
    }

    const quote = nativeSelection.toString().trim()
    if (quote.length === 0) {
      this.setSelection(null)
      return
    }

    const chapter = this.chapters[startParagraph.chapterIndex]
    const chapterStart = chapter.paragraphIndexes[0]
    const startBlock = startParagraph.index - chapterStart
    const endBlock = endParagraph.chapterIndex === startParagraph.chapterIndex ? endParagraph.index - chapterStart : startBlock
    const passages = buildBoundedPassages({
      length: chapter.paragraphIndexes.length,
      at: (index) => {
        const paragraph = this.paragraphs[chapter.paragraphIndexes[index]]
        return paragraph ? {
          id: `P${paragraph.index + 1}`,
          text: paragraph.text,
          codePointLength: paragraph.end - paragraph.start,
          anchorForSlice: (localStart, localEnd) =>
            makeTextAnchor(paragraph.start + localStart, paragraph.start + localEnd)
        } : undefined
      }
    }, {
      startBlock,
      startOffset: start - startParagraph.start,
      endBlock,
      endOffset: end - endParagraph.start
    })

    this.setSelection({
      bookId: this.callbacks.bookId,
      quote,
      anchor: makeTextAnchor(start, end),
      chapterTitle: readerTitle(chapter.title),
      passages
    })
  }

  private readonly handleScroll = (): void => {
    if (this.relocationFrame !== null) {
      return
    }
    const view = this.document.defaultView
    if (!view) {
      this.reportScrollPosition()
      return
    }
    this.relocationFrame = view.requestAnimationFrame(() => {
      this.relocationFrame = null
      this.reportScrollPosition()
    })
  }

  private reportScrollPosition(): void {
    if (this.programmaticScroll) {
      return
    }
    const hostTop = this.host.getBoundingClientRect().top
    const firstVisible = this.findOrderedParagraph((paragraph) => paragraph.element.getBoundingClientRect().bottom > hostTop + 8)
    if (!firstVisible) {
      return
    }
    const scrollable = Math.max(0, this.host.scrollHeight - this.host.clientHeight)
    const progress = scrollable === 0 ? firstVisible.start / this.textLength : this.host.scrollTop / scrollable
    const topEdge = hostTop + 8
    const paragraphRect = firstVisible.element.getBoundingClientRect()
    const visibleFraction = paragraphRect.height > 0
      ? Math.min(1, Math.max(0, (topEdge - paragraphRect.top) / paragraphRect.height))
      : 0
    this.emitRelocation({
      locator: makeTextAnchor(firstVisible.start),
      progress: Math.min(1, Math.max(0, progress)),
      chapterProgress: this.chapterProgressFor(firstVisible, visibleFraction),
      ...this.relocationTitle(firstVisible.chapterIndex),
      chapterHref: makeTextAnchor(this.chapters[firstVisible.chapterIndex]?.start ?? firstVisible.start),
      reason: 'natural'
    })
  }

  private readonly handleUserScrollInput = (): void => {
    this.cancelProgrammaticScrollRelease()
    this.programmaticScroll = false
  }

  private scheduleProgrammaticScrollRelease(): void {
    this.cancelProgrammaticScrollRelease()
    this.programmaticReleaseTimer = setTimeout(() => {
      this.programmaticReleaseTimer = null
      this.programmaticScroll = false
    }, 320)
  }

  private cancelProgrammaticScrollRelease(): void {
    if (this.programmaticReleaseTimer) {
      clearTimeout(this.programmaticReleaseTimer)
      this.programmaticReleaseTimer = null
    }
  }

  private bindUserScrollInput(): void {
    this.host.addEventListener('wheel', this.handleUserScrollInput, { passive: true })
    this.host.addEventListener('touchmove', this.handleUserScrollInput, { passive: true })
    this.host.addEventListener('pointerdown', this.handleUserScrollInput)
    this.host.addEventListener('keydown', this.handleUserScrollInput)
  }

  private unbindUserScrollInput(): void {
    this.host.removeEventListener('wheel', this.handleUserScrollInput)
    this.host.removeEventListener('touchmove', this.handleUserScrollInput)
    this.host.removeEventListener('pointerdown', this.handleUserScrollInput)
    this.host.removeEventListener('keydown', this.handleUserScrollInput)
  }

  private buildChapters(
    paragraphs: ParsedTextParagraph[],
    headingIndexes: Set<number>
  ): TextChapter[] {
    const hasHeadings = headingIndexes.size > 0
    if (!hasHeadings) {
      return [
        {
          title: { key: 'reader.txtFullText' },
          start: paragraphs[0].start,
          paragraphIndexes: paragraphs.map((paragraph) => paragraph.index)
        }
      ]
    }

    const chapters: TextChapter[] = []
    for (const paragraph of paragraphs) {
      const isChapterHeading = headingIndexes.has(paragraph.index)
      if (isChapterHeading || chapters.length === 0) {
        chapters.push({
          title: isChapterHeading ? paragraph.label ?? cleanHeading(paragraph.text) : { key: 'reader.txtOpening' },
          start: paragraph.start,
          paragraphIndexes: []
        })
      }
      chapters[chapters.length - 1].paragraphIndexes.push(paragraph.index)
    }
    return chapters
  }

  private findParagraphAt(offset: number): TextParagraph | undefined {
    return this.findOrderedParagraph((paragraph) => paragraph.end >= offset)
  }

  /** Source ranges and rendered bottoms follow reading order, including equal-bottom table cells.
   * Predicates stay true after the first match; positions past the end use the final paragraph. */
  private findOrderedParagraph(matches: (paragraph: TextParagraph) => boolean): TextParagraph | undefined {
    let low = 0, high = this.paragraphs.length
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2)
      if (matches(this.paragraphs[middle])) high = middle
      else low = middle + 1
    }
    return this.paragraphs[Math.min(low, this.paragraphs.length - 1)]
  }

  private findParagraphForNode(node: Node): TextParagraph | undefined {
    let element = node.nodeType === 1 ? node as Element : node.parentElement
    let match: TextParagraph | undefined
    while (element && element !== this.root) {
      const index = element.getAttribute('data-reader-paragraph')
      const paragraph = index === null ? undefined : this.paragraphs[Number(index)]
      // Nested Markdown blocks retain the earliest containing paragraph, as in reading order.
      if (paragraph?.element === element && (!match || paragraph.index < match.index)) match = paragraph
      element = element.parentElement
    }
    return match
  }

  private offsetWithinElement(element: HTMLElement, node: Node, offset: number): number {
    const range = this.document.createRange()
    range.selectNodeContents(element)
    try {
      range.setEnd(node, offset)
    } catch {
      return 0
    }
    return codePointLength(range.toString())
  }

  private codePointOffsetToUtf16(value: string, offset: number): number {
    let remaining = Math.trunc(offset) || 0
    if (remaining < 0) remaining = Math.max(0, codePointLength(value) + remaining)
    let utf16 = 0
    while (remaining-- > 0 && utf16 < value.length) utf16 += value.codePointAt(utf16)! > 0xffff ? 2 : 1
    return utf16
  }

  private chapterProgressFor(paragraph: TextParagraph, fraction = 0): number {
    const chapter = this.chapters[paragraph.chapterIndex]
    if (!chapter) return 0
    const lastParagraph = this.paragraphs[chapter.paragraphIndexes[chapter.paragraphIndexes.length - 1]]
    if (!lastParagraph) return 0
    const chapterEnd = lastParagraph.end
    const span = chapterEnd - chapter.start
    if (span <= 0) return 0
    const paragraphLength = Math.max(0, paragraph.end - paragraph.start)
    const localPosition = paragraph.start + paragraphLength * Math.min(1, Math.max(0, fraction))
    return Math.min(1, Math.max(0, (localPosition - chapter.start) / span))
  }

  private chapterProgressAt(offset: number): number {
    const paragraph = this.findParagraphAt(offset)
    if (!paragraph) return 0
    const paragraphLength = Math.max(1, paragraph.end - paragraph.start)
    const fraction = Math.min(1, Math.max(0, (offset - paragraph.start) / paragraphLength))
    return this.chapterProgressFor(paragraph, fraction)
  }

  private paragraphRangeForAnchor(anchor: string): { startParagraph: TextParagraph; endParagraph: TextParagraph } | null {
    const parsed = parseTextAnchor(anchor, this.textLength)
    if (!parsed || parsed.end <= parsed.start) return null
    const startParagraph = this.findParagraphAt(parsed.start)
    const endParagraph = this.findParagraphAt(Math.max(parsed.start, parsed.end - 1))
    if (!startParagraph || !endParagraph || parsed.end > endParagraph.end) return null
    return { startParagraph, endParagraph }
  }

  private rangeForAnchor(anchor: string): Range | null {
    const parsed = parseTextAnchor(anchor, this.textLength)
    if (!parsed || parsed.end <= parsed.start) return null
    const rangeInfo = this.paragraphRangeForAnchor(anchor)
    if (!rangeInfo) return null
    const { startParagraph, endParagraph } = rangeInfo
    if (startParagraph.markdown && endParagraph.markdown) {
      const start = startParagraph.markdown.point(parsed.start)
      const end = endParagraph.markdown.point(parsed.end, true)
      if (!start || !end) return null
      const range = this.document.createRange()
      range.setStart(start.node, start.offset); range.setEnd(end.node, end.offset)
      return range
    }
    const startTextNode = startParagraph.element.firstChild
    const endTextNode = endParagraph.element.firstChild
    if (!startTextNode || !endTextNode) return null

    const localStart = parsed.start - startParagraph.start
    const localEnd = parsed.end - endParagraph.start
    const range = this.document.createRange()
    range.setStart(startTextNode, this.codePointOffsetToUtf16(startParagraph.text, localStart))
    range.setEnd(endTextNode, this.codePointOffsetToUtf16(endParagraph.text, localEnd))
    return range
  }

  private applyPersistentHighlights(): void {
    this.clearPersistentHighlights()
    if (!this.root || this.persistentHighlightAnchors.length === 0) return

    const view = this.document.defaultView as
      | (Window & { Highlight?: new (...ranges: Range[]) => unknown })
      | null
    const cssWithHighlights = (view as unknown as {
      CSS?: { highlights?: { delete(name: string): void; set(name: string, value: unknown): void } }
    } | null)?.CSS
    const useNativeHighlights = Boolean(view?.Highlight && cssWithHighlights?.highlights)
    const ranges: Range[] = []
    const fallbackElements = new Set<HTMLElement>()
    for (const { anchor } of this.persistentHighlightAnchors) {
      const range = this.rangeForAnchor(anchor)
      if (!range) continue
      ranges.push(range)
      if (useNativeHighlights) continue
      const rangeInfo = this.paragraphRangeForAnchor(anchor)
      if (!rangeInfo) continue
      const { startParagraph, endParagraph } = rangeInfo
      this.paragraphs
        .slice(startParagraph.index, endParagraph.index + 1)
        .forEach((paragraph) => fallbackElements.add(paragraph.element))
    }

    if (view?.Highlight && cssWithHighlights?.highlights && ranges.length > 0) {
      this.persistentHighlightRegistry = cssWithHighlights.highlights
      this.persistentHighlightRegistry.set(
        PERSISTENT_HIGHLIGHT_NAME,
        new view.Highlight(...ranges)
      )
      return
    }

    this.persistentHighlightElements = Array.from(fallbackElements)
    this.persistentHighlightElements.forEach((element) =>
      element.classList.add(PERSISTENT_HIGHLIGHT_FALLBACK_CLASS)
    )
  }

  private clearPersistentHighlights(): void {
    this.persistentHighlightRegistry?.delete(PERSISTENT_HIGHLIGHT_NAME)
    this.persistentHighlightRegistry = null
    this.persistentHighlightElements.forEach((element) =>
      element.classList.remove(PERSISTENT_HIGHLIGHT_FALLBACK_CLASS)
    )
    this.persistentHighlightElements = []
  }

  private clearTemporaryHighlight(): void {
    this.temporaryHighlightRegistry?.delete('llm-reader-temporary')
    this.temporaryHighlightRegistry = null
    this.temporaryHighlightElements.forEach((element) =>
      element.classList.remove('llm-reader-temporary-fallback')
    )
    this.temporaryHighlightElements = []
  }

  private setSelection(selection: SelectionContext | null): void {
    this.selection = selection
    this.callbacks.onSelectionChanged?.(selection)
  }

  private relocationTitle(chapterIndex: number): Pick<ReaderRelocation, 'chapterTitle' | 'chapterTitleCopy'> {
    return readerRelocationTitle(this.chapters[chapterIndex]?.title ?? { key: 'reader.txtFullText' })
  }

  private emitRelocation(relocation: ReaderRelocation): void {
    if (this.changingTextMode && relocation.reason === 'restore') relocation = { ...relocation, reason: 'navigation' }
    this.lastTextLocator = relocation.locator
    this.callbacks.onRelocated?.({
      ...relocation,
      progress: Math.min(1, Math.max(0, relocation.progress)),
      chapterProgress: Math.min(1, Math.max(0, relocation.chapterProgress)),
      chapterHref: relocation.chapterHref ?? null
    })
  }

  private resetDocument(): void {
    this.searchRevision += 1
    this.document.removeEventListener('selectionchange', this.handleSelectionChange)
    this.host.removeEventListener('scroll', this.handleScroll)
    this.unbindUserScrollInput()
    if (this.relocationFrame !== null && this.document.defaultView) {
      this.document.defaultView.cancelAnimationFrame(this.relocationFrame)
    }
    this.relocationFrame = null
    this.cancelProgrammaticScrollRelease()
    this.clearTemporaryHighlight()
    this.clearPersistentHighlights()
    this.host.replaceChildren()
    this.root = null
    this.highlightStyleElement = null
    this.text = ''
    this.textLength = 0
    this.paragraphs = []
    this.chapters = []
    this.selection = null
    this.persistentHighlightAnchors = []
    this.programmaticScroll = false
  }
}

export { makeTextAnchor, parseTextAnchor, parseTextParagraphs, navigationalHeadingIndexes, cleanHeading }
