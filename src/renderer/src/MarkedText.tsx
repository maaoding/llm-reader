import { type ReactNode } from 'react'
import { literalSearchExpression } from '@shared/reader-search'
import { splitMatches } from './highlight'

export function MarkedText({ value, needle }: { value: string; needle: string }): ReactNode {
  return splitMatches(value, needle).map((segment, index) => (
    segment.hit ? <mark key={index}>{segment.text}</mark> : <span key={index}>{segment.text}</span>
  ))
}

// Keep a distant hit in the visible lines of an archive card. Slice a
// bounded neighborhood before counting code points, even in very long code.
export function MarkedExcerpt({ value, needle, answer = false }: { value: string; needle: string; answer?: boolean }): ReactNode {
  if (!needle || needle.length > value.length) return value
  const prefix = answer ? 32 : 8
  const suffix = answer ? 120 : 60
  if (value.length <= prefix * 2) return <MarkedText value={value} needle={needle} />
  const match = literalSearchExpression(needle).exec(value)
  if (!match) return value
  const end = match.index + match[0].length
  const before = Array.from(value.slice(Math.max(0, match.index - prefix * 2), match.index)).slice(-prefix).join('')
  const after = Array.from(value.slice(end, end + suffix * 2)).slice(0, suffix).join('')
  const excerpt = (before.length < match.index ? '…' : '') + before + match[0] + after + (end + after.length < value.length ? '…' : '')
  return <MarkedText value={excerpt} needle={needle} />
}
