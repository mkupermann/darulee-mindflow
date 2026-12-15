// Past chats, kept on this machine in the browser storage of the app.

const KEY = 'ai.chats'
/** How many chats are kept; the oldest go first. */
export const MAX_CHATS = 50

export interface StoredMessage {
  role: 'user' | 'assistant'
  raw: string
  about?: string
  error?: string
  proposals?: { label: string; state: string; error?: string }[]
}

export interface StoredChat {
  id: string
  title: string
  /** Milliseconds since 1970. */
  updated: number
  messages: StoredMessage[]
}

/** A chat is named after its first question. */
export function chatTitle(question: string): string {
  const line = question.replace(/\s+/g, ' ').trim()
  return line.length > 60 ? `${line.slice(0, 60)}…` : line
}

/** The list with `chat` put first, in place of an older version of it. */
export function withChat(list: StoredChat[], chat: StoredChat, limit = MAX_CHATS): StoredChat[] {
  return [chat, ...list.filter((c) => c.id !== chat.id)].sort((a, b) => b.updated - a.updated).slice(0, limit)
}

export const withoutChat = (list: StoredChat[], id: string) => list.filter((c) => c.id !== id)

export function parseChats(stored: string | null): StoredChat[] {
  if (!stored) return []
  try {
    const data: unknown = JSON.parse(stored)
    if (!Array.isArray(data)) return []
    return data.filter((c): c is StoredChat => !!c && typeof c === 'object' && typeof c.id === 'string' && typeof c.title === 'string' && typeof c.updated === 'number' && Array.isArray(c.messages))
  } catch {
    return []
  }
}

export function loadChats(): StoredChat[] {
  try {
    return parseChats(localStorage.getItem(KEY))
  } catch {
    return []
  }
}

export function saveChats(list: StoredChat[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Without storage, or when it is full, the chats last for this session.
  }
}
