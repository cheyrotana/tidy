import { describe, expect, it } from 'vitest'
import { classify } from './content'
import { learn, nameWords, recall } from './learn'
import { wordsOf } from './similar'

const topics = [
  { name: 'គណិតវិទ្យា', keywords: [] },
  { name: 'ប្រវត្តិវិទ្យា', keywords: ['ប្រវត្តិសាស្ត្រ'] }
]

describe('Khmer, which has no spaces between words', () => {
  it('finds a topic inside a longer name or text', () => {
    const topicOf = (name: string, text = ''): string | null =>
      classify(name, text, topics, []).topic
    expect(topicOf('មេរៀនគណិតវិទ្យា.pdf')).toBe('គណិតវិទ្យា')
    expect(topicOf('មេរៀន គណិតវិទ្យា.pdf')).toBe('គណិតវិទ្យា')
    expect(topicOf('កិច្ចការផ្ទះប្រវត្តិវិទ្យា៣.docx')).toBe('ប្រវត្តិវិទ្យា')
    expect(topicOf('scan.pdf', 'នេះជាមេរៀនគណិតវិទ្យា និងលំហាត់គណិតវិទ្យា')).toBe('គណិតវិទ្យា')
    expect(topicOf('វិក្កយបត្រ.pdf')).toBeNull()
  })

  it('learns whole words, and tells subjects apart', () => {
    expect(nameWords('មេរៀនគណិតវិទ្យា.pdf')).toEqual(['គណិត'])
    let list = learn([], 'មេរៀនគណិតវិទ្យា ១.pdf', 'D:\\Math', 1)
    list = learn(list, 'លំហាត់គណិតវិទ្យា.pdf', 'D:\\Math', 2)
    expect(recall(list, 'ប្រឡងគណិតវិទ្យា.pdf')?.folder).toBe('D:\\Math')
    expect(recall(list, 'មេរៀនប្រវត្តិវិទ្យា.pdf')).toBeNull()
    expect([...wordsOf('គណិតវិទ្យា គណិតវិទ្យា').entries()]).toContainEqual(['គណិត', 2])
  })
})

it('reads accents the same however a Mac writes them', () => {
  const list = [{ name: 'Économie', keywords: [] }]
  expect(classify('Cours Économie.pdf'.normalize('NFD'), '', list, []).topic).toBe('Économie')
})
