import type { QuestionNote } from './contracts'
import { copy } from './copy'

// Treat user-edited text as literal content, including links, HTML and extra lines.
function quoted(value: string): string {
  return value.replace(/\r\n?/gu, '\n').split('\n').map((line) =>
    '> ' + line.replace(/[\\\x60*_{}[\]<>#!|]/gu, '\\$&')).join('\n')
}

export function questionNoteMarkdown(notes?: QuestionNote[]): string[] {
  if (!notes?.length) return []
  return ['', '**' + copy('questionNotes.snapshot', { count: notes.length }) + '**', '',
    ...notes.flatMap((item) => [
      '**' + copy('questionNotes.quote') + '**', '', quoted(item.quote), '',
      '**' + copy('questionNotes.title') + '**', '', quoted(item.note), ''
    ])]
}
