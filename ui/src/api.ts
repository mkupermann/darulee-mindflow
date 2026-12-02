import type { ApiError } from './generated/ApiError'
import type { Command } from './generated/Command'
import type { DocState } from './generated/DocState'

/** True inside the Tauri app, false in a plain browser (dev server mode). */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

const DEV_SERVER = import.meta.env.VITE_DEVSERVER_URL ?? 'http://127.0.0.1:5174/rpc'

export class RpcError extends Error {
  readonly code: string
  readonly detail: string

  constructor(error: ApiError) {
    super(`${error.code}: ${error.message}`)
    this.code = error.code
    this.detail = error.message
  }
}

function toApiError(error: unknown): ApiError {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    return error as ApiError
  }
  return { code: 'transport', message: String(error) }
}

/**
 * Calls run strictly one after another. Tauri may handle commands on several
 * threads, so without this a quick "add topic, then set its text" could
 * reach the core in the wrong order.
 */
let queue: Promise<unknown> = Promise.resolve()

function rpc(method: string, params: unknown = null): Promise<DocState> {
  const call = queue.then(() => send(method, params))
  queue = call.catch(() => undefined)
  return call
}

async function send(method: string, params: unknown): Promise<DocState> {
  try {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core')
      return await invoke<DocState>('rpc', { method, params })
    }
    const response = await fetch(DEV_SERVER, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method, params }),
    })
    const body = await response.json()
    if (!response.ok) throw body
    return body as DocState
  } catch (error) {
    throw new RpcError(toApiError(error))
  }
}

export const api = {
  newDocument: (title: string, sheetName: string, rootText: string) =>
    rpc('new_document', { title, sheet_name: sheetName, root_text: rootText }),
  state: () => rpc('state'),
  execute: (command: Command, mergeKey?: string) =>
    rpc('execute', { command, merge_key: mergeKey ?? null }),
  seal: () => rpc('seal'),
  undo: () => rpc('undo'),
  redo: () => rpc('redo'),
  open: (path: string) => rpc('open', { path }),
  save: (path?: string) => rpc('save', { path: path ?? null }),
}

export function newId(): string {
  return crypto.randomUUID()
}
