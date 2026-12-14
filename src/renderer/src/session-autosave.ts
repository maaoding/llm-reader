import type { SessionTabsState } from '@shared/contracts'

/** Keep the last observed value after the deadline. Unrelated renders should
 * neither delay a pending save nor retry a failed one. */
export class SessionAutosave<T> {
  private last?: T
  private timer?: number

  constructor(private readonly same: (a: T, b: T) => boolean) {}

  observe(value: T, save: () => void): void {
    if (this.last !== undefined && this.same(this.last, value)) return
    this.cancel()
    this.last = value
    this.timer = window.setTimeout(() => {
      this.timer = undefined
      save()
    }, 500)
  }

  cancel(): void {
    window.clearTimeout(this.timer)
    this.timer = undefined
    this.last = undefined
  }
}

export function sameSessionTabs(a: SessionTabsState, b: SessionTabsState): boolean {
  return a.activeIndex === b.activeIndex && a.tabs.length === b.tabs.length && a.tabs.every((tab, index) => {
    const other = b.tabs[index]
    return tab.kind === other.kind && tab.bookId === other.bookId && tab.insightId === other.insightId &&
      tab.draft === other.draft && tab.webSearch === other.webSearch
  })
}
