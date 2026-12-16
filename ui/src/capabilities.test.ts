import { describe, expect, it } from 'vitest'
import capabilities from '../../src-tauri/capabilities/default.json'

describe('permissions of the main window', () => {
  it('may open web, mail and phone links, not only call the command', () => {
    // `opener:allow-open-url` alone lets the command run but allows no address:
    // every link ended in "Not allowed to open url".
    expect(capabilities.permissions).toContain('opener:allow-open-url')
    expect(capabilities.permissions).toContain('opener:allow-default-urls')
  })
})
