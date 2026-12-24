const UNSPACED =
  /[\p{Script=Khmer}\p{Script=Thai}\p{Script=Lao}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2,}/gu

export const isUnspaced = (word: string): boolean => word.search(UNSPACED) >= 0

let splitter: Intl.Segmenter | null = null

/** Khmer, Thai and others are written without spaces: puts one between the words. */
export const spaced = (text: string): string =>
  text.normalize('NFC').replace(UNSPACED, (run) => {
    splitter ??= new Intl.Segmenter('km', { granularity: 'word' })
    return ` ${[...splitter.segment(run)].map((s) => s.segment).join(' ')} `
  })
