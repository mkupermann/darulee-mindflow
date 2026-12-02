export interface Selection {
  /** Selected node ids in selection order; the last one has keyboard focus. */
  nodes: string[]
  edges: string[]
  frames: string[]
}

export const EMPTY_SELECTION: Selection = { nodes: [], edges: [], frames: [] }
