import { describe, expect, it } from 'vitest'
import { fileSize, vaultFileUrl } from './vault'

describe('files of the note folder', () => {
  it('writes sizes in steps of 1024', () => {
    expect(fileSize(0)).toBe('0 B')
    expect(fileSize(1023)).toBe('1023 B')
    expect(fileSize(1536)).toBe('1.5 KB')
    expect(fileSize(250 * 1024)).toBe('250 KB')
    expect(fileSize(3 * 1024 * 1024 * 1024)).toBe('3.0 GB')
  })

  it('encodes each part of the path for the address, keeping the folders', () => {
    expect(vaultFileUrl('Ordner neu/Übersicht #1.pdf')).toMatch(/\/vault\/Ordner%20neu\/%C3%9Cbersicht%20%231\.pdf$/)
  })
})
