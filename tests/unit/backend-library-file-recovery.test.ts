import { createHash, randomUUID } from 'node:crypto'
import { renameSync } from 'node:fs'
import fs, { rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AppDatabase } from '../../src/main/database'
import { LibraryService } from '../../src/main/library-service'

vi.mock('node:fs/promises', async (original) => {
  const io = await original<typeof import('node:fs/promises')>()
  return { ...io, writeFile: vi.fn(io.writeFile), rename: vi.fn(io.rename), rm: vi.fn(io.rm) }
})
vi.mock('node:fs', async (original) => {
  const io = await original<typeof import('node:fs')>()
  return { ...io, renameSync: vi.fn(io.renameSync) }
})

const bytes = Buffer.from('测试正文📚\n'.repeat(10_000))
const storedName = createHash('sha256').update(bytes).digest('hex') + '.txt'
let root: string, directory: string, source: string, destination: string
let database: AppDatabase, library: LibraryService

beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'reader-file-recovery-'))
  directory = join(root, 'library')
  source = join(root, 'source.txt')
  destination = join(directory, storedName)
  await fs.writeFile(source, bytes)
  database = new AppDatabase(join(root, 'reader.sqlite'))
  library = new LibraryService(database, directory)
})

afterEach(async () => {
  vi.resetAllMocks()
  database.close()
  await fs.rm(root, { recursive: true, force: true })
})

it.each(['short write', 'same-size corruption', 'rename'])('keeps a failed %s out of the library and supports retry', async (failure) => {
  if (failure === 'rename') vi.mocked(rename).mockRejectedValueOnce(new Error('EPERM'))
  else vi.mocked(writeFile).mockImplementationOnce(async (path, _data, options) => {
    if (failure === 'short write') {
      await fs.writeFile(path, bytes.subarray(0, 10), options)
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    }
    const damaged = Buffer.from(bytes)
    damaged[damaged.length - 1] ^= 1
    await fs.writeFile(path, damaged, options)
  })
  await expect(library.importFromPath(source)).rejects.toMatchObject({ code: 'BOOK_WRITE_FAILED' })
  expect(database.listBooks()).toEqual([])
  expect(await fs.readdir(directory)).toEqual([])
  const { book } = await library.importFromPath(source)
  expect(Buffer.from((await library.readBook(book.id)).bytes).equals(bytes)).toBe(true)
  expect(await fs.readdir(directory)).toEqual([storedName])
})

it('cleans up a failed SQLite insert and replaces a truncated orphan just once on simultaneous imports', async () => {
  database.connection.exec("CREATE TEMP TRIGGER deny_insert BEFORE INSERT ON books BEGIN SELECT RAISE(ABORT, 'test'); END")
  await expect(library.importFromPath(source)).rejects.toThrow()
  expect(database.listBooks()).toEqual([])
  expect(await fs.readdir(directory)).toEqual([])
  database.connection.exec('DROP TRIGGER deny_insert')
  await fs.writeFile(destination, bytes.subarray(0, 10))
  const [first, second] = await Promise.all([library.importFromPath(source), library.importFromPath(source)])
  expect(first.duplicate).toBe(false)
  expect(second).toEqual({ ...first, duplicate: true })
  expect((await fs.readFile(destination)).equals(bytes)).toBe(true)
  await fs.writeFile(destination, bytes.subarray(0, 10))
  const repair = await library.importFromPath(source)
  expect(repair).toEqual(second)
  expect((await fs.readFile(destination)).equals(bytes)).toBe(true)
})

it.each(['rename', 'cover cleanup', 'SQLite', 'ignored DELETE'])('preserves the original file, book and highlights when deletion fails during %s', async (failure) => {
  const { book } = await library.importFromPath(source)
  library.saveHighlight({ bookId: book.id, quote: '测试', anchor: 'txt:0:2', chapterTitle: '正文' })
  if (failure === 'rename') vi.mocked(renameSync).mockImplementationOnce(() => { throw new Error('EPERM') })
  else if (failure === 'cover cleanup') {
    await fs.mkdir(join(directory, 'covers'))
    await fs.writeFile(join(directory, 'covers', book.id + '.none'), '')
    vi.mocked(rm).mockRejectedValueOnce(new Error('EPERM'))
  } else if (failure === 'ignored DELETE') {
    database.connection.exec('CREATE TEMP TRIGGER deny_delete BEFORE DELETE ON books BEGIN SELECT RAISE(IGNORE); END')
  } else database.connection.exec("CREATE TEMP TRIGGER deny_delete BEFORE DELETE ON books BEGIN SELECT RAISE(ABORT, 'test'); END")
  await expect(library.deleteBook(book.id)).rejects.toMatchObject({ code: 'BOOK_DELETE_FAILED' })
  expect((await fs.readdir(directory)).filter(name => name !== 'covers')).toEqual([storedName])
  expect(Buffer.from((await library.readBook(book.id)).bytes).equals(bytes)).toBe(true)
  expect(library.listHighlights(book.id)).toHaveLength(1)
  database.connection.exec('DROP TRIGGER IF EXISTS deny_delete')
  expect(await library.deleteBook(book.id)).toBe(true)
  expect(database.listBooks()).toEqual([])
  expect((await fs.readdir(directory)).filter(name => name !== 'covers')).toEqual([])
  if (failure === 'cover cleanup') expect(await fs.readdir(join(directory, 'covers'))).toEqual([])
  expect((await fs.readFile(source)).equals(bytes)).toBe(true)
})

it('restores interrupted deletions before commit and removes only owned temporary files', async () => {
  const { book } = await library.importFromPath(source)
  await fs.rename(destination, join(directory, '.llm-delete-' + book.id + '.tmp'))
  await fs.writeFile(join(directory, '.llm-import-' + randomUUID() + '.tmp'), 'partial')
  await fs.writeFile(join(directory, '.llm-import-personal.tmp'), 'untouched')
  database.close()
  database = new AppDatabase(join(root, 'reader.sqlite'))
  library = new LibraryService(database, directory)
  await library.recoverPendingFiles()
  await library.recoverPendingFiles()
  expect((await fs.readdir(directory)).sort()).toEqual(['.llm-import-personal.tmp', storedName])
  expect(Buffer.from((await library.readBook(book.id)).bytes).equals(bytes)).toBe(true)
})

it('keeps a locked staged book for retry and continues restoring other books', async () => {
  const first = await library.importFromPath(source)
  await fs.writeFile(source, '另一份正文')
  const second = await library.importFromPath(source)
  const staged = [first, second].map(({ book }) => ({
    id: book.id, path: join(directory, database.getStoredBook(book.id)!.storedName),
    temporary: join(directory, '.llm-delete-' + book.id + '.tmp')
  }))
  for (const item of staged) await fs.rename(item.path, item.temporary)
  // Simulate a sharing violation on whichever file the OS enumerates first.
  vi.mocked(rename).mockClear().mockRejectedValueOnce(Object.assign(new Error('locked'), { code: 'EPERM' }))
  expect(await library.recoverPendingFiles()).toBe(1)
  const locked = staged.find((item) => item.temporary === vi.mocked(rename).mock.calls[0][0])!
  const other = staged.find((item) => item !== locked)!
  expect((await fs.readdir(directory)).sort()).toEqual([
    '.llm-delete-' + locked.id + '.tmp', database.getStoredBook(other.id)!.storedName
  ].sort())
  await expect(library.readBook(other.id)).resolves.toMatchObject({ book: { id: other.id } })
  expect(await library.recoverPendingFiles()).toBe(0)
  expect(await library.recoverPendingFiles()).toBe(0)
  expect((await fs.readFile(staged[0].path)).equals(bytes)).toBe(true)
  expect(await fs.readFile(staged[1].path, 'utf8')).toBe('另一份正文')
  expect(database.listBooks()).toHaveLength(2)
})

it('retries post-commit cleanup without deleting a later reimport of the same book', async () => {
  const { book } = await library.importFromPath(source)
  vi.mocked(rm).mockRejectedValueOnce(new Error('EBUSY'))
  expect(await library.deleteBook(book.id)).toBe(true)
  expect(database.listBooks()).toEqual([])
  expect(await fs.readdir(directory)).toEqual(['.llm-delete-' + book.id + '.tmp'])
  const next = await library.importFromPath(source)
  expect(next.book.id).not.toBe(book.id)
  await new LibraryService(database, directory).recoverPendingFiles()
  expect(await fs.readdir(directory)).toEqual([storedName])
  expect(Buffer.from((await library.readBook(next.book.id)).bytes).equals(bytes)).toBe(true)
})
