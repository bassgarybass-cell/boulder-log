import type { Pt } from './types'

/**
 * Turn SAM low-res logits (256x256 covering the padded 1024 input) into a smooth polygon
 * for the object under the click. Coordinates returned in the 1024-space of the resized input.
 */
export interface MaskPick {
  pts: Pt[]
  areaFrac: number
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DY = [0, 1, 1, 1, 0, -1, -1, -1]

function floodFill(bin: Uint8Array, w: number, h: number, sx: number, sy: number, out: Uint8Array) {
  let count = 0
  let minX = sx, maxX = sx, minY = sy, maxY = sy
  const stack = [sy * w + sx]
  out[sy * w + sx] = 1
  while (stack.length) {
    const i = stack.pop()!
    count++
    const x = i % w, y = (i / w) | 0
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    for (let d = 0; d < 8; d += 2) {
      const nx = x + DX[d], ny = y + DY[d]
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const j = ny * w + nx
      if (bin[j] && !out[j]) {
        out[j] = 1
        stack.push(j)
      }
    }
  }
  return { count, minX, maxX, minY, maxY }
}

function findSeed(bin: Uint8Array, w: number, h: number, x: number, y: number, r: number): [number, number] | null {
  let best: [number, number] | null = null
  let bd = Infinity
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      if (bin[ny * w + nx]) {
        const d = dx * dx + dy * dy
        if (d < bd) {
          bd = d
          best = [nx, ny]
        }
      }
    }
  return best
}

/** Moore-neighbour boundary trace of the (single) component in `m`. */
function trace(m: Uint8Array, w: number, h: number): Pt[] {
  let start = -1
  for (let i = 0; i < w * h; i++) if (m[i]) { start = i; break }
  if (start < 0) return []
  const sx = start % w, sy = (start / w) | 0
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1
  const pts: Pt[] = [[sx, sy]]
  let x = sx, y = sy
  let dir = 7
  const maxSteps = w * h * 4
  for (let step = 0; step < maxSteps; step++) {
    let found = false
    const startDir = dir % 2 === 0 ? (dir + 7) % 8 : (dir + 6) % 8
    for (let k = 0; k < 8; k++) {
      const d = (startDir + k) % 8
      const nx = x + DX[d], ny = y + DY[d]
      if (at(nx, ny)) {
        x = nx; y = ny; dir = d; found = true
        break
      }
    }
    if (!found) break // single pixel
    if (x === sx && y === sy) break
    pts.push([x, y])
  }
  return pts
}

function rdp(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 4) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay] = pts[a], [bx, by] = pts[b]
    const dx = bx - ax, dy = by - ay
    const len = Math.hypot(dx, dy) || 1
    let md = 0, mi = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len
      if (d > md) { md = d; mi = i }
    }
    if (md > eps && mi > 0) {
      keep[mi] = 1
      stack.push([a, mi], [mi, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}

function chaikin(pts: Pt[], iters: number): Pt[] {
  let p = pts
  for (let it = 0; it < iters; it++) {
    const q: Pt[] = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length]
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25])
      q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    p = q
  }
  return p
}

/**
 * logits: Float32Array for ONE mask (256*256). valid: valid size in low-res cells.
 * click: in 1024-space. Returns polygon in 1024-space or null.
 */
export function logitsToPolygon(
  logits: Float32Array, lw: number, lh: number, validW: number, validH: number, cx: number, cy: number,
): MaskPick | null {
  const bin = new Uint8Array(lw * lh)
  for (let y = 0; y < validH; y++) for (let x = 0; x < validW; x++) bin[y * lw + x] = logits[y * lw + x] > 0 ? 1 : 0
  const scale = 1024 / lw
  const seed = findSeed(bin, lw, lh, Math.min(validW - 1, Math.floor(cx / scale)), Math.min(validH - 1, Math.floor(cy / scale)), 2)
  if (!seed) return null
  const comp = new Uint8Array(lw * lh)
  const bb = floodFill(bin, lw, lh, seed[0], seed[1], comp)
  const areaFrac = bb.count / (validW * validH)

  // Upsample the component's neighbourhood to full 1024-space with bilinear logits.
  const pad = 2
  const x0 = Math.max(0, bb.minX - pad), y0 = Math.max(0, bb.minY - pad)
  const x1 = Math.min(validW - 1, bb.maxX + pad), y1 = Math.min(validH - 1, bb.maxY + pad)
  const S = scale
  const hw = (x1 - x0 + 1) * S, hh = (y1 - y0 + 1) * S
  const hi = new Uint8Array(hw * hh)
  // dilate component by 1 cell so bilinear edges are not clipped
  const near = (gx: number, gy: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = gx + dx, ny = gy + dy
      if (nx >= 0 && ny >= 0 && nx < lw && ny < lh && comp[ny * lw + nx]) return true
    }
    return false
  }
  const L = (gx: number, gy: number) => {
    gx = Math.max(0, Math.min(validW - 1, gx)); gy = Math.max(0, Math.min(validH - 1, gy))
    return logits[gy * lw + gx]
  }
  for (let v = 0; v < hh; v++) {
    const fy = (y0 * S + v + 0.5) / S - 0.5
    const gy = Math.floor(fy), ay = fy - gy
    for (let u = 0; u < hw; u++) {
      const fx = (x0 * S + u + 0.5) / S - 0.5
      const gx = Math.floor(fx), ax = fx - gx
      const cgx = Math.round(fx), cgy = Math.round(fy)
      if (!near(cgx, cgy)) continue
      const val = (L(gx, gy) * (1 - ax) + L(gx + 1, gy) * ax) * (1 - ay) + (L(gx, gy + 1) * (1 - ax) + L(gx + 1, gy + 1) * ax) * ay
      if (val > 0) hi[v * hw + u] = 1
    }
  }
  // keep the hi-res component nearest the click
  const lcx = Math.round(cx - x0 * S), lcy = Math.round(cy - y0 * S)
  const hseed = findSeed(hi, hw, hh, Math.max(0, Math.min(hw - 1, lcx)), Math.max(0, Math.min(hh - 1, lcy)), Math.max(hw, hh))
  if (!hseed) return null
  const hcomp = new Uint8Array(hw * hh)
  floodFill(hi, hw, hh, hseed[0], hseed[1], hcomp)
  const raw = trace(hcomp, hw, hh)
  if (raw.length < 3) return null
  const simple = rdp(raw, 1.0)
  const smooth = chaikin(simple.length >= 3 ? simple : raw, 2)
  return { pts: smooth.map(([x, y]) => [x + x0 * S + 0.5, y + y0 * S + 0.5] as Pt), areaFrac }
}
