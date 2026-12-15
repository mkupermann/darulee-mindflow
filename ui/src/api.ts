import type { Problem } from './generated/Problem'
import type { RecoveryEntry } from './generated/RecoveryEntry'
import type { ApiError } from './generated/ApiError'
import type { AppCatalog } from './generated/AppCatalog'
import type { Command } from './generated/Command'
import type { DocState } from './generated/DocState'
import type { LayoutKind } from './generated/LayoutKind'
import type { NodeSize } from './generated/NodeSize'
import type { Point } from './generated/Point'

/** True inside the Tauri app, false in a plain browser (dev server mode). */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export const DEV_SERVER = import.meta.env.VITE_DEVSERVER_URL ?? 'http://127.0.0.1:5174/rpc'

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

/** The newest state the core has returned; read when queued updates run. */
let latest: DocState | null = null

function remember<T>(result: T): T {
  if (result && typeof result === 'object' && 'document' in result && 'resolved' in result) latest = result as unknown as DocState
  return result
}

function rpc<T = DocState>(method: string, params: unknown = null): Promise<T> {
  const call = queue.then(() => send<T>(method, params)).then(remember)
  queue = call.catch(() => undefined)
  return call
}

/**
 * Queues a change that is built from the document as it is when the change
 * runs, not when it was requested. Quick successive edits (status, then due
 * date, then assignee) therefore never overwrite each other. Resolves to the
 * unchanged state if `build` returns null.
 */
function update(build: (state: DocState) => Command | null, mergeKey?: string): Promise<DocState> {
  const call = queue
    .then(async () => {
      const state = latest ?? (await send<DocState>('state', null))
      const command = build(state)
      if (!command) return state
      return send<DocState>('execute', { command, merge_key: mergeKey ?? null })
    })
    .then(remember)
  queue = call.catch(() => undefined)
  return call
}

async function send<T>(method: string, params: unknown): Promise<T> {
  try {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core')
      return await invoke<T>('rpc', { method, params })
    }
    const response = await fetch(DEV_SERVER, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method, params }),
    })
    const body = await response.json()
    if (!response.ok) throw body
    return body as T
  } catch (error) {
    throw new RpcError(toApiError(error))
  }
}

/**
 * A call that does not wait in the queue of document changes: for questions
 * to AI assistants, which run beside the document.
 */
export const direct = <T>(method: string, params: unknown = null): Promise<T> => send<T>(method, params)

export const api = {
  catalog: () => rpc<AppCatalog>('catalog'),
  newDocument: (title: string, sheetName: string, rootText: string, template = 'blank', locale = 'de') =>
    rpc('new_document', { title, sheet_name: sheetName, root_text: rootText, template, locale }),
  state: () => rpc('state'),
  execute: (command: Command, mergeKey?: string) =>
    rpc('execute', { command, merge_key: mergeKey ?? null }),
  update,
  seal: () => rpc('seal'),
  undo: () => rpc('undo'),
  redo: () => rpc('redo'),
  /** Arranges a sheet; with `amend` the moves join the last undo step. */
  /** `last`: topics just created or moved; on mind maps they give way when they land on other topics. */
  layout: (sheet: string, sizes: Record<string, NodeSize>, opts: { kind?: LayoutKind; amend?: boolean; last?: string[] } = {}) =>
    rpc('layout', { sheet, sizes, kind: opts.kind ?? null, amend: opts.amend ?? false, last: opts.last ?? [] }),
  /** `labels`: boxes of names drawn outside their element ([x, y, w, h]); lines go around them. */
  routes: (sheet: string, sizes: Record<string, NodeSize>, labels: Record<string, [number, number, number, number]> = {}) =>
    rpc<Record<string, Point[]>>('routes', { sheet, sizes, labels }),
  /** Stores file bytes in the document and returns the asset name. */
  addAsset: async (file: Blob, extension: string) => {
    const data = await toBase64(file)
    return (await rpc<{ asset: string }>('add_asset', { data, extension })).asset
  },
  beginRecording: async (extension: string) => (await rpc<{ id: string }>('begin_recording', { extension })).id,
  appendRecording: async (id: string, chunk: Blob) => rpc<null>('append_recording', { id, data: await toBase64(chunk) }),
  finishRecording: (id: string) => rpc<{ asset: string; size: number }>('finish_recording', { id }),
  cancelRecording: (id: string) => rpc<null>('cancel_recording', { id }),
  /** Writes an export file (see `export` in the session); returns the files written. */
  exportFile: (params: Record<string, unknown>) => rpc<{ files: string[] }>('export', params),
  /** Tells the core what the user looks at, for assistants. */
  setUiContext: (sheet: string | null, selection: string[]) => rpc<null>('set_ui_context', { sheet, selection }),
  importFile: (path: string, sheetName: string) => rpc('import', { path, sheet_name: sheetName }),
  problems: (sheet: string, sizes: Record<string, NodeSize>) => rpc<Problem[]>('problems', { sheet, sizes }),
  /** Any call that answers with data instead of the document (note folder). */
  call: <T>(method: string, params: unknown = null) => rpc<T>(method, params),
  saveBundled: (path: string) => rpc<null>('save_bundled', { path }),
  rate: (params: { sheet: string; node: string; card: string; grade: string; today: string }) => rpc('rate', params),
  autosave: () => rpc<{ written: boolean }>('autosave'),
  recoveryList: () => rpc<RecoveryEntry[]>('recovery_list'),
  recover: (file: string) => rpc('recover', { file }),
  discardRecovery: (file: string) => rpc<null>('discard_recovery', { file }),
  saveAsset: (asset: string, path: string) => rpc<null>('save_asset', { asset, path }),
  open: (path: string) => rpc('open', { path }),
  save: (path?: string) => rpc('save', { path: path ?? null }),
}

export function newId(): string {
  return crypto.randomUUID()
}

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // The MIME type may itself contain commas (`video/webm;codecs=vp9,opus`).
    reader.onload = () => {
      const url = String(reader.result)
      resolve(url.slice(url.indexOf(';base64,') + ';base64,'.length))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** URL under which the web view can load an asset of the open document. */
export function assetUrl(asset: string): string {
  if (!isTauri) return DEV_SERVER.replace(/\/rpc$/, `/asset/${asset}`)
  // Tauri serves custom protocols as http://<scheme>.localhost on Windows.
  return navigator.userAgent.includes('Windows') ? `http://mmasset.localhost/${asset}` : `mmasset://localhost/${asset}`
}
