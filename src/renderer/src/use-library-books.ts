import { useMemo } from 'react'
import type { BookRecord } from '@shared/contracts'

export function useLibraryBooks(books: readonly BookRecord[], libraryQuery: string, visible: boolean) {
  const { sortedBooks, resumeBook } = useMemo(() => {
    if (!visible) return { sortedBooks: [], resumeBook: null }
    const sortedBooks = [...books].sort(
      (a, b) => (b.lastOpenedAt ?? b.importedAt).localeCompare(a.lastOpenedAt ?? a.importedAt)
    )
    let resumeBook: BookRecord | null = null
    let latestOpenedAt = ''
    for (const book of books) {
      const openedAt = book.lastOpenedAt
      if (!openedAt || openedAt <= latestOpenedAt) continue
      resumeBook = book
      latestOpenedAt = openedAt
    }
    return { sortedBooks, resumeBook }
  }, [books, visible])

  // Fold each field once while editing a search. Replacing the book list
  // invalidates the fields, and clearing the query releases them.
  const query = visible ? libraryQuery.trim().toLocaleLowerCase() : ''
  const searching = !!query
  const fields = useMemo(() => searching ? sortedBooks.map((book) => ({
    book, title: book.title.toLocaleLowerCase(), author: book.author?.toLocaleLowerCase()
  })) : null, [sortedBooks, searching])
  const filteredBooks = useMemo(() => {
    if (!fields) return sortedBooks
    const matches: BookRecord[] = []
    for (const { book, title, author } of fields) {
      if (title.includes(query) || author?.includes(query)) matches.push(book)
    }
    return matches
  }, [fields, sortedBooks, query])
  return { filteredBooks, resumeBook }
}
