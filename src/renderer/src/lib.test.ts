import { describe, expect, it } from 'vitest'
import { driveLabel, inside, joinPath } from './lib'

describe('paths in the window', () => {
  it('uses the separator of the folder it is given', () => {
    expect(joinPath('D:\\Study', 'a.pdf')).toBe('D:\\Study\\a.pdf')
    expect(joinPath('D:\\', 'a.pdf')).toBe('D:\\a.pdf')
    expect(joinPath('/Volumes/USB/', 'a.pdf')).toBe('/Volumes/USB/a.pdf')
  })

  it('names drives on Windows and Mac', () => {
    expect(['C:\\', 'd:', '/', '/Volumes/USB'].map(driveLabel)).toEqual([
      'Drive C',
      'Drive D',
      'Macintosh HD',
      'USB'
    ])
  })

  it('knows what is inside a folder on Windows and Mac', () => {
    expect(inside('D:\\', 'D:\\Physics\\Labs')).toBe('Physics\\Labs')
    expect(inside('/Users/me/Documents', '/Users/me/Documents/Physics')).toBe('Physics')
    expect(inside('/Users/me/Doc', '/Users/me/Documents')).toBe(null)
    expect(inside('D:\\Study', 'D:\\Study')).toBe(null)
  })
})
