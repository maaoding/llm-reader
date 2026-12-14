interface Snapshot<T> {
  payload: T
  fingerprint?: string
}

interface PendingSave<T> {
  latest: Snapshot<T>
  acknowledged: Snapshot<T> | null
  failed: boolean
  running?: Promise<void>
}

/** Keeps JSON-compatible snapshots until storage acknowledges them. Writes for
 * one key are serialized; edits made during a write replace its queued successor. */
export class PendingSaves<T> {
  private readonly entries = new Map<string, PendingSave<T>>()

  constructor(
    private readonly write: (key: string, payload: T) => Promise<unknown>,
    private readonly onChange: () => void = () => undefined,
    // Only opt in for immutable inputs. Other callers retain defensive copies.
    private readonly sameImmutable?: (a: T, b: T) => boolean
  ) {}

  get pendingCount(): number {
    return [...this.entries.values()].filter((entry) => entry.running || entry.acknowledged !== entry.latest).length
  }

  get pending(): boolean { return this.pendingCount > 0 }
  get failedKeys(): string[] { return [...this.entries].filter(([, entry]) => entry.failed).map(([key]) => key) }
  get failed(): boolean { return this.failedKeys.length > 0 }

  private same(a: Snapshot<T>, b: Snapshot<T>): boolean {
    return a === b || (this.sameImmutable ? this.sameImmutable(a.payload, b.payload) : a.fingerprint === b.fingerprint)
  }

  save(key: string, payload: T): Promise<void> {
    let entry = this.entries.get(key)
    const latest = { payload, fingerprint: this.sameImmutable ? undefined : JSON.stringify(payload) }
    if (entry && this.same(entry.latest, latest)) return this.flush(key, entry)
    if (!this.sameImmutable) latest.payload = structuredClone(payload)
    if (!entry) {
      entry = { latest, acknowledged: null, failed: false }
      this.entries.set(key, entry)
    } else {
      entry.latest = entry.acknowledged && this.same(entry.acknowledged, latest) ? entry.acknowledged : latest
    }
    return this.flush(key, entry)
  }

  /** Retries every pending key, waiting for all keys even if one still fails. */
  async retry(): Promise<void> {
    const results = await Promise.allSettled([...this.entries].map(([key, entry]) => this.flush(key, entry)))
    const failure = results.find((result) => result.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason
  }

  /** A barrier for deletion/clear operations; this never retries a failed save. */
  wait(key: string): Promise<void> { return this.entries.get(key)?.running ?? Promise.resolve() }

  /** Call only after wait(key), and prevent new edits until deletion completes. */
  forget(key: string): void {
    if (this.entries.get(key)?.running) throw new Error('Cannot discard a save while it is running')
    if (this.entries.delete(key)) this.onChange()
  }

  private flush(key: string, entry: PendingSave<T>): Promise<void> {
    if (entry.running) return entry.running
    if (entry.acknowledged === entry.latest) return Promise.resolve()
    // Set running before invoking storage, including storage that throws synchronously.
    const pending = Promise.resolve().then(async () => {
      try {
        while (entry.acknowledged !== entry.latest) {
          const snapshot = entry.latest
          try {
            await this.write(key, snapshot.payload)
            // The user may have edited and then reverted while this write was running.
            entry.acknowledged = this.same(snapshot, entry.latest) ? entry.latest : snapshot
            if (entry.acknowledged === entry.latest) entry.failed = false
          } catch (error) {
            // A rejected write may have reached storage; do not trust the old acknowledgement.
            entry.acknowledged = null
            if (snapshot === entry.latest) {
              entry.failed = true
              throw error
            }
            // A newer edit is already queued. Try it once, without replaying the old snapshot.
          }
          this.onChange()
        }
      } finally {
        // Clear in the same microtask as the final acknowledgement. A separate
        // promise.finally would let a new edit join an already-finished drain.
        if (entry.running === pending) entry.running = undefined
        this.onChange()
      }
    })
    entry.running = pending
    this.onChange()
    return pending
  }
}
