import { describe, expect, it } from 'vitest'
import { isEmail, linkAddress } from './address'

describe('addresses typed as links', () => {
  it('completes web and e-mail addresses', () => {
    expect(linkAddress('beispiel.de/seite')).toBe('https://beispiel.de/seite')
    expect(linkAddress(' anna@beispiel.de ')).toBe('mailto:anna@beispiel.de')
    expect(linkAddress('localhost:5173')).toBe('https://localhost:5173')
  })
  it('keeps addresses that already name their scheme', () => {
    expect(linkAddress('http://a.b')).toBe('http://a.b')
    expect(linkAddress('file:///tmp/x.pdf')).toBe('file:///tmp/x.pdf')
    expect(linkAddress('tel:+4930123')).toBe('tel:+4930123')
  })
  it('keeps a web address that carries an @ (a Teams message link)', () => {
    const teams = 'https://teams.example.com/l/message/19:abc123@thread.v2/1700000000000?context=%7B%22contextType%22%3A%22chat%22%7D'
    expect(linkAddress(teams)).toBe(teams)
    expect(linkAddress('beispiel.de/@anna/post.html')).toBe('https://beispiel.de/@anna/post.html')
    expect(isEmail('https://beispiel.de/a@b.de')).toBe(false)
    expect(linkAddress('anna@beispiel.de')).toBe('mailto:anna@beispiel.de')
  })

  it('refuses what is no address', () => {
    expect(linkAddress('nicht eine adresse')).toBeNull()
    expect(linkAddress('wort')).toBeNull()
    expect(linkAddress('')).toBeNull()
  })
  it('recognises e-mail addresses', () => {
    expect(isEmail('a@b.de')).toBe(true)
    expect(isEmail('kein-at-zeichen')).toBe(false)
    expect(isEmail('a@b')).toBe(false)
  })
})
