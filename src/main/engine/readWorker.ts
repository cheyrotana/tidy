import { parentPort } from 'node:worker_threads'
import { readHere } from './content'
import { setOcr } from './ocr'
import type { ReadJob } from './reader'

parentPort!.on('message', async ({ id, path, ext, scans }: ReadJob) => {
  setOcr(scans)
  parentPort!.postMessage({ id, text: await readHere(path, ext) })
})
