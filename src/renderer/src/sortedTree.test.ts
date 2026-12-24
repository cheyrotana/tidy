import { describe, expect, it } from 'vitest'
import type { ActivityEntry } from '../../shared/types'
import { sortedTree, type SortedFolder } from './sortedTree'

const entry = (kind: ActivityEntry['kind'], from: string, to?: string): ActivityEntry => ({
  id: from,
  at: 0,
  kind,
  from: `D:\\Mess\\${from}`,
  to,
  size: 1
})
const parts = (folder: string): string[] => folder.split('\\').slice(1).filter(Boolean)
const draw = (tree: SortedFolder[], pad = ''): string[] =>
  tree.flatMap((f) => [
    `${pad}${f.name} (${f.count})`,
    ...draw(f.folders, `${pad}  `),
    ...f.files.map((x) => `${pad}  ${x.name}${x.was ? ` < ${x.was}` : ''}`)
  ])

describe('the folders after sorting', () => {
  it('shows where every file is now, with its old name', () => {
    const tree = sortedTree(
      [
        entry('moved', 'my_lab.docx', 'D:\\Study\\Networking\\Labs\\My lab.docx'),
        entry('moved', 'ch3.pdf', 'D:\\Study\\Networking\\Chapter 3.pdf'),
        entry('moved', 'hw.docx', 'D:\\study\\Algebra\\hw.docx'),
        entry('moved', 'cat.png', 'D:\\Pictures\\2026\\cat.png'),
        entry('duplicate', 'ch3 (1).pdf', 'D:\\Study\\Networking\\Chapter 3.pdf'),
        entry('failed', 'open.xlsx')
      ],
      parts
    )
    expect(draw(tree)).toEqual([
      'Pictures › 2026 (1)',
      '  cat.png',
      'Study (3)',
      '  Algebra (1)',
      '    hw.docx',
      '  Networking (2)',
      '    Labs (1)',
      '      My lab.docx',
      '    Chapter 3.pdf < ch3.pdf',
      'Recycle Bin (1)',
      '  ch3 (1).pdf'
    ])
    expect(tree[0].path).toBe('D:\\Pictures\\2026')
    expect(tree[1].path).toBe('D:\\Study')
    expect(tree[1].folders[1].folders[0].path).toBe('D:\\Study\\Networking\\Labs')
  })
})
