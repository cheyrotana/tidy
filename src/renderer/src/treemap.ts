export interface Box<T> {
  item: T
  x: number
  y: number
  w: number
  h: number
}

/** Fill a width x height area with boxes sized by weight, kept as square as possible. */
export function treemap<T extends { size: number }>(
  items: T[],
  width: number,
  height: number
): Box<T>[] {
  const total = items.reduce((n, i) => n + i.size, 0)
  if (!total) return []
  const scale = (width * height) / total
  const boxes: Box<T>[] = []
  let left = items.filter((i) => i.size > 0).sort((a, b) => b.size - a.size)
  let [x, y, w, h] = [0, 0, width, height]
  while (left.length) {
    const side = Math.min(w, h)
    let count = 1
    let best = Infinity
    let area = 0
    for (let n = 1; n <= left.length; n++) {
      const sum = area + left[n - 1].size * scale
      const thick = sum / side
      const long = (left[0].size * scale) / thick
      const short = (left[n - 1].size * scale) / thick
      const worst = Math.max(thick / short, long / thick)
      if (worst > best) break
      best = worst
      area = sum
      count = n
    }
    const thick = area / side
    let along = 0
    for (const item of left.slice(0, count)) {
      const length = (item.size * scale) / thick
      boxes.push(
        w >= h
          ? { item, x, y: y + along, w: thick, h: length }
          : { item, x: x + along, y, w: length, h: thick }
      )
      along += length
    }
    if (w >= h) {
      x += thick
      w -= thick
    } else {
      y += thick
      h -= thick
    }
    left = left.slice(count)
  }
  return boxes
}
