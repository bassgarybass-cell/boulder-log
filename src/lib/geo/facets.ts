import type { Pt } from '../types'
import { polyArea, rasterPoly } from './raster'

type Field = { w: number; h: number; L: Float32Array; ignore: Uint8Array }
const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/**
 * A bounded one-apex polyhedron fit. Every ridge starts at an outline corner
 * and all faces share the SAME apex; an arbitrary shadow crossing a face cannot
 * introduce a T junction or an extra face.
 *
 * Near/far log-light differences remove broad illumination ramps before
 * scoring a ridge. A blurred cast shadow has little narrow-scale residual,
 * even when its overall brightness step exceeds the true crease. Quantiles
 * and signed agreement reject bolt dots; selected holds are excluded.
 */
export function apexFacets(c: Field, outline: Pt[]) {
  if (outline.length < 3 || outline.length > 8) return null
  const area = polyArea(outline), size = Math.sqrt(area)
  if (size < 25) return null
  // L* + 16 is proportional to the cube root of linear luminance above the
  // dark toe. A log difference therefore measures relative illumination.
  const light = Float32Array.from(c.L, v => 100 * Math.log(v + 16))
  const read = (x: number, y: number) => {
    x = Math.max(0, Math.min(c.w - 1.001, x)); y = Math.max(0, Math.min(c.h - 1.001, y))
    const ix = x | 0, iy = y | 0, u = x - ix, v = y - iy, i = iy * c.w + ix
    return (light[i] * (1 - u) + light[i + 1] * u) * (1 - v) +
      (light[i + c.w] * (1 - u) + light[i + c.w + 1] * u) * v
  }
  const near = Math.max(1.3, size * .008), far = near * 4
  const mask = rasterPoly(outline, c.w, c.h)
  const available = (x: number, y: number) => {
    const ix = Math.round(x), iy = Math.round(y), i = iy * c.w + ix
    return ix >= 0 && iy >= 0 && ix < c.w && iy < c.h && mask[i] && !c.ignore[i]
  }
  const ridge = (a: Pt, b: Pt, width = 1) => {
    const len = dist(a, b), nx = (b[1] - a[1]) / len, ny = (a[0] - b[0]) / len
    const close = near * width, wide = far * width
    const values: number[] = []
    for (let i = 0; i < 24; i++) {
      const t = .13 + .74 * (i + .5) / 24, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t
      if (!available(x, y) || !available(x - nx * wide, y - ny * wide) || !available(x + nx * wide, y + ny * wide)) continue
      const small = read(x + nx * close, y + ny * close) - read(x - nx * close, y - ny * close)
      const broad = read(x + nx * wide, y + ny * wide) - read(x - nx * wide, y - ny * wide)
      // Linear illumination is exactly cancelled; a sharp step keeps 75%.
      const residual = small - broad / 4
      values.push(6 * Math.asinh(residual / 6))
    }
    if (values.length < 10) return 0
    values.sort((a, b) => a - b)
    const trim = Math.floor(values.length * .25), core = values.slice(trim, values.length - trim)
    return Math.abs(core.reduce((a, b) => a + b, 0) / core.length)
  }
  const valid = (p: Pt) => outline.every((a, i) =>
    cross(a, outline[(i + 1) % outline.length], p) > area * .055)
  const score = (p: Pt, width = 1) => {
    if (!valid(p)) return -Infinity
    const edges = outline.map(v => ridge(v, p, width)).sort((a, b) => a - b)
    // Reward agreement across distinct corners, not one dominant dark band.
    const bounded = (v: number) => 8 * v / (v + 4)
    return edges.reduce((s, v) => s + bounded(v), 0) / edges.length +
      bounded(edges[Math.floor(edges.length / 3)]) * .5
  }
  const loX = Math.min(...outline.map(p => p[0])), hiX = Math.max(...outline.map(p => p[0]))
  const loY = Math.min(...outline.map(p => p[1])), hiY = Math.max(...outline.map(p => p[1]))
  const seeds: { apex: Pt; score: number }[] = []
  for (let y = loY; y < hiY; y += size / 14) for (let x = loX; x < hiX; x += size / 14) {
    const apex: Pt = [x, y], value = score(apex, 2.5)
    if (Number.isFinite(value)) seeds.push({ apex, score: value })
  }
  seeds.sort((a, b) => b.score - a.score)
  let best = seeds[0]
  if (!best) return null
  best = { apex: best.apex, score: -Infinity }
  // Multiple starts prevent a strong shadow or an occluding hold from fixing
  // the result at the nearest coarse-grid maximum.
  const starts: typeof seeds = []
  for (const seed of seeds) {
    if (starts.every(other => dist(seed.apex, other.apex) > size * .09)) starts.push(seed)
    if (starts.length === 6) break
  }
  for (const seed of starts) {
    let current = seed
    // Wide profiles capture a coarse-grid basin; finish with narrow profiles
    // so the final decision suppresses soft shadows and locates the crease.
    for (const [step, width] of [[size / 28, 2.5], [size / 56, 1.5], [size / 112, 1], [.5, 1]]) {
      current = { apex: current.apex, score: score(current.apex, width) }
      for (let pass = 0; pass < 4; pass++) {
        const previous = current
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          const apex: Pt = [previous.apex[0] + dx * step, previous.apex[1] + dy * step], value = score(apex, width)
          if (value > current.score) current = { apex, score: value }
        }
        if (current === previous) break
      }
    }
    if (current.score > best.score) best = current
  }
  const evidence = outline.map(v => ridge(v, best.apex))
  // A missing radial edge is evidence AGAINST this topology. Do not invent an
  // apex for a truncated prism or for several unrelated brightness regions.
  if (Math.min(...evidence) < .55 || evidence.filter(v => v > .8).length < Math.max(3, outline.length - 1) || best.score < 1.6) return null
  return {
    faces: outline.map((v, i) => [v, outline[(i + 1) % outline.length], best.apex]),
    apex: best.apex,
    score: best.score,
    evidence,
  }
}
