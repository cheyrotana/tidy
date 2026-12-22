// Draws Tidy's icons (no image libraries needed): a teal tile with a white folder holding
// sorted lines and a small sparkle. Run with `npm run icons`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const CRC = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
const crc32 = (buf) => {
  let c = -1
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// Signed distance to a rounded rectangle (all in 0..1 icon units).
const roundRect = (x, y, x0, y0, x1, y1, r) => {
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const qx = Math.abs(x - cx) - ((x1 - x0) / 2 - r)
  const qy = Math.abs(y - cy) - ((y1 - y0) / 2 - r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}
const inside = (d) => d <= 0

// Slate desk tile, manila folder with a sheet of paper sticking out.
const DESK_TOP = [58, 73, 80]
const DESK_BOTTOM = [38, 49, 54]
const BACK = [212, 173, 98]
const FRONT_TOP = [245, 220, 156]
const FRONT_BOTTOM = [232, 197, 116]
const SHEET = [255, 255, 255]
const RULE = [214, 222, 232]

function sample(x, y, tray) {
  const m = tray ? 0.02 : 0.06
  if (!inside(roundRect(x, y, m, m, 1 - m, 1 - m, tray ? 0.2 : 0.22))) return null
  let c = DESK_TOP.map((t, i) => t + (DESK_BOTTOM[i] - t) * y)
  // Back of the folder and its tab
  if (
    inside(roundRect(x, y, 0.17, 0.24, 0.47, 0.42, 0.05)) ||
    inside(roundRect(x, y, 0.17, 0.3, 0.83, 0.78, 0.05))
  )
    c = BACK
  // A sheet of paper, with faint lines on the big icon
  if (inside(roundRect(x, y, 0.25, 0.27, 0.77, 0.6, 0.02))) {
    c = SHEET
    if (!tray && [0.35, 0.42, 0.49].some((ly) => Math.abs(y - ly) < 0.008) && x > 0.3 && x < 0.72)
      c = RULE
  }
  // Front flap
  if (inside(roundRect(x, y, 0.17, 0.44, 0.83, 0.78, 0.05))) {
    const t = (y - 0.44) / 0.34
    c = FRONT_TOP.map((v, i) => v + (FRONT_BOTTOM[i] - v) * t)
  }
  return c
}

function draw(size, tray = false) {
  const out = Buffer.alloc(size * size * 4)
  const ss = 5
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let j = 0; j < ss; j++) {
        for (let i = 0; i < ss; i++) {
          const c = sample((px + (i + 0.5) / ss) / size, (py + (j + 0.5) / ss) / size, tray)
          if (!c) continue
          r += c[0]
          g += c[1]
          b += c[2]
          a++
        }
      }
      const o = (py * size + px) * 4
      if (a) {
        out[o] = Math.round(r / a)
        out[o + 1] = Math.round(g / a)
        out[o + 2] = Math.round(b / a)
      }
      out[o + 3] = Math.round((a / (ss * ss)) * 255)
    }
  }
  return png(size, out)
}

mkdirSync('resources', { recursive: true })
mkdirSync('build', { recursive: true })
writeFileSync('resources/icon.png', draw(512))
writeFileSync('build/icon.png', draw(512))
writeFileSync('resources/tray.png', draw(32, true))
console.log('Wrote resources/icon.png, build/icon.png, resources/tray.png')
