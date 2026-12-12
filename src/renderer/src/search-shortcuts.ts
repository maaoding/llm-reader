export function isFindShortcut(event: KeyboardEvent): boolean {
  return !event.defaultPrevented && !event.isComposing && !event.altKey && !event.shiftKey &&
    (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f'
}

export function focusSearchInput(input: HTMLInputElement | null): void {
  if (!input) return
  input.focus({ preventScroll: true })
  input.select()
}
