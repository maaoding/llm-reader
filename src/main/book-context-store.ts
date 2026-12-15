import type { BookAnalysisFailure, BookAnalysisProgress, BookAnalysisState, BookDocumentState, DocumentDiagnostic, DocumentSection, NormalizedDocument, Passage } from '@shared/contracts'
import { randomUUID } from 'node:crypto'
import { setImmediate as yieldToMain } from 'node:timers/promises'
import type { SectionNote } from '@shared/book-context'
import { characters } from '@shared/book-context'
import { AppDatabase } from './database'
import { DOCUMENT_STRUCTURE_VERSION, MAX_DOCUMENT_CACHE_BYTES, documentUnitBlockPrefix, validateDocument } from '@shared/document-structure'
import type { BookNotesIndex, BookChapterNotesInput, BookChapterNotesPage, BookNotePoint } from '@shared/contracts'
import { copy } from '@shared/copy'
import { AppError } from './errors'
import { z } from 'zod'
import type { PreparedDocumentSearch } from '@shared/contracts'
import { createSearchCheckpoint, literalSearchExpression, normalizeReaderSearchQuery, READER_SEARCH_RESULT_LIMIT, searchExcerpt } from '@shared/reader-search'

const notesCursorSchema = z.object({ bookId: z.string(), chapterId: z.string(), revision: z.string(), ordinal: z.number().int().nonnegative() }).strict()
export const MAX_PASSAGE_LOOKUP = 100

export interface AnalysisRecord {
  session_id: string
  book_id: string; job_id: string; fingerprint: string; profile_id: string; model: string
  status: BookAnalysisState['status']; extraction_done: number; characters: number
  usage_json: string | null; message: string | null; overview: string | null
  progress_json: string | null
}

export interface StoredSection { section: DocumentSection; note: SectionNote | null }
interface SectionMatch {
  chapterIds: string[]
  chapterTitle?: string
  blockIds: string[]
  anchors: string[]
}

export interface DocumentRecord {
  book_id: string; job_id: string; fingerprint: string; embedding_identity: string; version: number
  status: BookDocumentState['status']; characters: number; completed: number; total: number
  message: string | null; has_document: number; diagnostics_json: string
}

/** A future hybrid retriever can implement this interface without changing context assembly. */
export interface BookRetriever {
  search(bookId: string, text: string, limit?: number, chapterIds?: string[], plannedTerms?: string[]): Passage[]
}

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
export function searchTokens(text: string): string {
  const normalized = text.normalize('NFKC').toLocaleLowerCase()
  const terms: string[] = []
  for (const part of segmenter.segment(normalized)) if (part.isWordLike) terms.push(part.segment)
  for (const run of normalized.match(/\p{Script=Han}{2,}/gu) ?? []) {
    const points = Array.from(run)
    for (let index = 0; index < points.length - 1; index++) terms.push(points[index] + points[index + 1])
  }
  return terms.join(' ')
}

function mapPassage(row: Record<string, unknown>): Passage {
  return { ...(row.metadata_json ? JSON.parse(String(row.metadata_json)) as Passage : {}), id: String(row.block_id), blockId: String(row.block_id), text: String(row.text), anchor: String(row.anchor), chapterTitle: String(row.chapter_title), chapterId: String(row.chapter_id) }
}

export class BookContextStore implements BookRetriever {
  constructor(readonly database: AppDatabase) {}
  get db() { return this.database.connection }

  record(bookId: string): AnalysisRecord | undefined {
    return this.db.prepare('SELECT * FROM book_analysis WHERE book_id = ?').get(bookId) as unknown as AnalysisRecord | undefined
  }

  document(bookId: string): DocumentRecord | undefined {
    // Status and identity checks must not materialize the potentially large document cache.
    return this.db.prepare(`SELECT book_id, job_id, fingerprint, embedding_identity, version, status,
      characters, completed, total, message, diagnostics_json, document_json IS NOT NULL AS has_document
      FROM book_documents WHERE book_id = ?`).get(bookId) as unknown as DocumentRecord | undefined
  }

  documentState(bookId: string): BookDocumentState {
    const row = this.document(bookId)
    return row ? { status: row.status, jobId: row.job_id, version: row.version, characters: row.characters,
      completed: row.completed, total: row.total, diagnostics: JSON.parse(row.diagnostics_json) as DocumentDiagnostic[],
      ...(row.message ? { message: row.message } : {}) }
      : { status: 'empty', jobId: '', version: DOCUMENT_STRUCTURE_VERSION, characters: 0, completed: 0, total: 0, diagnostics: [] }
  }

  prepare(bookId: string, jobId: string, fingerprint: string, version = DOCUMENT_STRUCTURE_VERSION): void {
    const notes = this.record(bookId)
    const index = this.db.prepare('SELECT fingerprint, model FROM semantic_indexes WHERE book_id = ?').get(bookId)
    this.db.exec('BEGIN')
    try {
      this.db.prepare('DELETE FROM book_analysis WHERE book_id = ?').run(bookId)
      this.db.prepare('DELETE FROM book_documents WHERE book_id = ?').run(bookId)
      this.db.prepare("INSERT INTO book_documents(book_id, job_id, fingerprint, embedding_identity, version, status) VALUES (?, ?, ?, ?, ?, 'preparing')")
        .run(bookId, jobId, fingerprint, fingerprint, version)
      if (notes) this.db.prepare(`INSERT INTO book_analysis(book_id, job_id, fingerprint, profile_id, model, status, session_id, extraction_done)
        VALUES (?, ?, ?, ?, ?, 'stale', ?, 1)`).run(bookId, jobId, notes.fingerprint, notes.profile_id, notes.model, randomUUID())
      if (index) this.db.prepare("INSERT INTO semantic_indexes(book_id, fingerprint, model, status) VALUES (?, ?, ?, 'stale')").run(bookId, index.fingerprint, index.model)
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  cacheDocument(bookId: string, document: NormalizedDocument, total: number): void {
    validateDocument(document)
    const serialized = JSON.stringify(document)
    if (Buffer.byteLength(serialized, 'utf8') > MAX_DOCUMENT_CACHE_BYTES) throw new Error(copy('error.documentCacheLimit'))
    this.db.prepare('UPDATE book_documents SET document_json = ?, diagnostics_json = ?, total = ? WHERE book_id = ?')
      .run(serialized, JSON.stringify(document.diagnostics), total, bookId)
  }

  structure(bookId: string): NormalizedDocument | null {
    const row = this.db.prepare('SELECT document_json FROM book_documents WHERE book_id = ?').get(bookId)
    return row?.document_json ? JSON.parse(String(row.document_json)) as NormalizedDocument : null
  }

  chapterDirectory(bookId: string): Array<{ id: string; title: string; parentId?: string | null }> {
    // Planning needs only headings; keep the cached original text inside SQLite.
    const row = this.db.prepare("SELECT json_extract(document_json, '$.nodes') AS nodes FROM book_documents WHERE book_id = ?").get(bookId)
    if (row?.nodes) return (JSON.parse(String(row.nodes)) as NormalizedDocument['nodes'])
      .filter((node) => node.kind === 'section').map((node) => ({ id: node.id, title: node.title, parentId: node.parentId }))
    const rows = this.db.prepare('SELECT chapter_id, chapter_title FROM book_sections WHERE book_id = ? ORDER BY ordinal').all(bookId)
    // Legacy chapters keep their first position and the last stored title, as before.
    return [...new Map(rows.map((row) => [String(row.chapter_id), { id: String(row.chapter_id), title: String(row.chapter_title) }])).values()]
  }

  /** Search local prepared text only; never start OCR or send the query to a provider. */
  async searchDocument(bookId: string, value: string, signal?: AbortSignal): Promise<PreparedDocumentSearch> {
    const unavailable: PreparedDocumentSearch = { available: false, results: [] }
    if (signal?.aborted) return unavailable
    const book = this.database.getStoredBook(bookId)
    if (!book) throw new AppError('BOOK_NOT_FOUND', copy('error.bookNotFound'))
    const query = normalizeReaderSearchQuery(value)
    if (!query) throw new AppError('INVALID_SEARCH', copy('reader.searchInvalid'))
    if (book.format !== 'pdf') return unavailable
    const row = this.document(bookId)
    if (row?.status !== 'ready' || row.version !== DOCUMENT_STRUCTURE_VERSION) return unavailable
    const document = this.structure(bookId)
    if (!document) return unavailable
    const results: PreparedDocumentSearch['results'] = []
    const expression = literalSearchExpression(query)
    const checkpoint = createSearchCheckpoint(yieldToMain)
    let visited = 0
    for (const unit of [...document.units].sort((a, b) => a.order - b.order)) {
      if (!unit.searchable) continue
      for (const match of unit.text.matchAll(expression)) {
        const source = unit.sources.find((item) => item.textStart !== undefined && item.textEnd !== undefined && item.textStart <= match.index && item.textEnd > match.index) ?? unit.sources[0]
        if (!source?.page || !Number.isInteger(source.page) || source.page < 1 || (document.pageCount && source.page > document.pageCount)) continue
        results.push({ anchor: `pdfpos:${source.page}:0`, chapterTitle: copy('knowledge.pdfPage', { page: source.page }), excerpt: searchExcerpt(unit.text, match.index, match.index + match[0].length) })
        if (results.length >= READER_SEARCH_RESULT_LIMIT) break
      }
      if (results.length >= READER_SEARCH_RESULT_LIMIT) break
      if (++visited % 16 === 0) {
        await checkpoint()
        if (signal?.aborted) return unavailable
      }
    }
    // A rebuild or deletion may have started while yielding to the main process.
    const current = this.db.prepare('SELECT job_id, status FROM book_documents WHERE book_id = ?').get(bookId)
    return current?.job_id === row.job_id && current.status === 'ready' ? { available: true, results } : unavailable
  }

  resetNotes(bookId: string, jobId: string, profileId: string, model: string, fingerprint: string, sessionId = randomUUID()): void {
    this.db.exec('BEGIN')
    try {
      this.db.prepare('DELETE FROM book_analysis WHERE book_id = ?').run(bookId)
      this.db.prepare('UPDATE book_sections SET note_json = NULL WHERE book_id = ?').run(bookId)
      this.db.prepare("UPDATE book_fts SET aliases = '' WHERE rowid IN (SELECT id FROM book_blocks WHERE book_id = ?)").run(bookId)
      this.db.prepare(`INSERT INTO book_analysis(book_id, job_id, fingerprint, profile_id, model, status, session_id, extraction_done, characters)
        VALUES (?, ?, ?, ?, ?, 'analyzing', ?, 1, ?)`).run(bookId, jobId, fingerprint, profileId, model, sessionId, this.document(bookId)?.characters ?? 0)
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  state(bookId: string): BookAnalysisState {
    const record = this.record(bookId)
    const document = this.documentState(bookId)
    if (!record) return { bookId, jobId: '', status: 'empty', profileId: '', model: '', sections: document.completed, completedSections: 0, characters: document.characters, document }
    const { total, covered } = this.coverage(bookId)
    const chapters = this.db.prepare(`SELECT count(DISTINCT chapter_id) AS total,
      count(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM book_summaries n WHERE n.book_id = s.book_id AND n.node_id = 'chapter-' || s.chapter_id || '-final') THEN chapter_id END) AS done
      FROM book_sections s WHERE book_id = ?`).get(bookId)!
    const inferred: BookAnalysisProgress = covered < total
      ? { stage: 'sections', completed: covered, total }
      : Number(chapters.done) < Number(chapters.total)
        ? { stage: 'chapters', completed: Number(chapters.done), total: Number(chapters.total) }
        : { stage: 'overview', completed: record.status === 'ready' ? 1 : 0, total: 1 }
    const failures = this.db.prepare('SELECT failure_json FROM book_analysis_failures WHERE book_id = ? ORDER BY id DESC LIMIT 10').all(bookId)
      .map((row) => JSON.parse(String(row.failure_json)) as BookAnalysisFailure)
    return { bookId, jobId: record.job_id, status: record.status, profileId: record.profile_id, model: record.model, sections: total, completedSections: covered, characters: document.characters, document,
      ...(record.extraction_done ? { progress: record.progress_json ? JSON.parse(record.progress_json) as BookAnalysisProgress : inferred } : {}),
      ...(failures.length ? { failures } : {}),
      ...(record.message ? { message: record.message } : {}), ...(record.usage_json ? { usage: JSON.parse(record.usage_json) as BookAnalysisState['usage'] } : {}) }
  }

  progress(bookId: string, progress: BookAnalysisProgress): void {
    this.db.prepare('UPDATE book_analysis SET progress_json = ? WHERE book_id = ?').run(JSON.stringify(progress), bookId)
  }

  recordFailure(bookId: string, nodeId: string, failure: BookAnalysisFailure): void {
    // Only safe diagnostics and counts are stored, never provider bodies or credentials.
    this.db.prepare('INSERT INTO book_analysis_failures(book_id, node_id, failure_json) VALUES (?, ?, ?)').run(bookId, nodeId, JSON.stringify(failure))
    this.db.prepare('DELETE FROM book_analysis_failures WHERE book_id = ? AND id NOT IN (SELECT id FROM book_analysis_failures WHERE book_id = ? ORDER BY id DESC LIMIT 10)').run(bookId, bookId)
  }

  reset(bookId: string, jobId: string, profileId: string, model: string, fingerprint: string, sessionId: string = randomUUID()): void {
    // Legacy fixture/import helper. Runtime operations use prepare() and resetNotes() independently.
    this.prepare(bookId, jobId, fingerprint, 1)
    this.db.exec('BEGIN')
    try {
      this.db.prepare('DELETE FROM book_analysis WHERE book_id = ?').run(bookId)
      this.db.prepare('INSERT INTO book_analysis(book_id, job_id, profile_id, model, fingerprint, status, session_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(bookId, jobId, profileId, model, fingerprint, 'extracting', sessionId)
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  status(bookId: string, status: BookAnalysisState['status'], message: string | null = null): void {
    this.db.prepare('UPDATE book_analysis SET status = ?, message = ? WHERE book_id = ?').run(status, message, bookId)
    if (status === 'ready') this.db.prepare("UPDATE book_documents SET status = 'ready' WHERE book_id = ? AND version = 1").run(bookId)
  }

  append(bookId: string, sections: DocumentSection[]): void {
    this.db.exec('BEGIN')
    try {
      const insertSection = this.db.prepare('INSERT INTO book_sections(book_id, section_id, chapter_id, chapter_title, ordinal, content_json) VALUES (?, ?, ?, ?, ?, ?)')
      const insertBlock = this.db.prepare('INSERT INTO book_blocks(book_id, block_id, section_id, chapter_id, chapter_title, ordinal, text, anchor, metadata_json, searchable) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      const insertFts = this.db.prepare('INSERT INTO book_fts(rowid, title, body, aliases) VALUES (?, ?, ?, ?)')
      const titleTokens = new Map<string, string>()
      let added = 0
      for (const section of sections) {
        insertSection.run(bookId, section.id, section.chapterId, section.chapterTitle, section.order, JSON.stringify(section))
        for (const [index, block] of section.blocks.entries()) {
          const result = insertBlock.run(bookId, block.id, section.id, section.chapterId, section.chapterTitle,
            section.order * 48 + index, block.text, block.anchor, JSON.stringify(block), block.searchable === false ? 0 : 1)
          if (block.searchable !== false) {
            const title = block.headingPath?.join(' / ') ?? section.chapterTitle
            let tokens = titleTokens.get(title)
            if (tokens === undefined) { tokens = searchTokens(title); titleTokens.set(title, tokens) }
            insertFts.run(result.lastInsertRowid, tokens, searchTokens(block.text), '')
          }
          added += characters(block.text)
        }
      }
      this.db.prepare('UPDATE book_analysis SET characters = characters + ? WHERE book_id = ?').run(added, bookId)
      this.db.prepare('UPDATE book_documents SET characters = characters + ?, completed = completed + ?, total = max(total, completed + ?) WHERE book_id = ?').run(added, sections.length, sections.length, bookId)
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  sections(bookId: string): StoredSection[] {
    const rows = this.db.prepare('SELECT content_json, note_json FROM book_sections WHERE book_id = ? ORDER BY ordinal').all(bookId)
    return rows.map((row) => ({ section: JSON.parse(String(row.content_json)) as DocumentSection, note: row.note_json ? JSON.parse(String(row.note_json)) as SectionNote : null }))
  }

  coverage(bookId: string): { total: number; covered: number } {
    const row = this.db.prepare('SELECT count(*) AS total, count(note_json) AS covered FROM book_sections WHERE book_id = ?').get(bookId)!
    return { total: Number(row.total), covered: Number(row.covered) }
  }

  matchingNotes(bookId: string, match: SectionMatch): Array<{ chapterId: string; chapterTitle: string; note: SectionNote | null }> {
    const rows = this.db.prepare(`SELECT chapter_id, chapter_title, note_json FROM book_sections
      WHERE book_id = :bookId AND (
        chapter_id IN (SELECT value FROM json_each(:chapters)) OR chapter_title = :title
        OR section_id IN (SELECT section_id FROM book_blocks WHERE book_id = :bookId AND block_id IN (SELECT value FROM json_each(:blocks)))
        OR (:hasAnchors AND section_id IN (
          SELECT section_id FROM book_blocks WHERE book_id = :bookId AND anchor IN (SELECT value FROM json_each(:anchors))
        ))
      ) ORDER BY ordinal`).all({
      bookId, chapters: JSON.stringify(match.chapterIds), title: match.chapterTitle ?? null, blocks: JSON.stringify(match.blockIds),
      hasAnchors: Number(match.anchors.length > 0), anchors: JSON.stringify(match.anchors)
    })
    return rows.map((row) => ({ chapterId: String(row.chapter_id), chapterTitle: String(row.chapter_title),
      note: row.note_json ? JSON.parse(String(row.note_json)) as SectionNote : null }))
  }

  firstChapterSources(bookId: string): Map<string, string[]> {
    // SQLite returns the other columns from the row with min(ordinal).
    // Keep a missing first note instead of substituting a later one.
    const rows = this.db.prepare(`SELECT chapter_id, min(ordinal), coalesce(
        json_extract(note_json, '$.claims[0].sourceIds'), json_extract(note_json, '$.concepts[0].sourceIds')
      ) AS source_ids FROM book_sections WHERE book_id = ? GROUP BY chapter_id`).all(bookId)
    return new Map(rows.flatMap((row) => row.source_ids
      ? [[String(row.chapter_id), JSON.parse(String(row.source_ids)) as string[]]] : []))
  }

  private notesRevision(bookId: string): string {
    if (!this.database.getStoredBook(bookId)) throw new AppError('BOOK_NOT_FOUND', copy('error.bookNotFound'))
    return `${this.document(bookId)?.job_id ?? ''}/${this.record(bookId)?.job_id ?? ''}`
  }

  notesIndex(bookId: string): BookNotesIndex {
    const revision = this.notesRevision(bookId)
    const rows = this.db.prepare(`SELECT chapter_id, chapter_title, min(ordinal) AS first_ordinal,
      count(*) AS total, count(note_json) AS completed,
      json_extract(content_json, '$.blocks[0].headingPath') AS heading_path
      FROM book_sections WHERE book_id = ? GROUP BY chapter_id ORDER BY first_ordinal`).all(bookId)
    return { bookId, revision, overview: this.record(bookId)?.overview || null,
      chapters: rows.map((row) => ({ id: String(row.chapter_id), title: String(row.chapter_title),
        headingPath: row.heading_path ? JSON.parse(String(row.heading_path)) as string[] : [],
        completed: Number(row.completed), total: Number(row.total) })) }
  }

  chapterNotes(input: BookChapterNotesInput): BookChapterNotesPage {
    const { bookId, chapterId } = input
    const revision = this.notesRevision(bookId)
    let after = -1
    if (input.cursor) {
      let cursor: z.infer<typeof notesCursorSchema>
      try { cursor = notesCursorSchema.parse(JSON.parse(Buffer.from(input.cursor, 'base64url').toString('utf8'))) }
      catch { throw new AppError('INVALID_INPUT', copy('error.invalidInput')) }
      if (cursor.bookId !== bookId || cursor.chapterId !== chapterId || cursor.revision !== revision) {
        throw new AppError('NOTES_CHANGED', copy('notes.changed'))
      }
      after = cursor.ordinal
    }
    if (!this.db.prepare('SELECT 1 FROM book_sections WHERE book_id = ? AND chapter_id = ? LIMIT 1').get(bookId, chapterId)) {
      throw new AppError('NOTES_CHANGED', copy('notes.changed'))
    }
    const rows = this.db.prepare(`SELECT section_id, ordinal, content_json, note_json FROM book_sections
      WHERE book_id = ? AND chapter_id = ? AND note_json IS NOT NULL AND ordinal > ? ORDER BY ordinal LIMIT 11`).all(bookId, chapterId, after)
    const sourceQuery = this.db.prepare('SELECT * FROM book_blocks WHERE book_id = ? AND chapter_id = ? AND block_id = ?')
    const notes = rows.slice(0, 10).map((row) => {
      const section = JSON.parse(String(row.content_json)) as DocumentSection
      const note = JSON.parse(String(row.note_json)) as SectionNote
      const allowed = new Set(section.blocks.map((block) => block.id))
      const cache = new Map<string, Passage | undefined>()
      const point = (value: { text: string; sourceIds: string[]; term?: string; aliases?: string[] }): BookNotePoint => {
        const ids = [...new Set(value.sourceIds)]
        const sources = ids.flatMap((id) => {
          if (!allowed.has(id)) return []
          if (!cache.has(id)) {
            const source = sourceQuery.get(bookId, chapterId, id)
            cache.set(id, source ? mapPassage(source) : undefined)
          }
          return cache.get(id) ? [cache.get(id)!] : []
        })
        return { text: value.text, sources, missingSources: !ids.length || sources.length !== ids.length,
          ...(value.term ? { term: value.term, aliases: value.aliases } : {}) }
      }
      return { id: String(row.section_id), summary: note.summary, claims: note.claims.map(point), conditions: note.conditions.map(point),
        exceptions: note.exceptions.map(point), concepts: note.concepts.map(point) }
    })
    return { bookId, chapterId, revision, summary: this.summary(bookId, `chapter-${chapterId}-final`), notes,
      ...(rows.length > 10 ? { nextCursor: Buffer.from(JSON.stringify({ bookId, chapterId, revision, ordinal: Number(rows[9].ordinal) })).toString('base64url') } : {}) }
  }

  saveNote(bookId: string, sectionId: string, note: SectionNote): void {
    this.db.exec('BEGIN')
    try {
      this.db.prepare('UPDATE book_sections SET note_json = ? WHERE book_id = ? AND section_id = ?').run(JSON.stringify(note), bookId, sectionId)
      for (const concept of note.concepts) {
        const aliases = searchTokens([concept.term, ...concept.aliases].join(' '))
        for (const id of concept.sourceIds) this.db.prepare('UPDATE book_fts SET aliases = aliases || ? WHERE rowid IN (SELECT id FROM book_blocks WHERE book_id = ? AND block_id = ?)').run(` ${aliases}`, bookId, id)
      }
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  search(bookId: string, text: string, limit = 24, chapterIds: string[] = [], plannedTerms: string[] = []): Passage[] {
    // A long question or planning phrase must not consume the whole budget before
    // translated terms and aliases are considered. Without a plan, retain the old order.
    const groups = [text, ...plannedTerms.slice(0, 8)].map((value) =>
      [...new Set(searchTokens(value).split(' ').filter((term) => term.length > 1 || /\p{Script=Han}/u.test(term)))])
    const terms = new Set<string>()
    for (let index = 0; terms.size < 64 && groups.some((group) => index < group.length); index++) {
      for (const group of groups) {
        if (group[index]) terms.add(group[index])
        if (terms.size === 64) break
      }
    }
    if (!terms.size) return []
    const query = [...terms].map((term) => `"${term.replaceAll('"', '""')}"`).join(' OR ')
    const chapters = chapterIds.slice(0, 6)
    const boost = chapters.length ? `CASE WHEN b.chapter_id IN (${chapters.map(() => '?').join(',')}) THEN 1.25 ELSE 1 END` : '1'
    return this.db.prepare(`SELECT b.* FROM book_fts JOIN book_blocks b ON b.id = book_fts.rowid
      WHERE book_fts MATCH ? AND b.book_id = ? AND b.searchable = 1 ORDER BY bm25(book_fts, 3, 1, 3) * (${boost}), b.ordinal LIMIT ?`).all(query, bookId, ...chapters, limit).map(mapPassage)
  }

  passages(bookId: string, blockIds: string[]): Passage[] {
    const ids = blockIds.slice(0, MAX_PASSAGE_LOOKUP)
    const byId = new Map(this.passagesInReadingOrder(bookId, ids).map((passage) => [passage.blockId, passage]))
    return ids.flatMap((id) => byId.get(id) ?? [])
  }

  passagesInReadingOrder(bookId: string, blockIds: string[]): Passage[] {
    if (!blockIds.length) return []
    return this.db.prepare(`SELECT * FROM book_blocks WHERE book_id = ? AND searchable = 1
      AND block_id IN (SELECT value FROM json_each(?)) ORDER BY ordinal, id`).all(bookId, JSON.stringify(blockIds)).map(mapPassage)
  }

  passageAt(bookId: string, anchor: string, text: string): Passage | undefined {
    const row = this.db.prepare(`SELECT * FROM book_blocks WHERE book_id = ? AND anchor = ? AND text = ? AND searchable = 1
      ORDER BY ordinal, id LIMIT 1`).get(bookId, anchor, text)
    return row && mapPassage(row)
  }

  originals(bookId: string): Passage[] {
    return this.db.prepare('SELECT * FROM book_blocks WHERE book_id = ? AND searchable = 1 ORDER BY ordinal').all(bookId).map(mapPassage)
  }

  private adjacentPassages(bookId: string, hit: Passage): Passage[] {
    const position = this.db.prepare('SELECT ordinal, id FROM book_blocks WHERE book_id = ? AND block_id = ? AND searchable = 1')
      .get(bookId, hit.blockId ?? null)
    const rows = position ? [
      this.db.prepare(`SELECT * FROM book_blocks WHERE book_id = ? AND searchable = 1 AND (ordinal, id) < (?, ?)
        ORDER BY ordinal DESC, id DESC LIMIT 1`).get(bookId, position.ordinal, position.id),
      this.db.prepare(`SELECT * FROM book_blocks WHERE book_id = ? AND searchable = 1 AND (ordinal, id) > (?, ?)
        ORDER BY ordinal, id LIMIT 1`).get(bookId, position.ordinal, position.id)
    ] : [this.db.prepare('SELECT * FROM book_blocks WHERE book_id = ? AND searchable = 1 ORDER BY ordinal, id LIMIT 1').get(bookId)]
    return rows.flatMap((row) => row ? [mapPassage(row)] : []).filter((passage) => passage.unitId === hit.unitId)
  }

  private linkedPassages(bookId: string, ids: string[], seen: Set<Passage['blockId']>, limit: number): Passage[] {
    if (!ids.length) return []
    // Structured blocks use a unit ID plus a numeric suffix. Use the existing
    // (book_id, block_id) index and verify the unit ID for overlapping prefixes.
    const ranges = [...new Set(ids)].map((id) => {
      const prefix = documentUnitBlockPrefix(id)
      return { id, start: prefix + '0', end: prefix + ':' }
    })
    return this.db.prepare(`SELECT b.* FROM json_each(?) AS units CROSS JOIN book_blocks b
      WHERE b.book_id = ? AND b.searchable = 1
        AND b.block_id >= json_extract(units.value, '$.start') AND b.block_id < json_extract(units.value, '$.end')
        AND json_extract(b.metadata_json, '$.unitId') = json_extract(units.value, '$.id')
        AND b.block_id NOT IN (SELECT value FROM json_each(?) WHERE value IS NOT NULL)
      ORDER BY b.ordinal, b.id LIMIT ?`).all(JSON.stringify(ranges), bookId, JSON.stringify([...seen]), limit).map(mapPassage)
  }

  related(bookId: string, hits: Passage[], limit = 12): Passage[] {
    const unitIds = [...new Set(hits.flatMap((hit) => hit.unitId === undefined ? [] : [hit.unitId]))]
    if (!unitIds.length || limit <= 0) return []
    const rows = this.db.prepare(`SELECT json_extract(unit.value, '$.id') AS id, json_extract(unit.value, '$.relatedIds') AS links
      FROM book_documents d, json_each(d.document_json, '$.units') AS unit
      WHERE d.book_id = ? AND json_extract(unit.value, '$.id') IN (SELECT value FROM json_each(?))`)
      .all(bookId, JSON.stringify(unitIds))
    const byUnit = new Map(rows.map((row) => [String(row.id), JSON.parse(String(row.links ?? '[]')) as string[]]))
    const seen = new Set(hits.map((hit) => hit.blockId))
    const result: Passage[] = []
    for (const hit of hits) {
      const links = byUnit.get(hit.unitId ?? '')
      if (!links) continue
      const linked = this.linkedPassages(bookId, links, seen, limit - result.length)
      const candidates = linked.length === limit - result.length ? linked : [...linked, ...this.adjacentPassages(bookId, hit)]
      for (const passage of candidates) {
        if (seen.has(passage.blockId)) continue
        seen.add(passage.blockId)
        result.push({ ...passage, evidenceRole: 'extension' })
        if (result.length === limit) return result
      }
    }
    return result
  }

  summary(bookId: string, nodeId: string): string | null {
    const row = this.db.prepare('SELECT summary FROM book_summaries WHERE book_id = ? AND node_id = ?').get(bookId, nodeId)
    return row ? String(row.summary) : null
  }

  summaries(bookId: string, nodeIds: string[]): Map<string, string> {
    if (!nodeIds.length) return new Map()
    const rows = this.db.prepare(`SELECT node_id, summary FROM book_summaries WHERE book_id = ?
      AND node_id IN (SELECT value FROM json_each(?))`).all(bookId, JSON.stringify(nodeIds))
    return new Map(rows.map((row) => [String(row.node_id), String(row.summary)]))
  }

  saveSummary(bookId: string, nodeId: string, summary: string): void {
    this.db.prepare('INSERT OR REPLACE INTO book_summaries(book_id, node_id, summary) VALUES (?, ?, ?)').run(bookId, nodeId, summary)
  }
}
