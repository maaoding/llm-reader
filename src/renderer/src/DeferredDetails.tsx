import { useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'

type Props = Omit<ComponentPropsWithoutRef<'details'>, 'children' | 'open' | 'onToggle'> & {
  summary: ReactNode
  initiallyOpen?: boolean
  children: () => ReactNode
}

/** Mount expensive details on first expansion; retain them afterward to preserve local state. */
export function DeferredDetails({ summary, initiallyOpen, children, ...props }: Props) {
  const [mounted, setMounted] = useState(!!initiallyOpen)
  return <details {...props} open={initiallyOpen || undefined} onToggle={(event) => {
    if (event.currentTarget.open) setMounted(true)
  }}>
    <summary>{summary}</summary>
    {mounted ? children() : null}
  </details>
}
