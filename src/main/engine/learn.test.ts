import { describe, expect, it } from 'vitest'
import { learn, nameWords, recall } from './learn'

describe('learning from corrections', () => {
  it('keeps the words that say what a file is', () => {
    expect(nameWords('Bongkert_Payslip-Nov2026 (1).pdf')).toEqual(['bongkert', 'payslip', 'nov'])
    expect(nameWords('scan0042.pdf')).toEqual([])
  })

  it('files a file like one you put somewhere yourself', () => {
    const list = learn([], 'Bongkert Payslip Nov 2026.pdf', 'D:\\Internship\\Payslips', 1)
    expect(recall(list, 'Bongkert payslip Dec 2026.pdf')?.folder).toBe('D:\\Internship\\Payslips')
    expect(recall(list, 'Holiday photos.zip')).toBeNull()
  })

  it('needs more than one shared word, unless it has seen it twice', () => {
    let list = learn([], 'Payslip Nov.pdf', 'D:\\Pay', 1)
    expect(recall(list, 'payslip.pdf')).toBeNull()
    list = learn(list, 'Payslip Dec.pdf', 'D:\\Pay', 2)
    expect(recall(list, 'payslip.pdf')?.folder).toBe('D:\\Pay')
  })
})
