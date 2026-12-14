import type { LlmAction } from '@shared/contracts'
import { copy } from '@shared/copy'

export function QuestionBubble({ action, label, question }: {
  action: LlmAction; label: string; question: string
}) {
  // Older archives have no action metadata. Recognize only exact built-in prompts.
  const preset = action !== 'ask' || question === copy('assistant.questionExplain') || question === copy('assistant.questionContext')
  const content = <p>{question}</p>
  return <div className="question-bubble">
    <span>{label}</span>
    {preset ? <details className="question-prompt" data-testid="question-prompt">
      <summary>{copy('assistant.promptDetails')}</summary>{content}
    </details> : content}
  </div>
}
