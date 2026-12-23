import { describe, expect, it } from 'vitest'
import { treemap } from './treemap'

describe('treemap', () => {
  it('gives every item its share and stays inside the area', () => {
    const items = [50, 25, 12, 8, 4, 1, 0].map((size) => ({ size }))
    const boxes = treemap(items, 200, 100)
    expect(boxes).toHaveLength(6)
    for (const b of boxes) {
      expect((b.w * b.h) / 20000).toBeCloseTo(b.item.size / 100, 5)
      expect(b.x + b.w).toBeLessThanOrEqual(200.0001)
      expect(b.y + b.h).toBeLessThanOrEqual(100.0001)
    }
  })

  it('has nothing to draw for an empty folder', () => {
    expect(treemap([], 100, 100)).toEqual([])
    expect(treemap([{ size: 0 }], 100, 100)).toEqual([])
  })
})
