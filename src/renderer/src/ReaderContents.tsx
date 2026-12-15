import { memo, type CSSProperties } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { copyIn, type UiLanguage } from '@shared/copy'
import { readerTitle, type ReaderTocItem } from './readers/types'

interface ContentsActions {
  onNavigate: (item: ReaderTocItem, trigger: HTMLButtonElement) => void
  onToggle: (id: string) => void
}

interface ContentsProps extends ContentsActions {
  items: ReaderTocItem[]
  collapsed: ReadonlySet<string>
  currentHref: string | null
  currentTitle: string
  language: UiLanguage
}

interface RowProps extends ContentsActions {
  item: ReaderTocItem
  label: string
  current: boolean
  expanded?: boolean
  language: UiLanguage
}

// Keep the original buttons (and keyboard focus) when another chapter becomes current.
const ContentsRow = memo(function ContentsRow({ item, label, current, expanded, language, onNavigate, onToggle }: RowProps) {
  return (
    <div className="toc-row" style={{ '--toc-depth': Math.min(item.depth, 3) } as CSSProperties}>
      <button
        type="button" className={current ? 'toc-item is-current' : 'toc-item'}
        data-testid="toc-item" data-toc-id={item.id} data-current={current || undefined}
        aria-current={current || undefined} title={label}
        onClick={event => onNavigate(item, event.currentTarget)}
      >
        <span>{label}</span>
      </button>
      {expanded !== undefined && (
        <button
          type="button" className="toc-disclosure" data-testid="toc-disclosure"
          aria-label={copyIn(language, expanded ? 'library.tocCollapseAria' : 'library.tocExpandAria', { title: label })}
          aria-expanded={expanded} onClick={() => onToggle(item.id)}
        >
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
      )}
    </div>
  )
})

// Scroll progress, draft edits and streaming tokens do not change the chapter list.
export const ReaderContents = memo(function ReaderContents({
  items, collapsed, currentHref, currentTitle, language, onNavigate, onToggle
}: ContentsProps) {
  const href = currentHref?.trim()
  let collapsedDepth: number | undefined
  return items.map((item, index) => {
    if (collapsedDepth !== undefined && item.depth > collapsedDepth) return null
    const hasChildren = items[index + 1]?.depth > item.depth
    const expanded = hasChildren ? !collapsed.has(item.id) : undefined
    collapsedDepth = expanded === false ? item.depth : undefined
    const label = readerTitle(item.labelCopy ?? item.label, language)
    const current = currentHref ? item.href.trim() === href : Boolean(currentTitle) && label === currentTitle
    return (
      <ContentsRow key={item.id + '-' + index} item={item} label={label} current={current}
        expanded={expanded} language={language} onNavigate={onNavigate} onToggle={onToggle} />
    )
  })
})
