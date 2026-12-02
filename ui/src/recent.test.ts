import { describe, expect, it } from 'vitest'
import { fileLabel, withRecent } from './recent'

describe('recently opened files', () => {
  it('puts a file first and lists it once', () => {
    expect(withRecent(['/a.mindmap', '/b.mindmap'], '/b.mindmap')).toEqual(['/b.mindmap', '/a.mindmap'])
    expect(withRecent([], '/a.mindmap')).toEqual(['/a.mindmap'])
  })

  it('keeps at most eight', () => {
    const many = Array.from({ length: 12 }, (_, i) => `/f${i}.mindmap`)
    expect(withRecent(many, '/new.mindmap')).toHaveLength(8)
  })

  it('shows the file name without folder and extension', () => {
    expect(fileLabel('/Users/x/Pläne/Angebot 2027.mindmap')).toBe('Angebot 2027')
    expect(fileLabel('C:\\Maps\\Plan.mindmap')).toBe('Plan')
  })
})
