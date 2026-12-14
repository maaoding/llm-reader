import { literalSearchExpression } from '@shared/reader-search'
import type { ConversationTurn } from './conversation-session'

export interface ConversationHit {
  query: string
  field: 'question' | 'answer' | 'quote'
  turnId?: string
}

export interface RecentHit {
  query: string
  field: 'question' | 'answer'
  excerpt: string
}

// The recent list shows the newest matching turn. Reuse its exact source
// excerpt (before Markdown rendering) to distinguish repeated questions.
export function recentConversationHit(turns: readonly Pick<ConversationTurn, 'id' | 'question' | 'answer'>[], hit: RecentHit): ConversationHit | undefined {
  const fragment = hit.excerpt.replace(/^…|…$/gu, '') || hit.excerpt
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]
    if (turn[hit.field].includes(fragment)) return { query: hit.query, field: hit.field, turnId: turn.id }
  }
}

// Keep offsets in rendered text, not Markdown source. Inline emphasis and code
// can split a word across nodes, while citations and paragraph breaks end it.
interface TextRun {
  text: string
  nodes: { node: Text; start: number }[]
  checkpoints: number[]
  first: number
}
interface Matches {
  runs: TextRun[]
  count: number
  questions: number
  prompt?: HTMLDetailsElement
}
export interface ConversationMatches {
  count: number
  quote: boolean
  prompts: HTMLDetailsElement[]
  indexOf: (hit: ConversationHit) => number
  range: (index: number) => Range | undefined
}

const STRIDE = 128

function* scan(root: Element, expression: RegExp): Generator<void, Matches> {
  const result: Matches = { runs: [], count: 0, questions: 0 }
  let nodes: TextRun['nodes'] = []
  let length = 0
  let visited = 0

  function* flush(): Generator<void> {
    if (!nodes.length) return
    const text = nodes.map(({ node }) => node.data).join('')
    const first = result.count
    const checkpoints: number[] = []
    expression.lastIndex = 0
    while (expression.test(text)) {
      if ((result.count - first) % STRIDE === 0) checkpoints.push(expression.lastIndex)
      if (++result.count % 4096 === 0) yield
    }
    if (checkpoints.length) result.runs.push({ text, nodes, first, checkpoints })
    nodes = []
    length = 0
  }

  function* visit(element: Element): Generator<void> {
    for (const child of element.childNodes) {
      if (++visited % 256 === 0) yield
      if (child.nodeType === Node.TEXT_NODE) {
        nodes.push({ node: child as Text, start: length })
        length += (child as Text).length
      } else if (child instanceof Element) {
        const inline = child.matches('strong, em, code, span:not(.citation, .source-preview)')
        if (!inline) yield* flush()
        if (inline || child.matches('p,h1,h2,h3,h4,ul,ol,li,blockquote,pre')) yield* visit(child)
        if (!inline) yield* flush()
      }
    }
  }

  for (const element of root.querySelectorAll('.question-bubble p, .answer-text, [data-search-quote]')) {
    yield* visit(element)
    yield* flush()
    if (result.count && element.matches('.question-bubble p')) {
      result.questions = result.count
      result.prompt = element.closest('details') ?? undefined
    }
  }
  return result
}

function atOffset<T>(items: T[], offset: number, start: (item: T) => number): T {
  let low = 0
  let high = items.length
  while (low + 1 < high) {
    const mid = (low + high) >>> 1
    if (start(items[mid]) <= offset) low = mid
    else high = mid
  }
  return items[low]
}

// A million occurrences need only ~8k checkpoints. Materialize a DOM Range
// for the selected occurrence and nearby highlights, never one per result.
function matchRange(matches: Matches, index: number, expression: RegExp, width: number): Range {
  const run = atOffset(matches.runs, index, (item) => item.first)
  const local = index - run.first
  expression.lastIndex = run.checkpoints[Math.floor(local / STRIDE)]
  for (let i = 0; i < local % STRIDE; i++) expression.test(run.text)
  const end = expression.lastIndex
  const startNode = atOffset(run.nodes, end - width, (item) => item.start)
  const endNode = atOffset(run.nodes, end - 1, (item) => item.start)
  const range = startNode.node.ownerDocument.createRange()
  range.setStart(startNode.node, end - width - startNode.start)
  range.setEnd(endNode.node, end - endNode.start)
  return range
}

export function createConversationIndex() {
  const cache = new WeakMap<Element, { version: unknown; query: string; matches: Matches }>()
  return function search(list: HTMLElement, turns: readonly object[], query: string, done: (result: ConversationMatches) => void) {
    const groups: { first: number; turnId: string | null; matches: Matches }[] = []
    const prompts: HTMLDetailsElement[] = []
    const expression = literalSearchExpression(query)
    let count = 0
    let quote = false
    function* collect(): Generator<void> {
      if (!query) return
      let index = 0
      for (const root of list.querySelectorAll('.source-card, [data-turn-id]')) {
        const turnId = root.getAttribute('data-turn-id')
        const version = turnId !== null ? turns[index++] : root.querySelector('[data-search-quote]')?.textContent
        const saved = cache.get(root)
        const matches = saved && saved.query === query && saved.version === version ? saved.matches : yield* scan(root, expression)
        cache.set(root, { version, query, matches })
        if (matches.count) groups.push({ first: count, turnId, matches })
        if (turnId === null && matches.count) quote = true
        if (matches.prompt) prompts.push(matches.prompt)
        count += matches.count
        yield
      }
    }
    const work = collect()
    let timer: ReturnType<typeof setTimeout> | undefined
    const advance = (): void => {
      const until = performance.now() + 6
      while (!work.next().done) {
        if (performance.now() >= until) {
          timer = setTimeout(advance, 0)
          return
        }
      }
      done({
        count, quote, prompts,
        indexOf(hit) {
          if (hit.field === 'quote') return quote ? 0 : -1
          const group = groups.find((item) => item.turnId === hit.turnId)
          if (!group) return -1
          const { first, matches } = group
          if (hit.field === 'question') return matches.questions ? first : -1
          return matches.count > matches.questions ? first + matches.questions : -1
        },
        range(index) {
          if (index < 0 || index >= count) return
          const group = atOffset(groups, index, (item) => item.first)
          return matchRange(group.matches, index - group.first, expression, query.length)
        }
      })
    }
    advance()
    return () => clearTimeout(timer)
  }
}
