import path from 'node:path'
import { BUILT_IN } from '../../shared/planIds'
import type { FileInfo, Learned, Plan } from '../../shared/types'
import type { Guess } from './similar'
import { isUnspaced, spaced } from './words'

const STOP = new Set(
  'វិទ្យា មេរៀន រៀន កិច្ចការ ផ្ទះ លំហាត់ ឯកសារ the a an and or of for to in on at by with from new final copy draft version file document scan img image photo page part week'.split(
    ' '
  )
)

export function nameWords(fileName: string): string[] {
  const base = fileName.replace(/\.[a-z0-9]{1,8}$/i, '')
  const words = spaced(base)
    .toLowerCase()
    .replace(/([\p{L}\p{M}])(\p{N})/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .split(/[^\p{L}\p{M}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w))
  return [...new Set(words)]
}

export function learn(
  list: Learned[],
  fileName: string,
  folder: string,
  now: number,
  text: string[] = []
): Learned[] {
  const words = nameWords(fileName)
  if (!words.length && !text.length) return list
  const k = folder.toLowerCase()
  const had = list.find((l) => l.folder.toLowerCase() === k)
  const rest = list.filter((l) => l !== had)
  const entry: Learned = had
    ? {
        folder: had.folder,
        words: [...new Set([...had.words, ...words])].slice(-40),
        text: [...new Set([...(had.text ?? []), ...text])].slice(-150),
        count: had.count + 1,
        at: now
      }
    : { folder, words, text, count: 1, at: now }
  return [entry, ...rest].slice(0, 200)
}

export function recall(list: Learned[], fileName: string): Learned | null {
  const words = new Set(nameWords(fileName))
  if (!words.size) return null
  let best: { l: Learned; score: number } | null = null
  for (const l of list) {
    const shared = l.words.filter((w) => words.has(w))
    const strong = shared.filter((w) => w.length >= 5 || isUnspaced(w)).length
    const score = shared.length * 2 + strong
    const enough =
      shared.length >= 2 ||
      (strong >= 1 && l.count >= 2) ||
      (shared.length === 1 && l.words.length === 1)
    if (enough && (!best || score > best.score)) best = { l, score }
  }
  return best?.l ?? null
}

type Move = Extract<Plan, { kind: 'move' }>

export const planWith = (file: FileInfo, folder: string, why: string): Move => ({
  kind: 'move',
  file,
  to: path.join(folder, file.name),
  ruleId: BUILT_IN.learned,
  ruleName: `${why} ${path.basename(folder)}`
})

const BESIDE = { score: 0.2, margin: 0.06, sure: 0.3 }

export const planBeside = (file: FileInfo, guess: Guess): Move | null =>
  guess.score >= BESIDE.score && guess.margin >= BESIDE.margin
    ? {
        ...planWith(file, guess.label, 'Reads like the files in'),
        unsure: guess.score < BESIDE.sure
      }
    : null
