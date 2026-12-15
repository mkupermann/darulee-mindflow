// The words sent to an assistant: who it is here, what it may propose, and
// the question with what the user is looking at. The assistants are called
// once per question, so the conversation so far goes along each time.

import type { Locale } from '../i18n'

export interface Turn {
  role: 'user' | 'assistant'
  text: string
}

/** How many earlier messages go along. */
const HISTORY = 12

const ACTIONS = `
You cannot change anything yourself. To change the map or a note, end your answer with one fenced block like this; the app carries it out, at once or after the user approves:

\`\`\`mindflow
{"actions":[
  {"type":"add_topics","parent":"t3","topics":[{"text":"New topic","note":"optional note","task":true,"children":[{"text":"Subtopic"}]}]},
  {"type":"set_text","topic":"t3","text":"New wording of the topic"},
  {"type":"set_note","topic":"t3","note":"Text of the topic's note","mode":"append"},
  {"type":"write_note","name":"Folder/Name","content":"Markdown text","mode":"create"}
]}
\`\`\`

Rules for the block:
- Topics are named by the short names in square brackets from the context (t1, t2 …). "parent" may also be "selection" for the selected topic or "root" for the central topic.
- "task": true makes the new topic a task. Leave out "note", "task" and "children" when not needed.
- "mode" of set_note is "append" or "replace". "mode" of write_note is "create" (a new note; "name" is required), "append" or "replace"; without "name" it means the note that is open.
- Use it only when the user asks for a change or clearly wants content added, not for a mere question. Keep topic texts short, a few words each.
- Valid JSON, one block, nothing after it. Say in a sentence before the block what you are changing.`

/** The standing instructions. `canChange` is off when there is neither a map nor a note folder to write to. */
export function systemPrompt(locale: Locale, canChange: boolean): string {
  const language = locale === 'de' ? 'German' : 'English'
  return `You are the assistant inside D'arulee MindFlow, an app for mind maps, notes and diagrams. The user sees a map, a note or a file next to this chat; what they see is given to you as context.

Answer in ${language} unless the user writes in another language. Be brief and concrete, and use plain Markdown. Rely on the context; if it does not hold what is needed, say so instead of guessing. You have no tools and cannot read files or the web.${canChange ? `\n${ACTIONS}` : ''}`
}

export function buildPrompt({ context, history, question }: { context: string | null; history: Turn[]; question: string }): string {
  const parts: string[] = []
  if (context) parts.push(`<context>\n${context}\n</context>`)
  const recent = history.slice(-HISTORY)
  if (recent.length) parts.push(`<conversation>\n${recent.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n\n')}\n</conversation>`)
  parts.push(`User: ${question}`)
  return parts.join('\n\n')
}
