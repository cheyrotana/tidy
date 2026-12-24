import { describe, expect, it } from 'vitest'
import { asksFirst, fullAccess } from './access'

describe('what a Mac asks about', () => {
  it('knows the folders that bring up a question', () => {
    for (const p of [
      '/Users/me/Desktop',
      '/Users/me/Downloads',
      '/Users/me/Library/Mobile Documents',
      '/Users/me/Library/Containers',
      '/Users/me/Pictures/Photos Library.photoslibrary'
    ])
      expect(asksFirst(p), p).toBe(true)
    for (const p of ['/Users/me', '/Users/me/Work', '/Users/me/Work/Documents', '/Applications'])
      expect(asksFirst(p), p).toBe(false)
  })

  it.skipIf(process.platform === 'darwin')('has every folder on Windows', async () => {
    expect(await fullAccess('C:\\Users\\me')).toBe(true)
  })
})
