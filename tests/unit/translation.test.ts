import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BookContextStore } from '../../src/main/book-context-store'
import { AppDatabase } from '../../src/main/database'
import { LlmService } from '../../src/main/llm-service'
import { LibraryService } from '../../src/main/library-service'
import { createBackupPackage, inspectBackup, stageBackup } from '../../src/main/library-backup-files'
import { normalizeOcrPages } from '../../src/main/vision-ocr'
import { normalizeMineruDocument } from '../../src/main/document-normalizer'
import { TranslationService } from '../../src/main/translation-service'
import { translationPlanSchema, translationQuerySchema, translationTermEditSchema } from '../../src/main/schemas'
import type {
  BookFormat, NormalizedDocument, TranslationMode, TranslationProgress, TranslationQuery, TranslationTerm
} from '../../src/shared/contracts'

interface Passage { id: string; source: string; terms: TranslationTerm[]; target: string }
const calls: Passage[] = []
const updates: TranslationProgress[] = []
const progress = (update: TranslationProgress) => { updates.push(update) }
const result = (id: string, translation = '有效译文') => JSON.stringify({ id, translation })
const profiles = ['A', 'B'].map((id) => ({
  id, model: 'model-' + id, baseUrl: 'https://translate.invalid/v1', isActive: id === 'A', hasApiKey: true,
  name: id, updatedAt: 'today', createdAt: 'today', compatibility: 'auto' as const
}))
const provider = {
  getOverview: () => ({ activeProfileId: 'A', profiles }),
  getCredentials: vi.fn((id?: string) => ({ ...profiles.find((p) => p.id === id)!, apiKey: 'fixture' }))
}
let directory: string, store: BookContextStore, service: TranslationService, llm: LlmService
let answer: (input: Passage) => string
const target = '简体中文'
const oldTerm = { source: 'domination', translation: '统治' }
const newTerm = { source: 'domination', translation: '支配' }
function open(path = join(directory, 'current')) {
  store = new BookContextStore(new AppDatabase(join(path, 'reader.sqlite3')))
  llm = new LlmService(provider, async (_url, init) => {
    const body = JSON.parse(String(init?.body))
    const passage: Passage = JSON.parse(body.messages[1].content)
    expect(Object.keys(passage).sort()).toEqual(['id', 'source', 'target', 'terms'])
    calls.push(passage)
    return Response.json({ model: body.model + '-actual', choices: [{ message: { content: answer(passage) }, finish_reason: 'stop' }] })
  })
  service = new TranslationService(store, provider, llm)
}
function restart() {
  service.dispose()
  store.database.close()
  open()
}
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'translation-test-'))
  answer = (item) => result(item.id, '统治者 · ' + (item.terms[0]?.translation ?? '无术语'))
  calls.length = updates.length = 0
  provider.getCredentials.mockClear()
  open()
})
afterEach(async () => {
  service.dispose()
  store.database.close()
  await rm(directory, { recursive: true, force: true })
})

function book(format: BookFormat = 'pdf') {
  const id = randomUUID()
  store.database.insertBook({ id, format, sourceFormat: format, sha256: id.replaceAll('-', '').repeat(2), title: '同名文献', author: null,
    originalName: id, storedName: id, importedAt: '2026-01-01', lastOpenedAt: null, lastLocator: null, progress: 0 })
  return id
}
function prepare(id: string, doc: NormalizedDocument) {
  store.prepare(id, randomUUID(), 'fixture')
  store.cacheDocument(id, doc, doc.nodes.length)
  store.db.prepare("UPDATE book_documents SET status = 'ready' WHERE book_id = ?").run(id)
}
function pages(count: number, text = (i: number) => 'Source page ' + i): TranslationQuery {
  const bookId = book()
  prepare(bookId, normalizeOcrPages(Array.from({ length: count }, (_, i) => text(i + 1))))
  return { bookId, target, range: { kind: 'pages', from: 1, to: count } }
}
function plan(query: TranslationQuery, mode: TranslationMode = 'remaining', profileId = 'A', ids?: string[]) {
  const view = service.read(query)!
  return translationPlanSchema.parse({ ...query, range: view.range, revision: view.revision, mode, profileId, ids })
}
const run = (query: TranslationQuery, mode: TranslationMode = 'remaining', profileId = 'A', ids?: string[]) =>
  service.start(service.preview(plan(query, mode, profileId, ids)).ticket, progress)

it('only sends OCR pages 4 to 8 on explicit confirmation, once, including the references at the end of page 8', async () => {
  const bookId = book()
  const query = { bookId, target, range: { kind: 'pages' as const, from: 4, to: 8 } }
  expect(service.read(query)).toBeNull()
  const text = Array.from({ length: 18 }, (_, i) => 'p' + (i + 1) + (i === 7 ? '\nReferences end' : ''))
  prepare(bookId, normalizeOcrPages(text))
  expect(service.read(query)).toMatchObject({ ocr: true, total: 18, chapters: [], excluded: 0 })
  const first = service.preview(plan(query))
  service.cancel(first.ticket)
  await expect(service.start(first.ticket, progress)).rejects.toThrow()
  const preview = service.preview(plan(query))
  expect(preview.service).toBe('https://translate.invalid')
  expect(preview.rows.map((row) => row.source)).toEqual(text.slice(3, 8))
  expect(provider.getCredentials).not.toHaveBeenCalled()
  expect(calls).toHaveLength(0)
  await service.start(preview.ticket, progress)
  await expect(service.start(preview.ticket, progress)).rejects.toThrow()
  expect(calls.map((item) => item.source)).toEqual(text.slice(3, 8))
  expect(updates.at(-1)?.row).toMatchObject({ page: 8, anchor: 'pdfpos:8:0', result: { model: 'model-A-actual', promptVersion: 1 } })
  const cancelled = service.preview(plan({ bookId, target: 'English', range: { kind: 'pages', from: 1, to: 2 } }))
  service.cancel(cancelled.ticket)
  restart()
  const restored = service.read(translationQuerySchema.parse({ bookId }))!
  expect(restored).toMatchObject({ target, range: query.range })
  expect(restored.rows.filter((row) => row.result)).toHaveLength(5)
  expect(calls).toHaveLength(5)
  prepare(bookId, normalizeOcrPages(['Rebuilt']))
  expect(service.read({ bookId })?.range).toEqual({ kind: 'pages', from: 1, to: 1 })
})

it('does not silently widen page boundaries, accept client text or accept a range from a different format', () => {
  const query = pages(3)
  const doc = store.structure(query.bookId)!
  doc.units[1].sources.push(...doc.units[0].sources)
  prepare(query.bookId, doc)
  const partial = { ...query, range: { kind: 'pages' as const, from: 2, to: 3 } }
  const view = service.read(partial)!
  expect(view.excluded).toBe(1)
  expect(view.rows.map((item) => item.page)).toEqual([3])
  expect(() => service.read({ ...query, range: { kind: 'paragraphs', from: 1, to: 3 } })).toThrow()
  expect(() => service.read({ ...query, range: { kind: 'pages', from: 3, to: 5 } })).toThrow()
  expect(() => service.read({ ...query, range: { kind: 'chapter', nodeId: 'ocr-p1' } })).toThrow()
  expect(translationQuerySchema.safeParse({ ...query, range: { kind: 'pages', from: 3, to: 1 } }).success).toBe(false)
  expect(translationPlanSchema.safeParse({ ...plan(query), source: '外加原文' }).success).toBe(false)
  expect(translationTermEditSchema.safeParse({ bookId: query.bookId, target, before: null, after: { ...oldTerm, source: ' ' } }).success).toBe(false)
  expect(calls).toEqual([])
})

it('clips verified Unicode page offsets and never reuses a partial translation for a full paragraph', async () => {
  const bookId = book()
  const doc = normalizeMineruDocument([{ page_idx: 2, type: 'text', text: '😀前页原文后页' }], 5)
  doc.units[0].sources = [3, 4, 5].map((page, index) => ({
    page, anchor: 'pdfpos:' + page + ':0', precision: 'block' as const,
    textStart: [0, 3, 5][index], textEnd: [3, 5, 7][index]
  }))
  prepare(bookId, doc)
  const part = { bookId, target, range: { kind: 'pages' as const, from: 4, to: 4 } }
  const preview = service.preview(plan(part))
  expect(preview.rows).toMatchObject([{ source: '原文', page: 4, anchor: 'pdfpos:4:0' }])
  await service.start(preview.ticket, progress)
  expect(calls.map((item) => item.source)).toEqual(['原文'])
  expect(service.read(part)?.rows[0].result).toBeDefined()
  expect(service.read({ bookId, target, range: { kind: 'pages', from: 3, to: 5 } })?.rows[0].result).toBeUndefined()
  doc.units[0].sources[1].textStart = 2
  prepare(bookId, doc)
  expect(service.read(part)).toMatchObject({ excluded: 1, rows: [] })
})

it('keeps the chapter boundary and separately retries headings, missing ids, empty text, refusals and source echoes', async () => {
  const bookId = book()
  const doc = normalizeMineruDocument(['Heading', 'A', 'B', 'C', 'D', 'E', 'Second heading', 'F']
    .map((text, i) => ({ page_idx: 0, text, type: [0, 6].includes(i) ? 'title' : 'text' })), 1)
  prepare(bookId, doc)
  const query = { bookId, target, range: { kind: 'chapter' as const, nodeId: doc.nodes[0].id } }
  answer = ({ id, source }) => {
    switch (source) {
      case 'Heading': throw new Error('simulated failure')
      case 'A': return result('missing')
      case 'B': return result(id, ' ')
      case 'C': return result(id, 'I cannot translate this')
      case 'D': return result(id, source)
      default: return result(id, '唯一有效译文')
    }
  }
  await run(query)
  expect(calls.map((item) => item.source)).toEqual(['Heading', 'A', 'B', 'C', 'D', 'E'])
  const saved = service.read(query)!
  expect(saved.ocr).toBe(false)
  expect(saved.rows.filter((row) => row.failed)).toHaveLength(5)
  expect(saved.rows.filter((row) => row.result)).toHaveLength(1)
  expect(saved.rows[0]).toMatchObject({ heading: true, failed: true })
  answer = ({ id }) => result(id)
  await run(query, 'failed')
  expect(calls.slice(6).map((item) => item.source)).toEqual(['Heading', 'A', 'B', 'C', 'D'])
  expect(service.read(query)!.rows.at(-1)?.result?.text).toBe('唯一有效译文')
})

it('flags only 3 of 40 source hits, sends 2 selected units and preserves both the failed and unselected old translations', async () => {
  const query = pages(40, (i) => [4, 6, 29].includes(i) ? 'Domination is possible.' : 'A ruler describes predominations.')
  const edit = { bookId: query.bookId, target }
  service.editTerm({ ...edit, before: null, after: oldTerm })
  service.editTerm({ ...edit, before: null, after: { source: 'other', translation: '其他' } })
  await run(query)
  const before = service.read(query)!
  service.editTerm({ ...edit, before: oldTerm, after: newTerm })
  expect(calls.length).toBe(40)
  const marked = service.read(query)!.rows.filter((item) => item.outdated)
  expect(marked.map((row) => row.page)).toEqual([4, 6, 29])
  expect(() => service.preview(plan(query, 'selected', 'A', [before.rows[1].id]))).toThrow()
  answer = ({ id }) => id === marked[0].id ? result(id, '支配') : ''
  await run(query, 'selected', 'A', [marked[0].id, marked[1].id])
  expect(calls.slice(40).map((item) => [item.id, item.terms])).toEqual(marked.slice(0, 2).map((item) => [item.id, [newTerm]]))
  restart()
  const saved = service.read(query)!
  expect(saved.rows.filter((item) => item.outdated).map((row) => row.page)).toEqual([6, 29])
  expect(saved.rows[3].result?.text).toBe('支配')
  expect(saved.rows[5]).toMatchObject({ failed: true, result: { text: '统治者 · 统治', terms: [oldTerm] } })
  expect(saved.rows.filter((item) => ![4, 6, 29].includes(item.page!))).toEqual(before.rows.filter((item) => !item.terms.length))
  expect(service.read(pages(2))?.glossary).toEqual([])
  expect(service.read({ ...query, target: 'English' })?.glossary).toEqual([])
  expect(() => service.editTerm({ ...edit, before: null, after: { ...oldTerm, source: 'DOMINATION' } })).toThrow()
  const retry = service.preview(plan(query, 'failed'))
  service.cancel(retry.ticket)
  expect(service.read(query)?.rows).toEqual(saved.rows)
  service.editTerm({ ...edit, before: newTerm, after: null })
  expect(service.read(query)!.rows.filter((item) => item.outdated)).toHaveLength(3)
  expect(calls).toHaveLength(42)
})

function pauseNext() {
  let release!: (response: { text: string; model: string }) => void
  const response = new Promise<{ text: string; model: string }>((resolve) => { release = resolve })
  const request = vi.spyOn(llm, 'requestTextWithModel').mockImplementationOnce(async () => response)
  return {
    signal: () => request.mock.calls[0][3],
    finish: () => release({ model: 'old', text: result(JSON.parse(request.mock.calls[0][1][1].content).id, '迟到的译文') })
  }
}

it('continues with a new model for only 8 of 20 passages, ignores a late response and keeps actual per-passage models on restart', async () => {
  const query = pages(20)
  await run({ ...query, range: { kind: 'pages', from: 1, to: 12 } })
  const stopped = pauseNext()
  const old = run(query)
  expect(service.isBusy).toBe(true)
  service.profileChanged('A')
  expect(stopped.signal().aborted).toBe(true)
  const preview = service.preview(plan(query, 'remaining', 'B'))
  expect(preview.rows.map((item) => item.page)).toEqual([13, 14, 15, 16, 17, 18, 19, 20])
  expect(calls).toHaveLength(12)
  await service.start(preview.ticket, progress)
  stopped.finish()
  await old
  expect(calls).toHaveLength(20)
  restart()
  expect(service.isBusy).toBe(false)
  expect(service.read(query)?.rows.map((item) => item.result?.model)).toEqual([
    ...Array(12).fill('model-A-actual'), ...Array(8).fill('model-B-actual')
  ])
  expect(calls).toHaveLength(20)
})

it('requires a separate confirmation to replace a range and retains previous results after failures and cancellation', async () => {
  const query = pages(22)
  const range = { ...query, range: { kind: 'pages' as const, from: 2, to: 21 } }
  await run({ ...query, range: { kind: 'pages', from: 2, to: 13 } })
  const cancelled = service.preview(plan(range, 'all', 'B'))
  expect(cancelled.rows).toHaveLength(20)
  service.cancel(cancelled.ticket)
  expect(calls.length).toBe(12)
  answer = ({ id }) => id === 'ocr-p2-text' ? 'refused' : result(id, '新译文')
  await run(range, 'all', 'B')
  expect(calls.slice(12).map((item) => item.id)).toEqual(cancelled.rows.map((item) => item.id))
  expect(service.read(range)?.rows[0]).toMatchObject({ failed: true, result: { model: 'model-A-actual' } })
  const paused = pauseNext()
  const preview = service.preview(plan(range, 'failed', 'B'))
  const task = service.start(preview.ticket, progress)
  service.cancel(preview.ticket)
  paused.finish()
  await task
  restart()
  expect(service.read(range)?.rows[0]).toMatchObject({ failed: true, result: { model: 'model-A-actual' } })
  expect(service.read(range)?.rows[1].result?.text).toBe('新译文')
  expect(calls).toHaveLength(32)
  await run(range, 'failed', 'A')
  expect(calls).toHaveLength(33)
})

it.each(['term', 'rebuild', 'delete', 'quit'] as const)('does not repopulate data after %s while a response is in flight', async (action) => {
  const query = pages(2, (i) => 'Domination ' + i)
  const { bookId } = query
  service.editTerm({ bookId, target, before: null, after: oldTerm })
  const first = { ...query, range: { kind: 'pages' as const, from: 1, to: 1 } }
  await run(first)
  const before = store.document(bookId)
  const active = pauseNext()
  const running = run(query)
  if (action === 'term') service.editTerm({ bookId, target, before: oldTerm, after: newTerm })
  if (action === 'rebuild') prepare(bookId, normalizeOcrPages(['Domination 2', 'Domination 1']))
  if (action === 'delete') {
    service.cancelBook(bookId)
    store.database.deleteBook(bookId)
  }
  if (action === 'quit') restart()
  active.finish()
  if (action === 'rebuild') await expect(running).rejects.toThrow()
  else {
    await running
    expect(active.signal().aborted).toBe(true)
  }
  if (action === 'delete') {
    expect(store.db.prepare('SELECT * FROM translation_rows').all()).toEqual([])
    expect(store.db.prepare('SELECT * FROM translation_terms').all()).toEqual([])
  } else {
    const saved = service.read(query)!
    if (action !== 'rebuild') expect(store.document(bookId)).toEqual(before)
    expect(saved.rows.filter((item) => item.result)).toHaveLength(action === 'rebuild' ? 0 : 1)
    expect(saved.rows[1]).toMatchObject({ failed: false, result: undefined })
    if (action === 'term') expect(saved.rows[0].outdated).toBe(true)
  }
  expect(calls.length).toBe(1)
})

it('restores the confirmed range, glossary and output from a sanitized backup without a model profile', async () => {
  const root = join(directory, 'current'), out = join(directory, 'backups'), restored = join(directory, 'restored')
  const source = 'Domination remains.'
  const path = join(directory, 'article.txt')
  await writeFile(path, source, 'utf8')
  const library = new LibraryService(store.database, join(root, 'library'))
  const bookId = (await library.importFromPath(path)).book.id
  const anchor = 'txt:0:' + source.length
  prepare(bookId, { version: 2, diagnostics: [],
    nodes: [{ id: 'txt-n0', title: '文本分节', level: 1, order: 0, parentId: null, anchor, kind: 'section' }],
    units: [{ id: 'txt-u0', nodeId: 'txt-n0', order: 0, kind: 'paragraph', text: source, relatedIds: [],
      sources: [{ anchor, precision: 'text', start: 0, end: source.length }], searchable: true }]
  })
  service.editTerm({ bookId, target, before: null, after: newTerm })
  await run({ bookId, target, range: { kind: 'paragraphs', from: 1, to: 1 } })
  const original = service.read({ bookId })
  expect(original?.rows[0].result?.terms).toEqual([newTerm])
  await mkdir(out)
  const backup = join(out, (await createBackupPackage(store.database, root, out, {}, 'fixture')).name)
  await stageBackup(backup, restored, (await inspectBackup(backup)).fingerprint)
  service.dispose()
  store.database.close()
  open(restored)
  expect(store.database.listProviderProfiles()).toEqual([])
  expect(service.read({ bookId })).toEqual(original)
  expect(provider.getCredentials).toHaveBeenCalledOnce()
  expect(calls).toHaveLength(1)
})

it('keeps analysis and semantic indexing untouched, rejects stale previews and does not access credentials', async () => {
  const query = pages(1)
  const { bookId } = query
  const preview = service.preview(plan(query))
  store.db.prepare(`INSERT INTO semantic_indexes (book_id, fingerprint, model, status) VALUES (?, 'old', 'index', 'stale')`).run(bookId)
  store.db.prepare(`INSERT INTO book_analysis (book_id, job_id, profile_id, model, fingerprint, status, session_id)
    VALUES (?, ?, 'A', 'analysis', 'fingerprint', 'stale', ?)`).run(bookId, randomUUID(), randomUUID())
  const snapshot = () => [store.record(bookId), store.structure(bookId), store.db.prepare('SELECT * FROM semantic_indexes').get()]
  const before = snapshot()
  service.editTerm({ bookId, target, before: null, after: oldTerm })
  await expect(service.start(preview.ticket, progress)).rejects.toThrow()
  const updated = service.preview(plan(query))
  service.profileChanged('A')
  await expect(service.start(updated.ticket, progress)).rejects.toThrow()
  expect(provider.getCredentials).not.toHaveBeenCalled()
  await run(query)
  await run(query, 'all')
  expect(snapshot()).toEqual(before)
})
