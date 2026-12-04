import { DEV_SERVER, isTauri } from '../api'

/** State of the built-in MCP server (see src-tauri/src/mcp.rs). */
export interface McpStatus {
  enabled: boolean
  read_only: boolean
  running: boolean
  port: number
  url: string
  token: string
  /** The app binary; started with `--mcp-stdio` it bridges stdio clients. */
  command: string
  client: string | null
  idle_seconds: number | null
  error: string | null
}

/** In the browser the dev server answers MCP on /mcp without a token. */
const devStatus = (): McpStatus => ({
  enabled: true,
  read_only: false,
  running: true,
  port: 5174,
  url: DEV_SERVER.replace(/\/rpc$/, '/mcp'),
  token: '',
  command: '',
  client: null,
  idle_seconds: null,
  error: null,
})

export async function mcpStatus(): Promise<McpStatus> {
  if (!isTauri) return devStatus()
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<McpStatus>('mcp_status')
}

export async function mcpConfigure(change: { enabled?: boolean; read_only?: boolean; new_token?: boolean }): Promise<McpStatus> {
  if (!isTauri) return devStatus()
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<McpStatus>('mcp_configure', { change })
}

/**
 * Calls `onChange` when something other than this window changed the
 * document (an assistant). In the app the core sends an event; in the
 * browser the dev server's revision is polled.
 */
export function watchExternalChanges(currentRevision: () => number | null, onChange: () => void): () => void {
  if (isTauri) {
    let unlisten: (() => void) | null = null
    let stopped = false
    import('@tauri-apps/api/event')
      .then(({ listen }) => listen('doc-changed', () => onChange()))
      .then((u) => (stopped ? u() : (unlisten = u)))
      .catch(() => {})
    return () => {
      stopped = true
      unlisten?.()
    }
  }
  const timer = setInterval(async () => {
    try {
      const r = await fetch(DEV_SERVER.replace(/\/rpc$/, '/revision')).then((x) => x.json())
      const known = currentRevision()
      if (known != null && r.revision !== known) onChange()
    } catch {
      // Dev server gone: the app shows its own message.
    }
  }, 1500)
  return () => clearInterval(timer)
}

/** Configuration snippets for common clients. */
export function snippets(s: McpStatus) {
  const auth = s.token ? { Authorization: `Bearer ${s.token}` } : undefined
  return {
    claudeDesktop: JSON.stringify({ mcpServers: { 'darulee-mindmap': { command: s.command || 'D\u2019arulee MindFlow', args: ['--mcp-stdio'] } } }, null, 2),
    opencode: JSON.stringify({ mcp: { 'darulee-mindmap': { type: 'remote', url: s.url, enabled: true, ...(auth ? { headers: auth } : {}) } } }, null, 2),
    claudeCode: `claude mcp add --transport http darulee-mindmap ${s.url}${s.token ? ` --header "Authorization: Bearer ${s.token}"` : ''}`,
  }
}
