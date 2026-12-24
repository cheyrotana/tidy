import type { Worker } from 'node:worker_threads'
import type { Reader } from './content'
import { ocrOn } from './ocr'

export interface ReadJob {
  id: number
  path: string
  ext: string
  scans: boolean
}

export function readerIn(start: () => Worker): Reader {
  const waiting = new Map<number, (text: string) => void>()
  let worker: Worker | null = null
  let last = 0
  const running = (): Worker => {
    if (worker) return worker
    worker = start()
    worker.on('message', ({ id, text }: { id: number; text: string }) => {
      waiting.get(id)?.(text)
      waiting.delete(id)
    })
    worker.on('error', (e) => console.error('Reading files stopped', e))
    worker.on('exit', () => {
      worker = null
      for (const done of waiting.values()) done('')
      waiting.clear()
    })
    worker.unref()
    return worker
  }
  return (path, ext) =>
    new Promise((done) => {
      const job: ReadJob = { id: ++last, path, ext, scans: ocrOn() }
      waiting.set(job.id, done)
      running().postMessage(job)
    })
}
