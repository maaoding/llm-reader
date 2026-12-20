// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BranchButton } from '../../src/renderer/src/BranchButton'
import type { ConversationTab } from '../../src/renderer/src/conversation-session'
import type { WorkbenchRecord } from '../../src/shared/contracts'

const create = vi.fn()
const tab: ConversationTab = { id: 'live', title: '论文', kind: 'live', conversationId: '0', bookId: 'a',
  draft: '未发草稿', scope: 'book', webSearch: 'off', persona: null, selection: null,
  turns: [{ id: 'q1', requestId: '', selection: null, action: 'ask', actionLabel: '提问', question: '分支问题',
    answer: '待检查的观点', model: 'mock', status: 'completed' }] }

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('readerApi', { listRecentBookSessions: async () =>
    Array.from({ length: 20 }, (_, i) => ({ conversationId: String(i), title: '第' + i + '条记录' })) })
  create.mockReset().mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('warns about missing snapshots and the victim, cancels safely, and keeps the original after a save error', async () => {
  render(<BranchButton index={0} source={{ tab, create }} disabled={false} />)
  const trigger = screen.getByTestId('branch-open')
  fireEvent.click(trigger)
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toContain('第19条记录')
  expect(dialog.textContent).toContain('1 轮缺少独立依据')
  expect(dialog.textContent).not.toContain(tab.draft)
  fireEvent.click(screen.getByText('取消'))
  expect(create).not.toHaveBeenCalled()
  create.mockRejectedValueOnce(new Error('save failed'))
  fireEvent.click(trigger)
  fireEvent.click(await screen.findByTestId('branch-confirm'))
  await screen.findByText(/无法创建分支/u)
  expect(create).toHaveBeenCalledWith(tab, 'q1', '19')
  expect(tab.draft).toBe('未发草稿')
})

it('disallows failed and streaming answers and explicitly confirms the remaining workbench books', async () => {
  const record: WorkbenchRecord = { id: 'w', name: '工作台', draft: '', persona: null, bookIds: ['a'],
    createdAt: '', updatedAt: '', webSearch: 'off', turns: [{ id: 'q', question: '比较', answer: '回答',
      model: 'mock', bookIds: ['a', 'b'], status: 'error' }] }
  const control = () => <BranchButton index={0} source={{ workbench: record, create, titles: new Map([['a', '甲']]) }} disabled={false} />
  const view = render(control())
  expect(screen.queryByRole('button')).toBeNull()
  record.turns[0].status = 'streaming'
  view.rerender(control())
  expect(screen.queryByRole('button')).toBeNull()
  record.turns[0].status = 'completed'
  view.rerender(control())
  fireEvent.click(screen.getByTestId('branch-open'))
  expect(create).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('仅用剩余文献创建'))
  await waitFor(() => expect(create).toHaveBeenCalledWith(record, 'q', ['b']))
})
