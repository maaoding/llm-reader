// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  BookRecord, ProviderOverview, TranslationPlan, TranslationProgress, TranslationQuery, TranslationRow,
  TranslationTermEdit, TranslationView
} from '../../src/shared/contracts'
import { getCopyLanguage, setCopyLanguage } from '../../src/shared/copy'
import { TranslationPanel } from '../../src/renderer/src/TranslationPanel'

const profiles: ProviderOverview = {
  activeProfileId: 'A', profiles: ['A', 'B'].map((id) => ({
    id, name: 'Profile ' + id, model: 'Model ' + id, isActive: id === 'A', baseUrl: 'https://local.invalid',
    hasApiKey: true, updatedAt: '', createdAt: '', compatibility: 'auto'
  }))
}
const term = { source: 'domination', translation: '支配' }
const source = ['Imagine a ruler who never interferes.', 'They still live under her domination.']
const translations = ['设想一位从不干涉的统治者。', '他们仍生活在她的支配之下。']
function row(i: number): TranslationRow {
  return { id: 'unit' + i, source: source[i], heading: false, anchor: 'pdfpos:' + (7 + i) + ':0',
    page: 7 + i, terms: i ? [term] : [], failed: false, outdated: false }
}
function completed(i: number): TranslationRow {
  return { ...row(i), result: { text: translations[i], model: 'Model A', profileId: 'A', promptVersion: 1,
    requestedModel: 'Model A', terms: i ? [term] : [] } }
}
const page = vi.fn(), onReturn = vi.fn(), prepare = vi.fn()
const read = vi.fn<(query: TranslationQuery) => Promise<TranslationView | null>>()
const preview = vi.fn(async (plan: TranslationPlan) => ({
  ticket: 'ticket', rows: [row(0), row(1)], service: 'https://local.invalid', model: 'Model ' + plan.profileId, target: plan.target
}))
const start = vi.fn<(ticket: string) => Promise<void>>()
const cancel = vi.fn(async () => undefined)
let update: (event: TranslationProgress) => void
let saved: TranslationView
const edit = vi.fn(async ({ after }: TranslationTermEdit) => { saved = { ...saved, glossary: after ? [after] : [] } })
const props = { profiles, onPrepare: prepare, onClose: vi.fn(), onConfigure: vi.fn(), onPage: page, onReturn }
function panel(viewingPage = false, id = 'book') {
  return <TranslationPanel {...props} key={id} book={{ id, format: 'pdf' } as BookRecord} viewingPage={viewingPage} />
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('React', React)
  vi.stubGlobal('readerApi', {
    readTranslation: read, previewTranslation: preview, editTranslationTerm: edit,
    startTranslation: start, cancelTranslation: cancel,
    onTranslationProgress: (listener: typeof update) => { update = listener; return () => undefined }
  })
  saved = { revision: 'version', target: '简体中文', chapters: [], range: { kind: 'pages', from: 7, to: 8 }, glossary: [], total: 18,
    rows: [row(0), row(1)], ocr: true, excluded: 0 }
  read.mockImplementation(async ({ range }) => ({ ...saved, range: range ?? saved.range }))
  start.mockReset().mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function open() {
  fireEvent.click(await screen.findByText('查看范围'))
  await screen.findByText('预览发送内容')
}

it('explains full document preparation before any PDF request and requires a separate manual action', async () => {
  read.mockResolvedValueOnce(null)
  render(panel())
  await screen.findByText(/整份文件.*逐页 OCR.*费用/u)
  expect(prepare).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('本书准备'))
  expect(prepare).toHaveBeenCalledTimes(1)
  expect(preview).not.toHaveBeenCalled()
  expect(start).not.toHaveBeenCalled()
})

it('uses the chosen range and model, previews exact terms, cancels with no request and keeps the second translation aligned after a failure', async () => {
  render(panel())
  fireEvent.change(await screen.findByLabelText('从'), { target: { value: '4' } })
  fireEvent.change(screen.getByLabelText('翻译模型'), { target: { value: 'B' } })
  await open()
  expect(start).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('预览发送内容'))
  await screen.findByText(/https:\/\/local.invalid.*Model B/u)
  expect(preview).toHaveBeenCalledWith(expect.objectContaining({ range: { kind: 'pages', from: 4, to: 8 },
    profileId: 'B', mode: 'remaining' }))
  const items = screen.getAllByRole('article')
  expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual(source)
  expect(items[0].textContent).not.toContain('支配')
  expect(items[1].textContent).toContain('domination → 支配')
  fireEvent.click(screen.getByText('取消'))
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(start).not.toHaveBeenCalled()
  fireEvent.click(await screen.findByRole('button', { name: '预览发送内容' }))
  start.mockImplementationOnce(async () => {
    saved.rows = [{ ...row(0), failed: true }, completed(1)]
    for (const next of saved.rows) update({ ticket: 'ticket', row: next })
  })
  fireEvent.click(await screen.findByText('确认并开始翻译'))
  await screen.findByText(/正文 1\/2/u)
  const result = screen.getAllByRole('article')
  expect(result[0].textContent).toContain('未获得有效译文')
  expect(result[0].textContent).not.toContain(translations[1])
  expect([...result[1].querySelectorAll('p')].map((p) => p.textContent)).toEqual([source[1], translations[1]])
  expect(start).toHaveBeenCalledTimes(1)
})

it('reuses unchanged passages during parent renders and progress but refreshes their localized actions', async () => {
  const readSource = vi.fn(() => source[0])
  saved.rows[0] = { ...row(0), get source() { return readSource() } }
  let finish!: () => void
  start.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
  const view = render(panel())
  await open()
  expect(readSource).toHaveBeenCalled()
  readSource.mockClear()
  view.rerender(panel())
  expect(readSource).not.toHaveBeenCalled()

  fireEvent.click(screen.getByText('预览发送内容'))
  fireEvent.click(await screen.findByText('确认并开始翻译'))
  await screen.findByText('暂停')
  readSource.mockClear()
  act(() => update({ ticket: 'ticket', row: completed(1) }))
  expect(screen.getByText(translations[1])).toBeTruthy()
  expect(readSource).not.toHaveBeenCalled()

  const language = getCopyLanguage()
  try {
    setCopyLanguage('en')
    view.rerender(panel())
    const first = within(screen.getAllByRole('article')[0])
    fireEvent.click(first.getByRole('button', { name: 'View PDF page' }))
    expect(page).toHaveBeenCalledWith(7)
  } finally {
    setCopyLanguage(language)
    await act(async () => finish())
  }
})

it('keeps paragraph order after resizing and switches reading modes at page 8 before a temporary page visit and return', async () => {
  saved.rows = [completed(0), completed(1)]
  const view = render(panel())
  await open()
  const second = () => screen.getAllByRole('article')[1]
  const bounds = (top: number, bottom: number) => ({ top, bottom }) as DOMRect
  const body = view.container.querySelector<HTMLElement>('.translation-body')!
  vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(bounds(50, 450))
  vi.spyOn(screen.getAllByRole('article')[0], 'getBoundingClientRect').mockReturnValue(bounds(-200, 115))
  vi.spyOn(second(), 'getBoundingClientRect').mockReturnValue(bounds(115, 420))
  Object.defineProperties(body, { clientHeight: { value: 400 }, scrollHeight: { value: 900 } })
  body.scrollTop = 500
  for (const [mode, lines] of [['原文', [source[1]]], ['译文', [translations[1]]], ['双语', [source[1], translations[1]]]] as const) {
    fireEvent.click(screen.getByRole('button', { name: mode }))
    expect(document.activeElement).toBe(second())
    expect([...second().querySelectorAll('p')].map((item) => item.textContent)).toEqual(lines)
  }
  body.style.width = '320px'
  fireEvent(window, new Event('resize'))
  expect([...body.querySelectorAll('.translation-text')].map((item) => item.textContent))
    .toEqual([source[0], translations[0], source[1], translations[1]])
  fireEvent.click(within(second()).getByText('查看 PDF 原页'))
  expect(page).toHaveBeenCalledWith(8)
  view.rerender(panel(true))
  expect(screen.queryByRole('article')).toBeNull()
  fireEvent.click(screen.getByText('返回译文'))
  expect(onReturn).toHaveBeenCalledOnce()
  view.rerender(panel())
  expect(document.activeElement).toBe(second())
  expect(start).not.toHaveBeenCalled()
})

it('keeps the reading point while one language is hidden and follows a later manual scroll', async () => {
  saved.rows = [completed(0)]
  const view = render(panel())
  await open()
  const body = view.container.querySelector<HTMLElement>('.translation-body')!
  const article = screen.getByRole('article')
  Object.defineProperties(body, { clientHeight: { value: 300 }, scrollHeight: { value: 2200 } })
  // Without the bilingual indent the translated text takes only 800px.
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const sourceHeight = article.querySelector('.translation-text:not(.is-result)') ? 1000 : 0
    const translationHeight = sourceHeight ? 1000 : 800
    const top = 50 - body.scrollTop
    if (this === body) return new DOMRect(0, 50, 400, 300)
    if (this === article) return new DOMRect(0, top, 400, sourceHeight + translationHeight)
    if (this.classList.contains('is-result')) return new DOMRect(0, top + sourceHeight, 400, translationHeight)
    return new DOMRect(0, top, 400, sourceHeight)
  })
  try {
    body.scrollTop = 1300
    fireEvent.click(screen.getByRole('button', { name: '原文' }))
    expect(body.scrollTop).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '双语' }))
    expect(body.scrollTop).toBe(1300)
    fireEvent.click(screen.getByRole('button', { name: '译文' }))
    expect(body.scrollTop).toBe(240)
    body.scrollTop = 400
    fireEvent.click(screen.getByRole('button', { name: '双语' }))
    expect(body.scrollTop).toBe(1500)
    expect(document.activeElement).toBe(article)
  } finally {
    bounds.mockRestore()
  }
})

it('edits and removes glossary entries locally and explicitly requests only checked outdated rows', async () => {
  saved.rows = [0, 1].map((i) => ({ ...completed(i), outdated: true }))
  render(panel())
  await open()
  fireEvent.click(screen.getByText('术语表'))
  fireEvent.change(screen.getByLabelText('原词'), { target: { value: 'domination' } })
  fireEvent.change(screen.getByLabelText('指定译法'), { target: { value: '统治' } })
  fireEvent.click(screen.getByText('添加术语'))
  fireEvent.click(await screen.findByText('修改'))
  fireEvent.change(screen.getByLabelText('指定译法'), { target: { value: '支配' } })
  fireEvent.click(screen.getByText('保存修改'))
  await screen.findByText('domination → 支配')
  expect(edit).toHaveBeenLastCalledWith({ bookId: 'book', target: '简体中文', before: { ...term, translation: '统治' }, after: term })
  fireEvent.click(screen.getByText('删除'))
  await waitFor(() => expect(screen.queryByText('修改')).toBeNull())
  expect(start).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('返回'))
  fireEvent.click(screen.getAllByRole('checkbox')[1])
  fireEvent.click(screen.getByText('预览发送内容'))
  await screen.findByText('确认并开始翻译')
  expect(preview).toHaveBeenCalledWith(expect.objectContaining({ mode: 'selected', ids: ['unit1'] }))
})

it('pauses on unmount and ignores updates for an old ticket or another book', async () => {
  let release!: () => void
  start.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve }))
  const view = render(panel())
  await open()
  fireEvent.click(screen.getByText('预览发送内容'))
  fireEvent.click(await screen.findByText('确认并开始翻译'))
  await screen.findByText('暂停')
  act(() => update({ ticket: 'stale', row: completed(0) }))
  expect(screen.queryByText(translations[0])).toBeNull()
  const old = update
  view.rerender(panel(false, 'next-book'))
  expect(cancel).toHaveBeenCalledWith('ticket')
  await act(async () => { release(); old({ ticket: 'ticket', row: completed(1) }) })
  await open()
  expect(screen.queryByText(translations[1])).toBeNull()
})
