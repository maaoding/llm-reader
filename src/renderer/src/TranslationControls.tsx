import { useRef, useState } from 'react'
import type { ProviderOverview, TranslationRange, TranslationTerm, TranslationView } from '@shared/contracts'
import { copy } from '@shared/copy'
import { providerIsConfigured } from '@shared/request-settings'
import { Select } from './Select'

export function TranslationSetup({ view, pdf, target, profiles, profileId, disabled, onApply, onConfigure }: {
  view: TranslationView; pdf: boolean; target: string; profiles: ProviderOverview; profileId: string; disabled: boolean
  onApply: (range: TranslationRange, target: string, profileId: string) => void
  onConfigure: (trigger: HTMLButtonElement) => void
}) {
  const [range, setRange] = useState(view.range)
  const [language, setLanguage] = useState(target)
  const [chosen, setChosen] = useState(profileId)
  const profile = profiles.profiles.find((item) => item.id === chosen) ?? profiles.profiles.find((item) => item.isActive)
  const span = pdf ? 'pages' : 'paragraphs'
  const valid = range.kind === 'chapter' || (range.from > 0 && range.to <= view.total && range.to >= range.from)
  return <form className="translation-setup" onSubmit={(event) => {
    event.preventDefault()
    if (valid && language.trim()) onApply(range, language.trim(), profile?.id ?? '')
  }}>
    <label>{copy('translation.scope')}
      <Select value={range.kind} onChange={(event) => setRange(event.target.value === 'chapter'
        ? { kind: 'chapter', nodeId: view.chapters[0].id }
        : { kind: span, from: 1, to: Math.min(view.total, pdf ? 1 : 6) })}>
        {view.chapters.length > 0 && <option value="chapter">{copy('translation.chapter')}</option>}
        {view.total > 0 && <option value={span}>{copy(pdf ? 'translation.pages' : 'translation.paragraphs')}</option>}
      </Select>
    </label>
    {range.kind === 'chapter' ? <label>{copy('translation.chapter')}
      <Select value={range.nodeId} onChange={(event) => setRange({ ...range, nodeId: event.target.value })}>
        {view.chapters.map((node, index) => <option value={node.id} key={node.id}>{index + 1} · {node.title}</option>)}
      </Select>
    </label> : <div className="translation-span">
      {(['from', 'to'] as const).map((side) => <label key={side}>{copy(side === 'from' ? 'translation.from' : 'translation.to')}
        <input required type="number" step="1" min={1} max={view.total} value={range[side] || ''}
          onChange={(event) => setRange({ ...range, [side]: Number(event.target.value) })} />
      </label>)}
      <span>{copy(pdf ? 'translation.pagesTotal' : 'translation.paragraphsTotal', { count: view.total })}</span>
    </div>}
    <label>{copy('translation.target')}
      <input required maxLength={64} value={language} onChange={(event) => setLanguage(event.target.value)} />
    </label>
    <label>{copy('translation.model')}
      <Select value={profile?.id ?? ''} disabled={!profiles.profiles.length} onChange={(event) => setChosen(event.target.value)}>
        {profiles.profiles.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.model}</option>)}
      </Select>
    </label>
    {(!profile || !providerIsConfigured(profile)) && <button className="secondary-button" type="button"
      onClick={(event) => onConfigure(event.currentTarget)}>{copy('translation.configure')}</button>}
    {!valid && <span role="alert">{copy('translation.invalidRange')}</span>}
    <button className="primary-button" type="submit" disabled={disabled || !valid || !language.trim()}>{copy('translation.apply')}</button>
  </form>
}

export function TermList({ terms }: { terms: TranslationTerm[] }) {
  if (!terms.length) return null
  return <ul className="translation-terms">{terms.map((term) => <li key={term.source}>{term.source} → {term.translation}</li>)}</ul>
}

export function TranslationGlossary({ terms, target, disabled, onSave }: {
  terms: TranslationTerm[]; target: string; disabled: boolean
  onSave: (before: TranslationTerm | null, after: TranslationTerm | null) => Promise<boolean>
}) {
  const [before, setBefore] = useState<TranslationTerm | null>(null)
  const [source, setSource] = useState('')
  const [translation, setTranslation] = useState('')
  const field = useRef<HTMLInputElement>(null)
  function edit(term: TranslationTerm | null) {
    setBefore(term)
    setSource(term?.source ?? '')
    setTranslation(term?.translation ?? '')
    field.current?.focus()
  }
  return <div className="translation-glossary">
    <p>{copy('translation.termScope', { target })}</p>
    <form className="translation-setup" onSubmit={async (event) => {
      event.preventDefault()
      if (await onSave(before, { source: source.trim(), translation: translation.trim() })) edit(null)
    }}>
      <label>{copy('translation.sourceTerm')}<input ref={field} required maxLength={200}
        value={source} onChange={(event) => setSource(event.target.value)} /></label>
      <label>{copy('translation.targetTerm')}<input required maxLength={300}
        value={translation} onChange={(event) => setTranslation(event.target.value)} /></label>
      <button type="submit" className="primary-button" disabled={disabled || !source.trim() || !translation.trim()}>
        {copy(before ? 'translation.saveTerm' : 'translation.addTerm')}
      </button>
      {before && <button type="button" className="secondary-button" onClick={() => edit(null)}>{copy('translation.cancel')}</button>}
    </form>
    <ul>{terms.map((term) => <li key={term.source}>
      <span>{term.source} → {term.translation}</span>
      <button type="button" className="secondary-button" disabled={disabled} onClick={() => edit(term)}>{copy('translation.editTerm')}</button>
      <button type="button" className="secondary-button" disabled={disabled}
        onClick={async () => { if (await onSave(term, null) && before?.source === term.source) edit(null) }}>
        {copy('translation.deleteTerm')}
      </button>
    </li>)}</ul>
  </div>
}
