import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { exifDate, nameDate, takenAt, textDate } from './dates'

const dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-dates-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const day = (ms: number | null): string | null => {
  const d = ms === null ? null : new Date(ms)
  return d && [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
}
const tiff = (little: boolean): Buffer => {
  const b = Buffer.alloc(80)
  const u16 = (v: number, at: number): number =>
    little ? b.writeUInt16LE(v, at) : b.writeUInt16BE(v, at)
  const u32 = (v: number, at: number): number =>
    little ? b.writeUInt32LE(v, at) : b.writeUInt32BE(v, at)
  b.write(little ? 'II' : 'MM', 0, 'latin1')
  u16(42, 2)
  u32(8, 4)
  u16(1, 8)
  u16(0x8769, 10)
  u32(26, 18)
  u16(1, 26)
  u16(0x9003, 28)
  u32(44, 36)
  b.write('2019:07:14 09:30:00', 44, 'latin1')
  return b
}
const mark = Buffer.from('Exif\0\0', 'latin1')

describe('dates', () => {
  it('reads when a photo was taken, past a marker that is not the one', () => {
    for (const little of [true, false])
      expect(day(exifDate(Buffer.concat([mark, Buffer.alloc(20), mark, tiff(little)])))).toBe(
        '2019-7-14'
      )
    expect(exifDate(Buffer.concat([mark, tiff(true).subarray(0, 30)]))).toBeNull()
    expect(exifDate(Buffer.from('nothing here'))).toBeNull()
  })

  it('prefers the camera, then the name', async () => {
    const file = path.join(dir, 'IMG_20200101_101500.jpg')
    writeFileSync(file, Buffer.concat([mark, tiff(true)]))
    expect(day(await takenAt(file, path.basename(file), 'jpg'))).toBe('2019-7-14')
    writeFileSync(file, 'plain')
    expect(day(await takenAt(file, path.basename(file), 'jpg'))).toBe('2020-1-1')
  })

  it('reads dates in names, and no other numbers', () => {
    expect(day(nameDate('IMG-20240101-WA0001.jpg'))).toBe('2024-1-1')
    expect(day(nameDate('Screenshot 2025-12-22 104512.png'))).toBe('2025-12-22')
    expect(nameDate('order 1220241203998.png')).toBeNull()
    expect(nameDate('20241399.png')).toBeNull()
  })

  it('reads written dates, but not one with two meanings', () => {
    expect(day(textDate('Due 3 December 2025, sent 2025-11-01'))).toBe('2025-12-3')
    expect(day(textDate('Date: 25/12/2025'))).toBe('2025-12-25')
    expect(textDate('Date: 03/12/2025')).toBeNull()
  })
})
