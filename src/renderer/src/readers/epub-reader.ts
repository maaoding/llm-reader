import ePub, {
  type Book,
  type Contents,
  type Location,
  type NavItem,
  type Rendition
} from 'epubjs'
import type { BookFormat, SelectionContext } from '@shared/contracts'
import { copy } from '@shared/copy'
import { buildBoundedPassages, codePointLength, type ContextBlock } from './context'
import { findOrderedContainingElementIndex, rangeForCodePointSlice } from './dom-text'
import { EpubParagraphIndex, extractParagraphs } from './epub-paragraphs'
import { EpubSpineIndex, indexEpubChapters, normalizeEpubHref as normalizeHref, type EpubChapter } from './epub-navigation'
import {
  cssFontFamily,
  fontFamilyStack,
  normalizeReadingPreferences,
  READING_CONTENT_WIDTH_PIXELS,
  READING_PARAGRAPH_SPACING_EM,
  READING_PAPER_THEME_TOKENS,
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
import { stabilizeContinuousManager } from './epub-continuous-stability'

const EPUB_CFI_PATTERN = /^epubcfi\(.+\)$/u
const TEMPORARY_HIGHLIGHT_CLASS = 'llm-reader-temporary-highlight'
const PERSISTENT_HIGHLIGHT_CLASS = 'llm-reader-persistent-highlight'
const READING_PREFERENCES_STYLESHEET = 'llm-reader-reading-preferences'
const PROGRAMMATIC_SCROLL_SETTLE_MS = 750
const EPUB_LOCATION_INTERVAL = 1_600
const READING_PREFERENCES_STYLE_ELEMENT_ID =
  `epubjs-inserted-css-${READING_PREFERENCES_STYLESHEET}`
const ORDINARY_PARAGRAPH_SELECTOR =
  'p:not(:where(pre *, code *, blockquote *, li *, table *, figcaption *, figure *))'
const TEXT_ALIGN_SELECTOR = 'p, li, dd, dt, blockquote, figcaption'
const CODE_BLOCK_SELECTOR = 'pre, code, kbd, samp, var'
const MONOSPACE_STACK = "ui-monospace, 'Cascadia Mono', Consolas, 'Courier New', monospace"
const READER_FONT_FACE_FAMILY = 'llm-reader-selected-font'
const CONTINUOUS_REFLOW_CSS =
  'html, body { height: auto !important; max-height: none !important; min-height: 0 !important; }'

interface FontFamilyCss {
  faceRule: string
  stack: string
}

/**
 * Wraps an installed font in a document-level @font-face whose src is the
 * local family name. Chromium's DirectWrite fallback can otherwise keep
 * rendering the EPUB iframe's original font when a per-user font is applied
 * after the iframe has already loaded; registering it as a document font
 * forces the iframe to rematch the family and use the installed glyphs.
 */
function readingFontFamilyCss(family: string): FontFamilyCss {
  const localSources = fontFamilyStack(family)
    .map((name) => `local(${cssFontFamily(name)})`)
    .join(', ')
  const stack = [
    cssFontFamily(READER_FONT_FACE_FAMILY),
    ...fontFamilyStack(family).map(cssFontFamily)
  ].join(', ')
  return {
    faceRule: `@font-face { font-family: ${cssFontFamily(READER_FONT_FACE_FAMILY)}; src: ${localSources}; }`,
    stack
  }
}

interface EpubSectionSearchMatch {
  cfi: string
  excerpt: string
}

interface SearchableEpubSection {
  href: string
  document?: Document
  contents?: Element
  load(request?: (path: string) => Promise<unknown>): Promise<Element>
  find(query: string): EpubSectionSearchMatch[]
  cfiFromRange(range: Range): string
  unload(): void
}

interface EpubLinkOptions {
  resolveInternalHref: (href: string) => string | null
  onInternalLink: (href: string) => void
}

function isEpubCfi(value: string): boolean {
  return value.length <= 16_384 && EPUB_CFI_PATTERN.test(value)
}

function isSafeInternalHref(value: string): boolean {
  const href = value.trim()
  if (
    href.length === 0 ||
    href.length > 4_096 ||
    href.includes('\0') ||
    href.includes('\\') ||
    href.includes('?')
  ) return false

  let decoded = href
  try {
    for (let pass = 0; pass < 2; pass += 1) {
      const next = decodeURIComponent(decoded)
      if (next === decoded) break
      decoded = next
    }
  } catch {
    return false
  }

  if (
    decoded.startsWith('//') ||
    decoded.startsWith('/') ||
    decoded.includes('\\') ||
    /^[a-z][a-z\d+.-]*:/iu.test(decoded)
  ) return false

  const path = decoded.split('#', 1)[0]
  return !path.split('/').includes('..')
}

function resolveInternalSpineHref(
  currentHref: string,
  value: string,
  spine: EpubSpineIndex
): string | null {
  if (!isSafeInternalHref(value)) return null
  const href = value.trim()
  const fragmentIndex = href.indexOf('#')
  const rawPath = fragmentIndex >= 0 ? href.slice(0, fragmentIndex) : href
  const fragment = fragmentIndex >= 0 ? href.slice(fragmentIndex) : ''
  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(rawPath)
  } catch {
    return null
  }

  const currentPath = normalizeHref(currentHref)
  const directory = currentPath.split('/')
  directory.pop()
  const targetSegments = decodedPath.length === 0
    ? currentPath.split('/')
    : [...directory, ...decodedPath.split('/')].filter((segment) => segment !== '.')
  const spineHref = spine.hrefForPath(targetSegments.join('/'))
  return spineHref ? `${spineHref}${fragment}` : null
}

function flattenToc(items: NavItem[], depth = 0, output: ReaderTocItem[] = []): ReaderTocItem[] {
  for (const item of items) {
    if (isSafeInternalHref(item.href)) {
      const label = item.label.replace(/\s+/gu, ' ').trim()
      output.push({
        id: item.id || `epub-toc-${output.length + 1}`,
        label: label || copy('reader.epubUntitledChapter'),
        ...(!label ? { labelCopy: { key: 'reader.epubUntitledChapter' } } : {}),
        href: item.href,
        depth
      })
    }
    if (item.subitems?.length) {
      flattenToc(item.subitems, depth + 1, output)
    }
  }
  return output
}

function rangeForElementSlice(
  element: Element,
  start: number,
  end: number,
  leadingCharacters = 0
): Range {
  return rangeForCodePointSlice(element, leadingCharacters + start, leadingCharacters + end)
}

function offsetWithinElement(element: Element, node: Node, offset: number): number {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  try {
    range.setEnd(node, offset)
  } catch {
    return 0
  }
  return codePointLength(range.toString())
}

function sanitizeContents(contents: Contents, linkOptions?: EpubLinkOptions): void {
  const root = contents.content
  root
    .querySelectorAll('script,iframe,frame,object,embed,applet,form,meta[http-equiv="refresh"],base')
    .forEach((element) => element.remove())

  root.querySelectorAll('*').forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase()
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
        element.removeAttribute(attribute.name)
      }
    }

    for (const attributeName of ['src', 'poster']) {
      const value = element.getAttribute(attributeName)?.trim()
      if (value && (/^https?:/iu.test(value) || value.startsWith('//'))) {
        element.removeAttribute(attributeName)
      }
    }
  })

  root.querySelectorAll('a').forEach((anchor) => {
    const sourceHref = anchor.getAttribute('href')
    const internalHref = sourceHref && linkOptions
      ? linkOptions.resolveInternalHref(sourceHref)
      : null
    anchor.removeAttribute('target')
    anchor.removeAttribute('href')
    ;(anchor as HTMLAnchorElement).onclick = null
    if (internalHref) {
      anchor.classList.add('llm-reader-internal-link')
      anchor.setAttribute('role', 'link')
      anchor.setAttribute('tabindex', '0')
      ;(anchor as HTMLElement).dataset.readerInternalHref = internalHref
    } else {
      anchor.removeAttribute('role')
      anchor.removeAttribute('tabindex')
      delete (anchor as HTMLElement).dataset.readerInternalHref
    }
    const activate = (event: Event): void => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (internalHref) linkOptions?.onInternalLink(internalHref)
    }
    anchor.addEventListener(
      'click',
      activate,
      true
    )
    anchor.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key === 'Enter') activate(event)
    }, true)
  })
}

function compactSearchExcerpt(value: string, expression: RegExp): string {
  expression.lastIndex = 0
  const match = expression.exec(value)
  if (match) return searchExcerpt(value, match.index, match.index + match[0].length)
  const characters = Array.from(value.replace(/\s+/gu, ' ').trim())
  return `${characters.slice(0, 80).join('')}${characters.length > 80 ? '…' : ''}`
}

async function countSectionMatches(root: Element, expression: RegExp, limit: number, isCurrent: () => boolean): Promise<number> {
  const walker = root.ownerDocument.createTreeWalker(root, 4)
  let count = 0
  let visited = 0
  let current = walker.nextNode()
  while (current) {
    expression.lastIndex = 0
    let match = expression.exec(current.textContent ?? '')
    while (match) {
      count += 1
      if (count >= limit) return count
      match = expression.exec(current.textContent ?? '')
    }
    if (++visited % 250 === 0) {
      await yieldSearchWork()
      if (!isCurrent()) return 0
    }
    current = walker.nextNode()
  }
  return count
}

async function boundedSectionMatches(
  section: SearchableEpubSection,
  expression: RegExp,
  limit: number,
  isCurrent: () => boolean
): Promise<EpubSectionSearchMatch[]> {
  const root = section.contents
  if (!root) return []
  const walker = root.ownerDocument.createTreeWalker(root, 4)
  const matches: EpubSectionSearchMatch[] = []
  let nodeCount = 0
  let current = walker.nextNode()
  while (current && matches.length < limit && isCurrent()) {
    if (current.nodeType === 3) {
      const node = current as Text
      expression.lastIndex = 0
      let match = expression.exec(node.data)
      while (match && matches.length < limit) {
        const range = root.ownerDocument.createRange()
        range.setStart(node, match.index)
        range.setEnd(node, match.index + match[0].length)
        matches.push({
          cfi: section.cfiFromRange(range),
          excerpt: searchExcerpt(node.data, match.index, match.index + match[0].length)
        })
        match = expression.exec(node.data)
      }
    }
    nodeCount += 1
    if (nodeCount % 250 === 0) await yieldSearchWork()
    current = walker.nextNode()
  }
  return matches
}

function readingPreferencesCss(preferences: ReadingPreferences): string {
  const rules: string[] = []
  if (preferences.paperTheme !== 'light') {
    const paper = READING_PAPER_THEME_TOKENS[preferences.paperTheme]
    rules.push(
      `html { color-scheme: ${paper.colorScheme}; background-color: ${paper.background} !important; }`,
      `body { background-color: ${paper.background} !important; color: ${paper.color} !important; }`
    )
  }
  if (preferences.fontScale !== DEFAULT_READING_PREFERENCES.fontScale) {
    rules.push(`body { font-size: ${preferences.fontScale}% !important; }`)
  }
  if (preferences.lineHeight !== 'original') {
    rules.push(`body, p { line-height: ${preferences.lineHeight} !important; }`)
  }
  if (preferences.indent !== 'original') {
    const indent = preferences.indent === 'none' ? '0' : '2em'
    rules.push(`${ORDINARY_PARAGRAPH_SELECTOR} { text-indent: ${indent} !important; }`)
  }
  if (preferences.contentWidth !== 'original') {
    const maximumWidth = READING_CONTENT_WIDTH_PIXELS[preferences.contentWidth]
    rules.push(
      `body { box-sizing: border-box !important; max-width: ${maximumWidth}px !important; margin-inline: auto !important; }`
    )
  }
  if (preferences.paragraphSpacing !== 'original') {
    const spacing = READING_PARAGRAPH_SPACING_EM[preferences.paragraphSpacing]
    rules.push(
      `${ORDINARY_PARAGRAPH_SELECTOR} { margin-block-start: 0 !important; margin-block-end: ${spacing}em !important; }`
    )
  }
  if (preferences.textAlign !== 'original') {
    rules.push(
      `body, ${TEXT_ALIGN_SELECTOR} { text-align: ${preferences.textAlign} !important; }`
    )
  }
  if (preferences.fontFamily) {
    const fontFamily = readingFontFamilyCss(preferences.fontFamily)
    rules.push(fontFamily.faceRule)
    rules.push(
      `body, body :not(${CODE_BLOCK_SELECTOR}) { font-family: ${fontFamily.stack} !important; }`
    )
    rules.push(`${CODE_BLOCK_SELECTOR} { font-family: ${MONOSPACE_STACK} !important; }`)
  }
  return rules.join('\n')
}

function readerStylesheetCss(
  preferences: ReadingPreferences,
  reflowable: boolean
): string {
  const rules = [
    `::selection { background: ${readerSelectionBackground(preferences.paperTheme)}; color: inherit; }`,
    '.llm-reader-internal-link { cursor: pointer; }',
    reflowable ? CONTINUOUS_REFLOW_CSS : '',
    reflowable ? readingPreferencesCss(preferences) : ''
  ]
  return rules.filter(Boolean).join('\n')
}

interface EpubLocationIndex {
  parse(contents: Element, cfiBase: string, characters: number): string[]
  load(locations: string[]): string[]
}

export class EpubReaderAdapter implements ReaderAdapter {
  readonly format: BookFormat = 'epub'

  private readonly host: HTMLElement
  private readonly callbacks: ReaderCallbacks
  private book: Book | null = null
  private rendition: Rendition | null = null
  private readonly tocHrefs = new Set<string>()
  private chaptersByHref: ReadonlyMap<string, EpubChapter> = new Map()
  private selection: SelectionContext | null = null
  private readonly paragraphIndex = new EpubParagraphIndex()
  private highlightedCfi: string | null = null
  private persistentHighlightAnchors: ReaderHighlightAnchor[] = []
  private persistentHighlightedCfi: string[] = []
  private spineCount = 0
  private spineIndex: EpubSpineIndex | null = null
  private locationsReady = false
  private preferences: ReadingPreferences = { ...DEFAULT_READING_PREFERENCES }
  private reflowable = true
  private latestLocator: string | null = null
  private currentSectionIndex = 0
  private preferencesRevision = 0
  private programmaticScroll = false
  private programmaticReleaseTimer: ReturnType<typeof setTimeout> | null = null
  private containerScrollFrame: number | null = null
  private resizeObserver: ResizeObserver | null = null
  private resizeFrame: number | null = null
  private scrollInputContainer: HTMLElement | null = null
  private relocationReason: ReaderRelocationReason = 'navigation'
  private sectionPercentageBounds = new Map<number, { start: number; end: number }>()
  private searchRevision = 0
  private searchQueue: Promise<void> = Promise.resolve()
  private navigationQueue: Promise<void> = Promise.resolve()

  constructor(host: HTMLElement, callbacks: ReaderCallbacks) {
    this.host = host
    this.callbacks = callbacks
  }

  async open(bytes: Uint8Array, lastLocator?: string | null): Promise<ReaderDocumentInfo> {
    this.resetDocument()
    if (bytes.byteLength === 0) {
      throw new Error(copy('reader.epubEmpty'))
    }

    const book = ePub(Uint8Array.from(bytes).buffer)
    this.book = book
    const ensureCurrentBook = (): void => {
      if (this.book !== book) throw new DOMException('EPUB opening cancelled', 'AbortError')
    }
    // epub.js 0.3.93 registers replaceBase as its first spine content hook.
    // Blob resource replacements and our validated links do not need it;
    // inserting it even into a detached document violates the base-uri CSP.
    const [baseHook] = book.spine.hooks.content.list()
    book.spine.hooks.content.deregister(baseHook)
    await book.ready
    ensureCurrentBook()
    const [metadata, navigation, spine] = await Promise.all([
      book.loaded.metadata,
      book.loaded.navigation,
      book.loaded.spine
    ])
    ensureCurrentBook()
    const toc = flattenToc(navigation.toc)
    this.chaptersByHref = indexEpubChapters(toc)
    for (const item of toc) this.tocHrefs.add(item.href)
    this.spineCount = spine.length
    this.spineIndex = new EpubSpineIndex(this.spineCount, (index) => book.spine.get(index)?.href)
    this.reflowable = metadata.layout !== 'pre-paginated'
    this.host.dataset.epubLayout = this.reflowable ? 'reflowable' : 'fixed'

    const initialSize = { width: this.host.clientWidth, height: this.host.clientHeight }
    const rendition = book.renderTo(this.host, {
      // Numeric dimensions keep epub.js from resizing independently of the host
      // observer, which serializes viewport changes with chapter navigation.
      ...initialSize,
      resizeOnOrientationChange: false,
      manager: this.reflowable ? 'continuous' : 'default',
      flow: this.reflowable ? 'scrolled-doc' : 'paginated',
      spread: 'none',
      allowScriptedContent: false
    })
    this.rendition = rendition
    rendition.hooks.content.register(this.handleContents)
    rendition.on('selected', this.handleSelected)
    rendition.on('relocated', this.handleRelocated)

    await rendition.started
    ensureCurrentBook()
    if (rendition.settings?.layout === 'pre-paginated') {
      this.reflowable = false
      this.host.dataset.epubLayout = 'fixed'
    }
    if (this.reflowable) {
      stabilizeContinuousManager(rendition)
    }
    this.bindRendererScrollInput(rendition)
    this.observeHostSize(rendition, initialSize)

    this.programmaticScroll = true
    this.relocationReason = 'restore'
    const initialLocator = lastLocator && isEpubCfi(lastLocator) ? lastLocator : undefined
    await this.enqueueNavigation(async () => {
      ensureCurrentBook()
      if (initialLocator) {
        try {
          await rendition.display(initialLocator)
        } catch {
          ensureCurrentBook()
          await rendition.display()
        }
      } else {
        await rendition.display()
      }
    })
    ensureCurrentBook()
    this.scheduleProgrammaticScrollRelease()
    void this.indexLocations(book)

    return {
      metadata: {
        title: metadata.title?.trim() || copy('reader.epubUntitled'),
        author: metadata.creator?.trim() || null
      },
      toc
    }
  }

  destroy(): void {
    this.resetDocument()
  }

  private async indexLocations(book: Book): Promise<void> {
    // The epub.js 0.3.93 runtime exposes parse and accepts CFI arrays in load.
    const locations = book.locations as unknown as EpubLocationIndex
    const cfis: string[] = []
    try {
      for (let index = 0; index < this.spineCount; index += 1) {
        await yieldSearchWork()
        if (this.book !== book) return
        const section = book.spine.get(index)
        if (!section?.linear) continue
        // Read a detached document so indexing leaves the shared spine section cache alone.
        const chapter = await book.load(section.url) as Document
        if (this.book !== book) return
        for (const cfi of locations.parse(chapter.documentElement, section.cfiBase, EPUB_LOCATION_INTERVAL)) {
          cfis.push(cfi)
        }
      }
      if (cfis.length === 0) return
      locations.load(cfis)
      this.buildSectionPercentageBounds(cfis)
      this.locationsReady = true
    } catch {
      // Chapter-based progress remains available if the location index cannot be built.
    }
  }

  search(query: string, signal?: AbortSignal): Promise<ReadonlyArray<ReaderSearchResult>> {
    if (signal?.aborted) return Promise.resolve([])
    const normalized = normalizeReaderSearchQuery(query)
    if (!normalized) {
      return Promise.reject(new Error(copy('reader.searchInvalid')))
    }
    const revision = ++this.searchRevision
    const book = this.book
    const isCurrent = () => revision === this.searchRevision && this.book === book && !signal?.aborted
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
    const book = this.book
    if (!book) throw new Error(copy('reader.epubNotOpen'))
    const results: ReaderSearchResult[] = []
    const expression = literalSearchExpression(query)
    for (let index = 0; index < this.spineCount; index += 1) {
      if (!isCurrent()) return []
      const section = book.spine.get(index) as unknown as SearchableEpubSection | null
      if (!section) continue
      try {
        await section.load(book.load.bind(book) as (path: string) => Promise<unknown>)
        if (!isCurrent()) return []
        if (!section.contents) continue
        sanitizeContents({ content: section.contents } as Contents)
        section.contents.querySelectorAll('style,noscript,template').forEach((element) => element.remove())
        const remaining = READER_SEARCH_RESULT_LIMIT - results.length
        // epub.js Section.find clips long nodes 75 UTF-16 units after the start of a hit.
        // Build ranges directly if it would cut through the query.
        const useRanges = query.length > 75 ||
          await countSectionMatches(section.contents, expression, remaining + 1, isCurrent) > remaining
        if (!isCurrent()) return []
        const matches = useRanges
          ? await boundedSectionMatches(section, expression, remaining, isCurrent)
          : section.find(query).slice(0, remaining)
        if (!isCurrent()) return []
        const title = this.relocationTitle(index, section.href)
        for (const match of matches) {
          if (!isEpubCfi(match.cfi)) continue
          results.push({
            anchor: match.cfi,
            excerpt: useRanges ? match.excerpt : compactSearchExcerpt(match.excerpt, expression),
            ...title
          })
          if (results.length >= READER_SEARCH_RESULT_LIMIT) return results
        }
      } finally {
        section.unload()
      }
      await yieldSearchWork()
    }
    return isCurrent() ? results : []
  }

  async goTo(anchor: string, isCurrent?: () => boolean): Promise<void> {
    return this.enqueueNavigation(() => this.displayAnchor(anchor, isCurrent))
  }

  private enqueueNavigation(navigate: () => Promise<void>): Promise<void> {
    const rendition = this.rendition
    const run = async (): Promise<void> => {
      if (this.rendition === rendition) await navigate()
    }
    const pending = this.navigationQueue.then(run, run)
    this.navigationQueue = pending.then(() => undefined, () => undefined)
    return pending
  }

  private async displayAnchor(anchor: string, isCurrent?: () => boolean): Promise<void> {
    if (isCurrent && !isCurrent()) return
    const rendition = this.requireRendition()
    if (
      !isEpubCfi(anchor) &&
      !this.tocHrefs.has(anchor) &&
      !this.isSpineHref(anchor)
    ) {
      throw new Error(copy('reader.epubInvalidAnchor'))
    }
    this.cancelProgrammaticScrollRelease()
    this.programmaticScroll = true
    this.relocationReason = 'navigation'
    try {
      await rendition.display(anchor)
      if (isEpubCfi(anchor)) {
        await this.waitForLayout()
        if (isCurrent && !isCurrent()) return
        const sectionIndex = this.spineIndexFromCfi(anchor)
        const renderedContents = this.currentContents(rendition).find(
          (contents) => contents.sectionIndex === sectionIndex
        )
        const range = renderedContents?.range(anchor) ?? rendition.getRange(anchor) as Range | null
        const rangeDocument = range?.commonAncestorContainer.ownerDocument
        if (range && rangeDocument) {
          this.scrollDocumentRectIntoView(rangeDocument, range.getBoundingClientRect())
        }
      }
    } catch {
      throw new Error(copy('reader.epubAnchorFailed'))
    } finally {
      if (this.rendition === rendition) this.scheduleProgrammaticScrollRelease()
    }
  }

  getSelection(): SelectionContext | null {
    return this.selection
  }

  clearSelection(): void {
    const current = this.rendition?.getContents() as Contents | Contents[] | undefined
    const contents = Array.isArray(current) ? current : current ? [current] : []
    for (const content of contents) content.window.getSelection()?.removeAllRanges()
    this.setSelection(null)
  }

  async selectAnchor(anchor: string): Promise<boolean> {
    if (!isEpubCfi(anchor)) {
      throw new Error(copy('reader.epubInvalidHighlight'))
    }
    const rendition = this.requireRendition()
    await this.waitForLayout()
    const range = rendition.getRange(anchor) as Range | null
    if (!range) return false

    const ownerDocument = range.commonAncestorContainer.ownerDocument
    const frameElement = ownerDocument?.defaultView?.frameElement as HTMLElement | null
    const frameRect = frameElement?.getBoundingClientRect()
    const offsetX = frameRect?.left ?? 0
    const offsetY = frameRect?.top ?? 0
    const hostRect = this.host.getBoundingClientRect()
    const visible = Array.from(range.getClientRects()).some((rect) => {
      const left = rect.left + offsetX
      const right = rect.right + offsetX
      const top = rect.top + offsetY
      const bottom = rect.bottom + offsetY
      return bottom > hostRect.top && top < hostRect.bottom && right > hostRect.left && left < hostRect.right
    })
    if (!visible) return false

    const nativeSelection = ownerDocument?.defaultView?.getSelection()
    if (!nativeSelection) return false
    nativeSelection.removeAllRanges()
    nativeSelection.addRange(range)
    return true
  }
  async highlight(anchor: string): Promise<void> {
    if (!isEpubCfi(anchor)) {
      throw new Error(copy('reader.epubInvalidHighlight'))
    }
    const rendition = this.requireRendition()
    this.clearHighlight()
    rendition.annotations.highlight(
      anchor,
      { temporary: true },
      undefined,
      TEMPORARY_HIGHLIGHT_CLASS,
      {
        fill: '#f6be48',
        'fill-opacity': '0.32',
        'mix-blend-mode': 'multiply'
      }
    )
    this.highlightedCfi = anchor
  }

  clearHighlight(): void {
    if (this.highlightedCfi && this.rendition) {
      this.rendition.annotations.remove(this.highlightedCfi, 'highlight')
    }
    this.highlightedCfi = null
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
    const revision = ++this.preferencesRevision
    const rendition = this.rendition
    if (!rendition || !this.reflowable) {
      return
    }

    const locator = this.latestLocator ?? rendition.location?.start?.cfi ?? null
    this.currentContents(rendition).forEach((contents) => this.applyPreferences(contents))
    if (!locator || !isEpubCfi(locator)) {
      return
    }

    await this.waitForLayout()
    if (this.rendition !== rendition || revision !== this.preferencesRevision) {
      return
    }
    this.cancelProgrammaticScrollRelease()
    this.programmaticScroll = true
    this.relocationReason = 'navigation'
    await rendition.display(locator)
    this.scheduleProgrammaticScrollRelease()
  }

  private readonly handleContents = (contents: Contents): void => {
    sanitizeContents(contents, {
      resolveInternalHref: (href) => this.resolveInternalHref(contents.sectionIndex, href),
      onInternalLink: (href) => {
        this.callbacks.onInternalNavigation?.()
        void this.navigateInternalHref(href)
      }
    })
    this.applyPreferences(contents)
    this.bindContentsScrollInput(contents)
    this.attachContainerScrollInput(
      this.rendition ? this.managerContainer(this.rendition) : null
    )
    this.applyPersistentHighlights()
  }

  private applyPreferences(contents: Contents): void {
    contents.document.getElementById(READING_PREFERENCES_STYLE_ELEMENT_ID)?.remove()
    const css = readerStylesheetCss(this.preferences, this.reflowable)
    if (css) {
      void contents.addStylesheetCss(css, READING_PREFERENCES_STYLESHEET)
    }
  }

  private currentContents(rendition: Rendition): Contents[] {
    const getContents = (rendition as Rendition & { getContents?: () => unknown }).getContents
    if (typeof getContents !== 'function') return []
    const contents = getContents.call(rendition) as unknown
    if (Array.isArray(contents)) {
      return contents as Contents[]
    }
    return contents ? [contents as Contents] : []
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
    }, PROGRAMMATIC_SCROLL_SETTLE_MS)
  }

  private cancelProgrammaticScrollRelease(): void {
    if (this.programmaticReleaseTimer) {
      clearTimeout(this.programmaticReleaseTimer)
      this.programmaticReleaseTimer = null
    }
  }

  private bindRendererScrollInput(rendition: Rendition): void {
    this.host.addEventListener('wheel', this.handleUserScrollInput, { passive: true })
    this.host.addEventListener('touchmove', this.handleUserScrollInput, { passive: true })
    this.host.addEventListener('pointerdown', this.handleUserScrollInput)
    this.host.addEventListener('keydown', this.handleUserScrollInput)

    const manager = (rendition as { manager?: { container?: HTMLElement } } | null)?.manager
    const container = this.host.querySelector<HTMLElement>(':scope > .epub-container') ?? manager?.container
    if (container) this.attachContainerScrollInput(container)
  }

  private observeHostSize(rendition: Rendition, initialSize: { width: number; height: number }): void {
    const view = this.host.ownerDocument.defaultView
    if (!view?.ResizeObserver) return
    let { width, height } = initialSize
    const resize = async (): Promise<void> => {
      if (this.rendition !== rendition) return
      const nextWidth = this.host.clientWidth, nextHeight = this.host.clientHeight
      if (nextWidth <= 0 || nextHeight <= 0 || (nextWidth === width && nextHeight === height)) return
      width = nextWidth
      height = nextHeight
      // reportLocation runs on a later frame, so its cache can still point at the cover.
      // currentLocation() also updates layout, which makes resize() skip resizing the
      // iframe. Read the manager's visible range without that layout side effect.
      const manager = (rendition as unknown as { manager?: {
        isPaginated?: boolean; settings?: { axis?: string }
        _stageSize?: { width: number; height: number }
        paginatedLocation?(): unknown; scrolledLocation?(): unknown
      } }).manager
      const visible = manager?.isPaginated && manager.settings?.axis === 'horizontal'
        ? manager.paginatedLocation?.() : manager?.scrolledLocation?.()
      // epub.js types describe a Location input, while located() accepts raw manager ranges.
      const location = visible ? rendition.located(visible as Location) as unknown as Location : undefined
      const anchor = location?.start?.cfi && isEpubCfi(location.start.cfi) ? location.start.cfi : undefined
      // A queued location report can update this cache without resizing the views.
      // The host really changed size, so force resize() to update its iframes too.
      if (manager) manager._stageSize = undefined
      // epub.js accepts percentage sizes at runtime, as in renderTo; its resize types only list numbers.
      const resizable = rendition as Rendition & { resize(width: string, height: string, epubcfi?: string): void }
      if (anchor) resizable.resize('100%', '100%', anchor)
      else resizable.resize('100%', '100%')
      // resize() queues a display to restore the anchor. A second display() would
      // resolve that work early in epub.js 0.3.93 and let both mutate its views.
      // Keep navigation waiting until the queued restoration has finished.
      await rendition.q.enqueue(() => undefined)
    }
    const enqueueResize = (): void => {
      if (this.rendition !== rendition) return
      this.resizeFrame = null
      void this.enqueueNavigation(resize).catch(() => {
        if (this.rendition === rendition) {
          this.callbacks.onNotice?.({ message: copy('reader.epubAnchorFailed'), tone: 'error' })
        }
      })
    }
    this.resizeObserver = new view.ResizeObserver(() => {
      if (this.rendition !== rendition || this.resizeFrame !== null) return
      if (typeof view.requestAnimationFrame === 'function') this.resizeFrame = view.requestAnimationFrame(enqueueResize)
      else enqueueResize()
    })
    this.resizeObserver.observe(this.host)
  }

  private attachContainerScrollInput(container: HTMLElement | null): void {
    if (!container || container === this.scrollInputContainer) return
    if (this.scrollInputContainer) {
      this.scrollInputContainer.removeEventListener('wheel', this.handleUserScrollInput)
      this.scrollInputContainer.removeEventListener('touchmove', this.handleUserScrollInput)
      this.scrollInputContainer.removeEventListener('pointerdown', this.handleUserScrollInput)
      this.scrollInputContainer.removeEventListener('scroll', this.handleContainerScroll)
    }
    this.scrollInputContainer = container
    container.tabIndex = -1
    container.addEventListener('wheel', this.handleUserScrollInput, { passive: true })
    container.addEventListener('touchmove', this.handleUserScrollInput, { passive: true })
    container.addEventListener('pointerdown', this.handleUserScrollInput)
    container.addEventListener('scroll', this.handleContainerScroll, { passive: true })
  }

  private readonly handleContainerScroll = (): void => {
    if (this.containerScrollFrame !== null) return
    const view = this.host.ownerDocument.defaultView
    if (!view || typeof view.requestAnimationFrame !== 'function') {
      this.emitNaturalScrollState()
      return
    }
    this.containerScrollFrame = view.requestAnimationFrame(() => {
      this.containerScrollFrame = null
      this.emitNaturalScrollState()
    })
  }

  private managerContainer(rendition: Rendition): HTMLElement | null {
    const renderedContainer = this.host.querySelector<HTMLElement>(':scope > .epub-container')
    if (renderedContainer) return renderedContainer
    const container = (rendition as { manager?: { container?: HTMLElement } } | null)
      ?.manager?.container
    return container ?? null
  }

  private sectionIndexAtContainerScroll(container: HTMLElement): number | null {
    const rendition = this.rendition
    if (!rendition) return null
    const contents = this.currentContents(rendition)
    if (contents.length === 0) return null
    const containerRect = container.getBoundingClientRect()
    const readingLine = containerRect.top + Math.min(24, containerRect.height * 0.5)
    let nearestIndex: number | null = null
    let nearestDistance = Number.POSITIVE_INFINITY

    for (const item of contents) {
      const frame = (item.window as Window & { frameElement?: HTMLElement | null })
        .frameElement
      if (!frame) continue
      const frameRect = frame.getBoundingClientRect()
      if (frameRect.top <= readingLine && frameRect.bottom > readingLine) {
        return item.sectionIndex
      }
      const distance = Math.min(
        Math.abs(frameRect.top - readingLine),
        Math.abs(frameRect.bottom - readingLine)
      )
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestIndex = item.sectionIndex
      }
    }
    return nearestIndex
  }

  private emitNaturalScrollState(): void {
    if (this.programmaticScroll || !this.latestLocator || !this.rendition || !this.reflowable) return
    const container = this.managerContainer(this.rendition)
    if (!container) return
    const sectionIndex = this.sectionIndexAtContainerScroll(container)
    if (sectionIndex === null) return
    const scrollable = Math.max(0, container.scrollHeight - container.clientHeight)
    const progress = scrollable === 0 ? 0 : container.scrollTop / scrollable
    this.emitRelocation({
      locator: this.latestLocator,
      progress,
      chapterProgress: this.chapterProgressFromDom(sectionIndex as number) ?? 0,
      ...this.relocationTitle(sectionIndex),
      chapterHref: this.chapterHref(sectionIndex),
      reason: 'natural'
    })
  }

  private bindContentsScrollInput(contents: Contents): void {
    contents.window.addEventListener('wheel', this.handleUserScrollInput, { passive: true })
    contents.window.addEventListener('touchmove', this.handleUserScrollInput, { passive: true })
    contents.window.addEventListener('pointerdown', this.handleUserScrollInput)
    contents.window.addEventListener('keydown', this.handleUserScrollInput)
  }

  private unbindRendererScrollInput(): void {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    if (this.resizeFrame !== null) this.host.ownerDocument.defaultView?.cancelAnimationFrame(this.resizeFrame)
    this.resizeFrame = null
    this.host.removeEventListener('wheel', this.handleUserScrollInput)
    this.host.removeEventListener('touchmove', this.handleUserScrollInput)
    this.host.removeEventListener('pointerdown', this.handleUserScrollInput)
    this.host.removeEventListener('keydown', this.handleUserScrollInput)
    if (this.scrollInputContainer) {
      this.scrollInputContainer.removeEventListener('wheel', this.handleUserScrollInput)
      this.scrollInputContainer.removeEventListener('touchmove', this.handleUserScrollInput)
      this.scrollInputContainer.removeEventListener('pointerdown', this.handleUserScrollInput)
      this.scrollInputContainer.removeEventListener('scroll', this.handleContainerScroll)
      this.scrollInputContainer = null
    }
    if (this.containerScrollFrame !== null && this.host.ownerDocument.defaultView) {
      this.host.ownerDocument.defaultView.cancelAnimationFrame(this.containerScrollFrame)
    }
    this.containerScrollFrame = null
  }

  private buildSectionPercentageBounds(locations: string[]): void {
    const bounds = new Map<number, { minimum: number; maximum: number }>()
    const lastIndex = Math.max(0, locations.length - 1)
    locations.forEach((cfi, index) => {
      const sectionIndex = this.spineIndexFromCfi(cfi)
      if (sectionIndex < 0) return
      const percentage = lastIndex === 0 ? 0 : index / lastIndex
      const current = bounds.get(sectionIndex)
      if (!current) {
        bounds.set(sectionIndex, { minimum: percentage, maximum: percentage })
      } else {
        current.minimum = Math.min(current.minimum, percentage)
        current.maximum = Math.max(current.maximum, percentage)
      }
    })

    this.sectionPercentageBounds.clear()
    for (const [sectionIndex, bound] of bounds) {
      this.sectionPercentageBounds.set(sectionIndex, {
        start: bound.minimum,
        end: bound.maximum
      })
    }
  }

  private spineIndexFromCfi(value: string): number {
    const match = /epubcfi\(\/6\/(\d+)/u.exec(value)
    if (!match) return -1
    const index = Number(match[1]) / 2 - 1
    return Number.isSafeInteger(index) && index >= 0 ? index : -1
  }

  private async navigateInternalHref(href: string): Promise<void> {
    return this.enqueueNavigation(() => this.displayInternalHref(href))
  }

  private async displayInternalHref(href: string): Promise<void> {
    const sectionIndex = this.sectionIndexFromHref(href)
    if (sectionIndex === null) return
    try {
      const rendition = this.rendition
      if (!rendition) return
      const fragment = href.includes('#') ? href.slice(href.indexOf('#') + 1) : ''
      let decodedFragment = ''
      if (fragment) {
        try {
          decodedFragment = decodeURIComponent(fragment)
        } catch {
          return
        }
      }
      const findContents = (): Contents | undefined => {
        const availableContents = this.currentContents(rendition)
        return decodedFragment
          ? availableContents.find((item) => Boolean(item.document.getElementById(decodedFragment)))
          : availableContents.find((item) => item.sectionIndex === sectionIndex)
      }
      let contents = findContents()
      if (!contents) {
        await this.displayAnchor(href)
        await this.waitForLayout()
        contents = findContents()
      }
      if (!contents) return
      let target: Element | null = contents.content
      if (decodedFragment) target = contents.document.getElementById(decodedFragment)
      if (!target) return
      const locator = contents.cfiFromNode(target)
      if (!isEpubCfi(locator)) return
      await this.displayAnchor(locator)
      target.scrollIntoView({ block: 'start', inline: 'nearest' })
      await this.waitForLayout()
      this.latestLocator = locator
      this.currentSectionIndex = sectionIndex
      this.emitRelocation({
        locator,
        progress: this.spineCount <= 1 ? 0 : sectionIndex / Math.max(1, this.spineCount - 1),
        chapterProgress: 0,
        ...this.relocationTitle(sectionIndex, href),
        chapterHref: this.chapterHref(sectionIndex, href),
        reason: 'navigation'
      })
    } catch {
      // Sanitized internal links fail closed when the target cannot be rendered.
    }
  }

  private chapterProgressFor(location: Location): number {
    const sectionIndex = Number.isFinite(location.start.index) ? location.start.index : 0
    const domProgress = this.chapterProgressFromDom(sectionIndex)
    if (domProgress !== null) {
      return domProgress
    }

    const bounds = this.sectionPercentageBounds.get(sectionIndex)
    const percentage = location.start.percentage
    if (!bounds || !Number.isFinite(percentage) || bounds.end <= bounds.start) {
      return this.spineCount <= 1
        ? (Number.isFinite(percentage) ? percentage : 0)
        : sectionIndex / Math.max(1, this.spineCount - 1)
    }
    return Math.min(1, Math.max(0, (percentage - bounds.start) / (bounds.end - bounds.start)))
  }

  private chapterProgressFromDom(sectionIndex: number): number | null {
    const rendition = this.rendition
    if (!rendition) return null
    const contents = this.currentContents(rendition).find(
      (item) => item.sectionIndex === sectionIndex
    ) ?? this.currentContents(rendition)[0]
    if (!contents) return null
    const frame = (contents.window as Window & { frameElement?: HTMLElement | null })
      .frameElement
    const managerContainer = (rendition as { manager?: { container?: HTMLElement } } | null)
      ?.manager?.container
    const container = this.host.querySelector<HTMLElement>(':scope > .epub-container') ?? managerContainer
    if (!frame || !container) return null
    const frameRect = frame.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    const frameTopInContent = frameRect.top - containerRect.top + container.scrollTop
    const localScroll = container.scrollTop - frameTopInContent
    const maximumLocalScroll = Math.max(0, frameRect.height - containerRect.height)
    if (maximumLocalScroll <= 0) return 0
    return Math.min(1, Math.max(0, localScroll / maximumLocalScroll))
  }

  private removeResidualHighlightOverlays(): void {
    this.host.querySelectorAll(`.${PERSISTENT_HIGHLIGHT_CLASS}`).forEach((element) => element.remove())
  }

  private applyPersistentHighlights(): void {
    const rendition = this.rendition
    if (!rendition) return
    for (const cfi of this.persistentHighlightedCfi) {
      rendition.annotations.remove(cfi, 'highlight')
    }
    this.persistentHighlightedCfi = []
    this.removeResidualHighlightOverlays()
    for (const { anchor } of this.persistentHighlightAnchors) {
      if (!isEpubCfi(anchor)) continue
      rendition.annotations.highlight(
        anchor,
        { persistent: true },
        undefined,
        PERSISTENT_HIGHLIGHT_CLASS,
        {
          fill: '#7cbd9a',
          'fill-opacity': '0.30',
          'mix-blend-mode': 'multiply'
        }
      )
      this.persistentHighlightedCfi.push(anchor)
    }
  }

  private clearPersistentHighlights(): void {
    const rendition = this.rendition
    if (rendition) {
      for (const cfi of this.persistentHighlightedCfi) {
        rendition.annotations.remove(cfi, 'highlight')
      }
    }
    this.removeResidualHighlightOverlays()
    this.persistentHighlightedCfi = []
  }

  private async waitForLayout(): Promise<void> {
    const view = this.host.ownerDocument.defaultView
    if (!view || typeof view.requestAnimationFrame !== 'function') {
      await Promise.resolve()
      return
    }
    await new Promise<void>((resolve) => {
      view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve()))
    })
  }

  private scrollDocumentRectIntoView(document: Document, rect: DOMRect): void {
    const rendition = this.rendition
    if (!rendition) return
    const container = this.managerContainer(rendition)
    const frame = document.defaultView?.frameElement as HTMLElement | null
    if (!container || !frame) return
    const containerRect = container.getBoundingClientRect()
    const frameRect = frame.getBoundingClientRect()
    const targetTop = container.scrollTop + frameRect.top - containerRect.top + rect.top - 24
    container.scrollTop = Math.max(0, targetTop)
  }

  private readonly handleSelected = (cfiRange: string, contents: Contents): void => {
    if (!isEpubCfi(cfiRange)) {
      this.setSelection(null)
      return
    }
    const nativeSelection = contents.window.getSelection()
    if (!nativeSelection || nativeSelection.rangeCount === 0 || nativeSelection.isCollapsed) {
      this.setSelection(null)
      return
    }
    const quote = nativeSelection.toString().trim()
    if (quote.length === 0) {
      this.setSelection(null)
      return
    }

    const range = nativeSelection.getRangeAt(0)
    const paragraphs = this.paragraphIndex.get(contents)
    if (paragraphs.length === 0) {
      this.setSelection(null)
      return
    }
    let startBlock = findOrderedContainingElementIndex(paragraphs, range.startContainer)
    let endBlock = findOrderedContainingElementIndex(paragraphs, range.endContainer)
    if (startBlock < 0) {
      startBlock = paragraphs.findIndex((paragraph) => range.intersectsNode(paragraph.element))
    }
    if (endBlock < 0) {
      for (let index = paragraphs.length - 1; index >= 0; index -= 1) {
        if (range.intersectsNode(paragraphs[index].element)) {
          endBlock = index
          break
        }
      }
    }
    startBlock = Math.max(0, startBlock)
    endBlock = Math.max(startBlock, endBlock)

    const startParagraph = paragraphs[startBlock]
    const endParagraph = paragraphs[endBlock]
    const startOffset = Math.max(
      0,
      offsetWithinElement(startParagraph.element, range.startContainer, range.startOffset) -
        startParagraph.leadingCharacters
    )
    const endOffset = Math.max(
      0,
      offsetWithinElement(endParagraph.element, range.endContainer, range.endOffset) -
        endParagraph.leadingCharacters
    )
    const blocks = {
      length: paragraphs.length,
      at: (index: number): ContextBlock | undefined => {
        const paragraph = paragraphs[index]
        return paragraph ? {
          id: `P${index + 1}`,
          text: (paragraph.element.textContent ?? '').trim(),
          anchorForSlice: (localStart, localEnd) => {
            const passageRange = rangeForElementSlice(
              paragraph.element,
              localStart,
              localEnd,
              paragraph.leadingCharacters
            )
            return contents.cfiFromRange(passageRange)
          }
        } : undefined
      }
    }
    const passages = buildBoundedPassages(blocks, {
      startBlock,
      startOffset,
      endBlock,
      endOffset
    })

    this.setSelection({
      bookId: this.callbacks.bookId,
      quote,
      anchor: cfiRange,
      chapterTitle: this.chapterTitle(contents.sectionIndex),
      passages
    })
  }

  private readonly handleRelocated = (location: Location): void => {
    const locator = location?.start?.cfi
    if (!locator || !isEpubCfi(locator)) {
      return
    }
    this.latestLocator = locator
    const hrefSectionIndex = this.sectionIndexFromHref(location.start.href)
    this.currentSectionIndex = hrefSectionIndex ?? (Number.isFinite(location.start.index) ? location.start.index : 0)
    const reportedPercentage = location.start.percentage
    const fallbackPercentage =
      this.spineCount <= 1 ? 0 : location.start.index / Math.max(1, this.spineCount - 1)
    const progress =
      this.locationsReady && Number.isFinite(reportedPercentage)
        ? reportedPercentage
        : fallbackPercentage
    const reason: ReaderRelocationReason = this.programmaticScroll
      ? this.relocationReason
      : 'natural'
    this.emitRelocation({
      locator,
      progress,
      chapterProgress: this.chapterProgressFor(location),
      ...this.relocationTitle(this.currentSectionIndex, location.start.href),
      chapterHref: this.chapterHref(this.currentSectionIndex, location.start.href),
      reason
    })
  }

  private sectionIndexFromHref(href?: string): number | null {
    if (!href || !this.book) return null
    return this.spineIndex?.get(href) ?? null
  }

  private isSpineHref(value: string): boolean {
    return isSafeInternalHref(value) && this.sectionIndexFromHref(value) !== null
  }

  private resolveInternalHref(sectionIndex: number, value: string): string | null {
    const currentHref = this.book?.spine.get(sectionIndex)?.href
    if (!currentHref || !this.spineIndex) return null
    return resolveInternalSpineHref(currentHref, value, this.spineIndex)
  }

  private chapterHref(sectionIndex: number, directHref?: string): string | null {
    const sectionHref = directHref || this.book?.spine.get(sectionIndex)?.href || null
    if (!sectionHref) return null
    return this.chaptersByHref.get(normalizeHref(sectionHref))?.href ?? sectionHref
  }

  private chapterLabel(sectionIndex: number, directHref?: string): string | ReaderTitleCopy {
    const sectionHref = directHref || this.book?.spine.get(sectionIndex)?.href
    const chapter = sectionHref ? this.chaptersByHref.get(normalizeHref(sectionHref)) : undefined
    return chapter?.titleCopy ?? chapter?.title ?? { key: 'reader.epubSection', number: sectionIndex + 1 }
  }

  private chapterTitle(sectionIndex: number, directHref?: string): string {
    return readerTitle(this.chapterLabel(sectionIndex, directHref))
  }

  private relocationTitle(sectionIndex: number, href?: string): Pick<ReaderRelocation, 'chapterTitle' | 'chapterTitleCopy'> {
    return readerRelocationTitle(this.chapterLabel(sectionIndex, href))
  }

  private setSelection(selection: SelectionContext | null): void {
    this.selection = selection
    this.callbacks.onSelectionChanged?.(selection)
  }

  private emitRelocation(relocation: ReaderRelocation): void {
    this.callbacks.onRelocated?.({
      ...relocation,
      progress: Math.min(1, Math.max(0, relocation.progress)),
      chapterProgress: Math.min(1, Math.max(0, relocation.chapterProgress)),
      chapterHref: relocation.chapterHref ?? null
    })
  }

  private requireRendition(): Rendition {
    if (!this.rendition) {
      throw new Error(copy('reader.epubNotOpen'))
    }
    return this.rendition
  }

  private resetDocument(): void {
    this.paragraphIndex.clear()
    this.searchRevision += 1
    this.navigationQueue = Promise.resolve()
    if (this.rendition) {
      this.rendition.off('selected', this.handleSelected)
      this.rendition.off('relocated', this.handleRelocated)
    }
    this.clearHighlight()
    this.clearPersistentHighlights()
    this.cancelProgrammaticScrollRelease()
    this.unbindRendererScrollInput()
    this.book?.destroy()
    this.book = null
    this.rendition = null
    this.tocHrefs.clear()
    this.chaptersByHref = new Map()
    this.selection = null
    this.spineCount = 0
    this.spineIndex = null
    this.locationsReady = false
    this.latestLocator = null
    this.currentSectionIndex = 0
    this.reflowable = true
    this.persistentHighlightAnchors = []
    this.sectionPercentageBounds.clear()
    this.programmaticScroll = false
    this.preferencesRevision += 1
    delete this.host.dataset.epubLayout
    this.host.replaceChildren()
  }
}

export {
  extractParagraphs,
  flattenToc,
  isEpubCfi,
  isSafeInternalHref,
  rangeForElementSlice,
  resolveInternalSpineHref,
  sanitizeContents
}
