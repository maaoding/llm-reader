import type { BookFormat, DocumentUnit, NormalizedDocument, TranslationRange, TranslationSource, TranslationTerm } from '@shared/contracts'
import { copy } from '@shared/copy'
import { AppError } from './errors'

export const termKey = (value: string) => value.normalize('NFKC').toLowerCase()
const wordCharacter = /[\p{L}\p{N}\p{M}_]/u
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u

function termPattern(value: string) {
  const key = termKey(value)
  const points = Array.from(key)
  const boundary = (c: string) => wordCharacter.test(c) && !unspaced.test(c)
  const start = boundary(points[0]) ? '(?<![\\p{L}\\p{N}\\p{M}_])' : ''
  const end = boundary(points.at(-1)!) ? '(?![\\p{L}\\p{N}\\p{M}_])' : ''
  return new RegExp(start + key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&') + end, 'u')
}

function invalid(): never {
  throw new AppError('TRANSLATION_RANGE', copy('translation.invalidRange'))
}

/** The cache uses Unicode code points, not JS string indices. A bounding
 * box alone cannot establish which characters belong to a selected page. */
function clipPages(unit: DocumentUnit, from: number, to: number): DocumentUnit | null {
  if (unit.kind === 'table' || unit.sources.some((item) => !item.page || item.precision === 'table' ||
    item.textStart === undefined || item.textEnd === undefined)) return null
  const ordered = [...unit.sources].sort((a, b) => a.textStart! - b.textStart!)
  const points = Array.from(unit.text)
  let end = 0, page = 0
  for (const item of ordered) {
    const start = item.textStart!
    if (item.page! < page || start < end || item.textEnd! <= start || item.textEnd! > points.length ||
      points.slice(end, start).join('').trim()) return null
    end = item.textEnd!
    page = item.page!
  }
  if (points.slice(end).join('').trim()) return null
  const sources = ordered.filter((item) => item.page! >= from && item.page! <= to)
  if (!sources.length) return null
  const start = sources[0].textStart!
  end = sources.at(-1)!.textEnd!
  const text = points.slice(start, end).join('')
  if (!text.trim()) return null
  // A partial paragraph must never overwrite or masquerade as its complete translation.
  return { ...unit, id: 'pdf-part/' + unit.order + '/' + start + '/' + end, text, sources }
}

// Only text actually present in the prepared document can enter a request.
// EPUB navigation entries may have no heading element. Generated spine and page labels are not chapters.
export function translationSources(document: NormalizedDocument, format: BookFormat, glossary: TranslationTerm[], requested?: TranslationRange) {
  const pdf = format === 'pdf'
  const units = document.units.filter((unit) => unit.searchable && unit.text.trim() && unit.sources.length &&
    unit.kind !== 'header' && unit.kind !== 'footer').sort((a, b) => a.order - b.order)
  const headings = new Set<string>(), paragraphs = new Map<string, number>()
  for (const unit of units) {
    if (unit.kind === 'heading' || (format === 'epub' && /^epub-t\d+$/u.test(unit.nodeId))) headings.add(unit.nodeId)
    if (unit.kind !== 'heading') paragraphs.set(unit.id, paragraphs.size + 1)
  }
  const chapterNodes = document.nodes.filter((node) => node.kind === 'section' && headings.has(node.id)).sort((a, b) => a.order - b.order)
  const chapters = chapterNodes.map(({ id, title }) => ({ id, title }))
  const total = pdf ? (document.pageCount ?? 0) : paragraphs.size
  const range: TranslationRange = requested ?? (chapters.length ? { kind: 'chapter', nodeId: chapters[0].id }
    : { kind: pdf ? 'pages' : 'paragraphs', from: 1, to: Math.min(pdf ? 1 : 6, total) })
  let excluded = 0
  const selected: DocumentUnit[] = []
  if (range.kind === 'chapter') {
    const node = chapterNodes.find((item) => item.id === range.nodeId)
    if (!node) invalid()
    const next = chapterNodes.find((item) => item.order > node.order && item.level <= node.level)
    const first = units.findIndex((unit) => unit.nodeId === node.id)
    const end = next ? units.findIndex((unit) => unit.nodeId === next.id) : units.length
    if (first < 0 || end <= first) invalid()
    for (let i = first; i < end; i++) selected.push(units[i])
  } else {
    if (range.kind !== (pdf ? 'pages' : 'paragraphs') || range.to > total || range.from < 1 || range.to < range.from) invalid()
    for (const unit of units) {
      if (!pdf) {
        const index = paragraphs.get(unit.id)
        if (index && index >= range.from && index <= range.to) selected.push(unit)
        continue
      }
      const inside = unit.sources.filter(({ page }) => page && page >= range.from && page <= range.to)
      if (inside.length === unit.sources.length) selected.push(unit)
      else if (inside.length) {
        const part = clipPages(unit, range.from, range.to)
        if (part) selected.push(part)
        else excluded++
      } else if (unit.sources.some(({ page }) => !page) ||
        (unit.sources.some(({ page }) => page! < range.from) && unit.sources.some(({ page }) => page! > range.to))) excluded++
    }
  }
  const patterns = glossary.map((term) => ({ term, pattern: termPattern(term.source) }))
  const rows = selected.map((unit): TranslationSource => {
    const text = termKey(unit.text)
    const pages = unit.sources.flatMap((item) => item.page ? [item.page] : [])
    const page = pages.length ? Math.min(...pages) : undefined
    const lastPage = pages.length ? Math.max(...pages) : undefined
    return {
      id: unit.id, heading: unit.kind === 'heading', source: unit.text,
      anchor: unit.sources.find((item) => item.page === page)?.anchor ?? unit.sources[0].anchor,
      ...(page ? { page, ...(lastPage !== page ? { lastPage } : {}) } : { paragraph: paragraphs.get(unit.id) }),
      terms: patterns.filter(({ pattern }) => pattern.test(text)).map(({ term }) => term)
    }
  })
  return { chapters, total, range, rows, excluded, ocr: pdf && units.some((unit) => /^ocr-p\d+-text$/u.test(unit.id)) }
}
