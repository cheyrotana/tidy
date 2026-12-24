import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { countKinds } from './kinds'

it('counts the files in a folder by kind, and an unreadable folder as empty', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-kinds-'))
  mkdirSync(path.join(dir, 'folder.pdf'))
  for (const n of ['a.pdf', 'b.PDF', 'c.jpg', '.DS_Store']) writeFileSync(path.join(dir, n), n)
  expect(await countKinds(dir)).toEqual({ pdfs: 2, images: 1 })
  expect(await countKinds(path.join(dir, 'gone'))).toEqual({})
  rmSync(dir, { recursive: true, force: true })
})
