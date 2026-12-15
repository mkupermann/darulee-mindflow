// The calls to the assistants of this machine; see `crates/assist`.

import { direct } from '../api'

export interface Provider {
  id: string
  name: string
  installed: boolean
  /** Questions stay on this machine (Ollama; not its cloud models). */
  local: boolean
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
  start: (provider: string, model: string, system: string, prompt: string) => direct<{ id: string }>('ai_start', { provider, model, system, prompt }),
  poll: (id: string) => direct<JobState>('ai_poll', { id }),
  cancel: (id: string) => direct<null>('ai_cancel', { id }),
}

/** Whether a question with this assistant and model stays on the machine. */
export const staysLocal = (provider: Provider | undefined, model: string) => !!provider?.local && !/[:-]cloud$/.test(model)
