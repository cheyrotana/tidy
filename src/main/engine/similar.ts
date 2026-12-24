import { spaced } from './words'

export type Words = Map<string, number>

export interface Example {
  label: string
  words: Words
}

export interface Guess {
  label: string
  score: number
  margin: number
}

const NEAREST = 3
const FILLER = new Set(
  'the and for from with your you our this that are was were not all has have had can will would should could may must they them their its his her which when what who how where why than then there here been being into onto over under also more most some any each other such only about after before between because while these those does did done use used using but out one two new per via etc'.split(
    ' '
  )
)

export function wordsOf(text: string, limit = 400): Words {
  const counts: Words = new Map()
  for (const w of spaced(text)
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{L}\p{M}]{3,}/gu) ?? [])
    if (!FILLER.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1)
  return new Map([...counts].sort((a, b) => b[1] - a[1]).slice(0, limit))
}

export function trainer(examples: Example[], corpus: Words[]): (words: Words) => Guess | null {
  const seenIn = new Map<string, number>()
  for (const words of corpus) for (const w of words.keys()) seenIn.set(w, (seenIn.get(w) ?? 0) + 1)
  const weigh = (words: Words): Words => {
    const out: Words = new Map()
    let sum = 0
    for (const [w, n] of words) {
      const v = (1 + Math.log(n)) * Math.log(1 + corpus.length / (seenIn.get(w) ?? 1))
      out.set(w, v)
      sum += v * v
    }
    const size = Math.sqrt(sum) || 1
    for (const [w, v] of out) out.set(w, v / size)
    return out
  }
  const known = examples.map((e) => ({ label: e.label, words: weigh(e.words) }))
  return (words) => {
    const mine = weigh(words)
    const byLabel = new Map<string, number[]>()
    for (const e of known) {
      let s = 0
      for (const [w, v] of mine) s += v * (e.words.get(w) ?? 0)
      byLabel.set(e.label, [...(byLabel.get(e.label) ?? []), s])
    }
    const ranked = [...byLabel]
      .map(([label, all]) => {
        const near = all.sort((a, b) => b - a).slice(0, NEAREST)
        return { label, score: near.reduce((a, b) => a + b, 0) / near.length }
      })
      .sort((a, b) => b.score - a.score)
    if (!ranked.length) return null
    return { ...ranked[0], margin: ranked[0].score - (ranked[1]?.score ?? 0) }
  }
}
