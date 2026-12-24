import { expect, it } from 'vitest'
import { macDownload, newer } from './release'

it('compares versions by number', () => {
  expect(newer('0.10.0', '0.9.3')).toBe(true)
  expect(newer('1.0.0', '0.9.9')).toBe(true)
  expect(newer('0.4.1', '0.4.1')).toBe(false)
  expect(newer('0.4.1', '0.5.0')).toBe(false)
  expect(newer('0.5.0-beta', '0.4.9')).toBe(true)
  expect(newer('rubbish', '0.4.1')).toBe(false)
})

it('offers the file for this Mac, only when it is newer and from the Tidy releases', () => {
  const base = 'https://github.com/cheyrotana/tidy/releases/download/v0.5.0/'
  const release = {
    tag_name: 'v0.5.0',
    assets: ['tidy-0.5.0-arm64.dmg', 'tidy-0.5.0-setup.exe', 'tidy-0.5.0-x64.dmg'].map((name) => ({
      name,
      browser_download_url: base + name
    }))
  }
  expect(macDownload(release, '0.4.1', 'arm64')).toEqual({
    version: '0.5.0',
    url: `${base}tidy-0.5.0-arm64.dmg`
  })
  expect(macDownload(release, '0.4.1', 'x64')?.url).toBe(`${base}tidy-0.5.0-x64.dmg`)
  expect(macDownload(release, '0.5.0', 'arm64')).toBeNull()
  expect(macDownload({ ...release, assets: [] }, '0.4.1', 'arm64')).toBeNull()
  const elsewhere = [{ name: 'x-arm64.dmg', browser_download_url: 'https://example.com/x' }]
  expect(macDownload({ ...release, assets: elsewhere }, '0.4.1', 'arm64')).toBeNull()
})
