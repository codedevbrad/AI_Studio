import { describe, expect, it } from 'vitest'
import { builtPage, checkRequest, developmentPage, rendererFile } from '../src/main/policy'
import { sqliteVersion } from '../src/main/runtime'

describe('renderer protocol', () => {
  it('serves the entry point and Vite assets', () => {
    expect(rendererFile(builtPage)).toBe('index.html')
    expect(rendererFile('studio://app/assets/index-AB_89.js')).toBe('assets/index-AB_89.js')
  })

  it.each([
    'https://app/index.html',
    'studio://app.evil/index.html',
    'studio://name@app/index.html',
    'studio://app/assets/../main/index.js',
    'studio://app/assets/..%5csecrets.js',
    'studio://app/assets/foo%2fbar.js',
    'studio://app/assets/config.json',
    'studio://app/assets/tree/icon.png',
    'studio://app/index.html.bak',
  ])('refuses %s', (url) => {
    expect(rendererFile(url)).toBeNull()
  })

  it('restricts development to the loopback server root', () => {
    expect(developmentPage('http://127.0.0.1:5173')).toBe('http://127.0.0.1:5173/')
    for (const value of ['http://127.0.0.1.evil:5173', 'http://127.0.0.1:5173/other', 'file:///etc']) {
      expect(() => developmentPage(value)).toThrow()
    }
  })
})

describe('runtime bridge', () => {
  const main = { url: builtPage }
  it('allows only a zero-argument request from the current trusted top frame', () => {
    expect(() => checkRequest(main, main, builtPage, [])).not.toThrow()
    expect(() => checkRequest(null, main, builtPage, [])).toThrow()
    expect(() => checkRequest({ ...main }, main, builtPage, [])).toThrow()
    expect(() => checkRequest(main, main, builtPage, ['extra'])).toThrow()
    expect(() => checkRequest(main, main, 'https://other.example/', [])).toThrow()
  })

  it('reads the in-memory SQLite engine version', () => {
    expect(sqliteVersion()).toMatch(/^\d+\.\d+\.\d+/)
  })
})
