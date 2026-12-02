import { createContext } from 'react'

/** Colours of the document's colour scheme, offered before the free colour picker. */
export const PaletteContext = createContext<string[]>([])
