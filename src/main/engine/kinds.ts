import { promises as fs } from 'original-fs'
import { categoryOf, splitName } from '../../shared/classify'
import type { KindCounts } from '../../shared/types'

export async function countKinds(folder: string): Promise<KindCounts> {
  const counts: KindCounts = {}
  const entries = await fs.readdir(folder, { withFileTypes: true }).catch(() => [])
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith('.')) continue
    const kind = categoryOf(e.name, splitName(e.name).ext)
    counts[kind] = (counts[kind] ?? 0) + 1
  }
  return counts
}
