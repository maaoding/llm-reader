/** AbortSignal stays in the renderer. Only a request ID crosses the IPC bridge. */
export async function runCancellableSearch<T>(
  signal: AbortSignal,
  search: (requestId: string) => Promise<T>,
  cancel: (requestId: string) => Promise<void> = window.readerApi.cancelLocalSearch
): Promise<T> {
  signal.throwIfAborted()
  const requestId = crypto.randomUUID()
  const onAbort = () => { void cancel(requestId).catch(() => undefined) }
  signal.addEventListener('abort', onAbort, { once: true })
  try { return await search(requestId) }
  finally { signal.removeEventListener('abort', onAbort) }
}
