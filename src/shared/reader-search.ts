export interface ReaderSearchResult {
  anchor: string
  excerpt: string
  chapterTitle: string
}

export const READER_SEARCH_RESULT_LIMIT = 200
export const READER_SEARCH_QUERY_MAX_LENGTH = 100
const codePointLength = (text: string): number => Array.from(text).length

const SEARCH_EXCERPT_LENGTH = 80

export function normalizeReaderSearchQuery(value: string): string | null {
  const query = value.trim()
  const length = codePointLength(query)
  return length >= 1 && length <= READER_SEARCH_QUERY_MAX_LENGTH ? query : null
}

export function literalSearchExpression(query: string): RegExp {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  return new RegExp(escaped, 'giu')
}

function moveCodePoints(text: string, offset: number, count: number): number {
  while (count > 0 && offset < text.length) {
    offset += text.codePointAt(offset)! > 0xffff ? 2 : 1
    count--
  }
  while (count < 0 && offset > 0) {
    const last = text.charCodeAt(--offset)
    if (last >= 0xdc00 && last <= 0xdfff && offset > 0) {
      const previous = text.charCodeAt(offset - 1)
      if (previous >= 0xd800 && previous <= 0xdbff) offset--
    }
    count++
  }
  return offset
}

function compactWhitespace(text: string): string {
  return text.replace(/\s+/gu, ' ').trim()
}

export function searchExcerpt(text: string, startUtf16: number, endUtf16: number): string {
  // Only inspect the excerpt's neighborhood, even for many hits in a long paragraph.
  const matchEnd = Math.min(endUtf16, moveCodePoints(text, startUtf16, SEARCH_EXCERPT_LENGTH))
  const matchLength = Math.max(1, codePointLength(text.slice(startUtf16, matchEnd)))
  const surrounding = Math.max(0, SEARCH_EXCERPT_LENGTH - matchLength)
  const excerptStart = moveCodePoints(text, startUtf16, -Math.floor(surrounding / 2))
  const excerptEnd = moveCodePoints(text, excerptStart, SEARCH_EXCERPT_LENGTH)
  const adjustedStart = moveCodePoints(text, excerptEnd, -SEARCH_EXCERPT_LENGTH)
  const excerpt = compactWhitespace(text.slice(adjustedStart, excerptEnd))
  return `${adjustedStart > 0 ? '…' : ''}${excerpt}${excerptEnd < text.length ? '…' : ''}`
}

export interface SearchExcerptSegment {
  text: string
  hit: boolean
}

/** Match the visible part of a hit after the same clipping and whitespace folding as searchExcerpt. */
export function splitSearchExcerpt(excerpt: string, query: string): SearchExcerptSegment[] {
  const trimmed = query.trim()
  const visible = trimmed.length > SEARCH_EXCERPT_LENGTH
    ? trimmed.slice(0, moveCodePoints(trimmed, 0, SEARCH_EXCERPT_LENGTH)) : trimmed
  const normalized = compactWhitespace(visible)
  if (normalized.length === 0) return [{ text: excerpt, hit: false }]
  const segments: SearchExcerptSegment[] = []
  let cursor = 0
  for (const match of excerpt.matchAll(literalSearchExpression(normalized))) {
    const index = match.index ?? 0
    if (index > cursor) segments.push({ text: excerpt.slice(cursor, index), hit: false })
    segments.push({ text: match[0], hit: true })
    cursor = index + match[0].length
  }
  if (cursor < excerpt.length) segments.push({ text: excerpt.slice(cursor), hit: false })
  return segments.length > 0 ? segments : [{ text: excerpt, hit: false }]
}

// Check once per batch. Let Cancel run early, then give each slice 4 ms
// of actual scan time, excluding time spent waiting for the next event loop turn.
export function createSearchCheckpoint(yieldWork: () => Promise<void>): () => Promise<void> {
  let deadline = 0
  return async () => {
    if (performance.now() < deadline) return
    await yieldWork()
    deadline = performance.now() + 4
  }
}

export async function yieldSearchWork(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}
