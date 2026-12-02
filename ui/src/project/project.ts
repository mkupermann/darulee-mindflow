import { api } from '../api'
import type { Person } from '../generated/Person'
import type { ProjectInfo } from '../generated/ProjectInfo'

interface ProjectState {
  project: ProjectInfo | null
}

const call = <T>(method: string, params: unknown = null) => api.call<T>(method, params)

/** Project folders and project files; see `crates/session/src/project.rs`. */
export const projects = {
  state: () => call<ProjectState>('project_state'),
  open: (path: string) => call<ProjectState>('project_open', { path }),
  unpack: (file: string, to: string) => call<ProjectState>('project_unpack', { path: file, to }),
  pack: (path: string) => call<{ files: number; path: string }>('project_pack', { path }),
  rename: (name: string) => call<ProjectState>('project_rename', { name }),
  /** Replaces the people kept with the project. */
  people: (people: Person[]) => call<ProjectState>('project_people', { people }),
  close: () => call<ProjectState>('project_close'),
}

export const PROJECT_KEY = 'project.path'
export const PACKED_EXT = 'mindproject'

/** `folder` + `name`, with the separator the folder already uses. */
export const inFolder = (folder: string, name: string) => `${folder.replace(/[\\/]+$/, '')}${folder.includes('\\') && !folder.includes('/') ? '\\' : '/'}${name}`
