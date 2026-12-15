// @vitest-environment jsdom

import React, { type ComponentProps } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ReaderContents } from '../../src/renderer/src/ReaderContents'

afterEach(cleanup)

function contents(): ComponentProps<typeof ReaderContents> {
  return {
    items: [
      { id: 'a', href: 'a', label: '第一卷', depth: 0 },
      { id: 'b', href: 'b', label: '引言', depth: 1 },
      { id: 'c', href: 'c', label: '序', depth: 3 },
      { id: 'd', href: 'd', label: '正文', depth: 1 },
      { id: 'e', href: 'e', label: '引言', depth: 0 }
    ],
    collapsed: new Set(), currentHref: ' b ', currentTitle: '引言', language: 'zh',
    onNavigate: vi.fn(), onToggle: vi.fn()
  }
}

it('reuses the list while the parent updates and keeps focus across current chapter changes', () => {
  const props = contents()
  const label = vi.fn(() => '第一卷')
  props.items[0] = { ...props.items[0], get label() { return label() } }
  const { rerender } = render(<ReaderContents {...props} />)
  expect(label).toHaveBeenCalled()
  const [first, second] = screen.getAllByRole('button', { name: '引言' })
  expect(first.getAttribute('aria-current')).toBe('true')
  expect(second.hasAttribute('aria-current')).toBe(false)
  second.focus()
  label.mockClear()
  rerender(<ReaderContents {...props} />)
  expect(label).not.toHaveBeenCalled()
  fireEvent.click(second)
  expect(props.onNavigate).toHaveBeenCalledWith(props.items[4], second)
  rerender(<ReaderContents {...props} currentHref="e" />)
  expect(first.hasAttribute('aria-current')).toBe(false)
  expect(second.getAttribute('aria-current')).toBe('true')
  expect(document.activeElement).toBe(second)
})

it('keeps nested collapse state across skipped depths and shows the next sibling', () => {
  const props = contents()
  const { rerender } = render(<ReaderContents {...props} collapsed={new Set(['b'])} />)
  expect(screen.queryByText('序')).toBeNull()
  expect(screen.getByText('正文')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '折叠第一卷' }))
  expect(props.onToggle).toHaveBeenCalledWith('a')
  expect(props.onNavigate).not.toHaveBeenCalled()
  rerender(<ReaderContents {...props} collapsed={new Set(['a', 'b'])} />)
  expect(screen.getAllByTestId('toc-item').map(node => node.textContent)).toEqual(['第一卷', '引言'])
  rerender(<ReaderContents {...props} collapsed={new Set(['b'])} />)
  expect(screen.getByRole('button', { name: '展开引言' }).getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByText('序')).toBeNull()
  rerender(<ReaderContents {...props} />)
  expect(screen.getByText('序')).toBeTruthy()
})

it('updates translated labels, disclosure names and title fallback without a chapter href', () => {
  const props = contents()
  props.items[0].labelCopy = { key: 'reader.txtFullText' }
  const { rerender } = render(<ReaderContents {...props} currentHref={null} currentTitle="全文" />)
  const button = screen.getByRole('button', { name: '全文' })
  expect(button.getAttribute('aria-current')).toBe('true')
  rerender(<ReaderContents {...props} currentHref={null} currentTitle="Full text" language="en" />)
  expect(button.textContent).toBe('Full text')
  expect(button.getAttribute('aria-current')).toBe('true')
  expect(screen.getByRole('button', { name: 'Collapse Full text' }).getAttribute('aria-expanded')).toBe('true')
})
