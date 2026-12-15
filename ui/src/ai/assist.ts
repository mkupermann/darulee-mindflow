// The calls to the assistants of this machine; see `crates/assist`.

import { direct } from '../api'

export interface Provider {
  id: string
  name: string
  installed: boolean
  /** Questions stay on this machine (Ollama; not its cloud models). */
  local: boolean
  /** Reading files and the web: as the user allows, always, files only, or never. */
  access: 'switch' | 'always' | 'files' | 'never'
  /** Whether an effort can be asked for. */
  effort: boolean
}

export type Effort = '' | 'low' | 'medium' | 'high'

export interface ReadFile {
  name: string
  size: number
  /** Null for what is no text or too long to put into a question. */
  text: string | null
}

export interface JobState {
  text: string
  done: boolean
  error: string | null
  cancelled: boolean
}

export const assist = {
  providers: () => direct<Provider[]>('ai_providers'),
  models: (provider: string) => direct<string[]>('ai_models', { provider }),
  start: (provider: string, model: string, system: string, prompt: string, options: { access: boolean; effort: Effort }) =>
    direct<{ id: string }>('ai_start', { provider, model, system, prompt, ...options }),
  readFile: (path: string) => direct<ReadFile>('ai_read_file', { path }),
  poll: (id: string) => direct<JobState>('ai_poll', { id }),
  cancel: (id: string) => direct<null>('ai_cancel', { id }),
}

/** Whether a question with this assistant and model stays on the machine. */
export const staysLocal = (provider: Provider | undefined, model: string) => !!provider?.local && !/[:-]cloud$/.test(model)
