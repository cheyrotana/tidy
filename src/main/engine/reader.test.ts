import { Worker } from 'node:worker_threads'
import { describe, expect, it } from 'vitest'
import { readerIn } from './reader'

const CODE = `const { parentPort } = require('node:worker_threads')
parentPort.on('message', ({ id, path }) => {
  if (path === 'crash') throw new Error('broken file')
  parentPort.postMessage({ id, text: 'text of ' + path })
})`

describe('reading in another thread', () => {
  it('gives each file its own text, and carries on after a crash', async () => {
    const read = readerIn(() => new Worker(CODE, { eval: true }))
    expect(await Promise.all([read('a', 'pdf'), read('b', 'pdf')])).toEqual([
      'text of a',
      'text of b'
    ])
    expect(await read('crash', 'pdf')).toBe('')
    expect(await read('c', 'pdf')).toBe('text of c')
  })
})
