/**
 * Photo-driven volume reconstruction. All searches are crop-local and bounded; no model,
 * reference geometry, colour-specific coordinates, or network access is used.
 */
import type { Pt } from '../types'
import type { GeoShape, Tone, ToneCount } from './types'
import { blur, blurMasked, catmullD, components, lstar, polyArea, polyD, rasterPoly, rdpClosed, smoothBin, smoothClosed, traceComp } from './raster'
import { apexFacets } from './facets'

type Image = { rgba: Uint8ClampedArray; w: number; h: number }
type Crop = { w: number; h: number; L: Float32Array; rgb: Float32Array; mask: Uint8Array; ignore: Uint8Array<ArrayBuffer>; toImage: (p: Pt) => Pt; scale: number }
const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const distance = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const centre = (p: Pt[]): Pt => [p.reduce((s, v) => s + v[0], 0) / p.length, p.reduce((s, v) => s + v[1], 0) / p.length]
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

function hull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), lo: Pt[] = [], hi: Pt[] = []
  for (const v of p) { while (lo.length > 1 && cross(lo.at(-2)!, lo.at(-1)!, v) <= 0) lo.pop(); lo.push(v) }
  for (const v of p.reverse()) { while (hi.length > 1 && cross(hi.at(-2)!, hi.at(-1)!, v) <= 0) hi.pop(); hi.push(v) }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)]
}
function inside(p: Pt[], x: number, y: number) {
  for (let i = 0; i < p.length; i++) if (cross(p[i], p[(i + 1) % p.length], [x, y]) < -0.01) return false
  return true
}
function sample(c: Crop, x: number, y: number) {
  x = clamp(x, 0, c.w - 1.001); y = clamp(y, 0, c.h - 1.001)
  const ix = x | 0, iy = y | 0, u = x - ix, v = y - iy, i = iy * c.w + ix
  return (c.L[i] * (1 - u) + c.L[i + 1] * u) * (1 - v) + (c.L[i + c.w] * (1 - u) + c.L[i + c.w + 1] * u) * v
}

function crop(img: Image, pts: Pt[]): Crop {
  const pad = Math.ceil(Math.max(
    Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])),
    Math.max(...pts.map(p => p[1])) - Math.min(...pts.map(p => p[1])),
  ) * .035) + 4
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0]))) - pad)
  const y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1]))) - pad)
  const x1 = Math.min(img.w, Math.ceil(Math.max(...pts.map(p => p[0]))) + pad)
  const y1 = Math.min(img.h, Math.ceil(Math.max(...pts.map(p => p[1]))) + pad)
  const scale = Math.max(1, Math.max(x1 - x0, y1 - y0) / 420)
  const w = Math.max(3, Math.ceil((x1 - x0) / scale)), h = Math.max(3, Math.ceil((y1 - y0) / scale))
  const L = new Float32Array(w * h), rgb = new Float32Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (Math.min(img.h - 1, Math.floor(y0 + (y + .5) * scale)) * img.w + Math.min(img.w - 1, Math.floor(x0 + (x + .5) * scale))) * 4
    const i = y * w + x
    L[i] = lstar(img.rgba[j], img.rgba[j + 1], img.rgba[j + 2])
    for (let k = 0; k < 3; k++) rgb[i * 3 + k] = img.rgba[j + k]
  }
  const local = pts.map(([x, y]): Pt => [(x - x0) / scale, (y - y0) / scale])
  return { w, h, L: blur(L, w, h, .85), rgb, mask: rasterPoly(local, w, h), ignore: new Uint8Array(w * h), scale, toImage: ([x, y]) => [x0 + x * scale, y0 + y * scale] }
}

/** Remove wall/shadow bridges in coloured masks using their dominant chroma direction. */
function cleanMask(c: Crop, colored: boolean, chromaFraction = .38, quantile = .5, minimumCoverage = 0) {
  if (!colored) return smoothBin(c.mask, c.w, c.h, 1)
  const hist = new Float32Array(36), chroma = new Float32Array(c.mask.length), angle = new Float32Array(c.mask.length)
  for (let i = 0; i < c.mask.length; i++) {
    const [r, g, b] = c.rgb.subarray(i * 3, i * 3 + 3)
    const a = r - (g + b) / 2, v = (g - b) * .866
    chroma[i] = Math.hypot(a, v) / Math.max(30, r, g, b)
    angle[i] = (Math.atan2(v, a) + Math.PI * 2) % (Math.PI * 2)
    if (c.mask[i]) hist[Math.floor(angle[i] * 36 / (Math.PI * 2))] += chroma[i]
  }
  let best = 0
  for (let i = 1; i < 36; i++) if (hist[i] > hist[best]) best = i
  const a = (best + .5) * Math.PI * 2 / 36
  const strengths: number[] = []
  for (let i = 0; i < c.mask.length; i++) if (c.mask[i] && chroma[i] > .12 && Math.cos(angle[i] - a) > .92) strengths.push(chroma[i])
  strengths.sort((a, b) => a - b)
  const sat = strengths[Math.floor(strengths.length * quantile)] ?? 0
  const selected = c.mask.reduce((s, v) => s + v, 0)
  if (sat < .18 || strengths.length < selected * minimumCoverage) return smoothBin(c.mask, c.w, c.h, 1)
  const m = new Uint8Array(c.mask.length)
  const expanded = smoothBin(c.mask, c.w, c.h, Math.max(2, Math.sqrt(strengths.length) * .023), .06)
  for (let i = 0; i < m.length; i++) m[i] = expanded[i] && chroma[i] > sat * chromaFraction && Math.cos(angle[i] - a) > .86 ? 1 : 0
  // A subpixel closing fills bolt holes but does not seal a real gap between instances.
  return smoothBin(m, c.w, c.h, .85, .45)
}

/** A narrow bridge has opposing convexity defects; accept only two substantial convex children. */
function splitNecks(p: Pt[], depth = 0): Pt[][] {
  if (depth >= 5) return [p]
  const size = Math.sqrt(polyArea(p)), q = rdpClosed(p, Math.max(1.3, size * .018))
  const concave = q.map((v, i) => cross(q[(i + q.length - 1) % q.length], v, q[(i + 1) % q.length]) < -size * size * .0025 ? i : -1).filter(i => i >= 0)
  let split: [Pt[], Pt[]] | undefined, score = 0
  for (let a = 0; a < concave.length; a++) for (let b = a + 1; b < concave.length; b++) {
    const i = concave[a], j = concave[b], left = q.slice(i, j + 1), right = [...q.slice(j), ...q.slice(0, i + 1)]
    const aa = polyArea(left), ab = polyArea(right)
    if (Math.min(aa, ab) < size * size * .16 || distance(q[i], q[j]) > Math.sqrt(Math.min(aa, ab)) * .65) continue
    const solidity = Math.min(aa / polyArea(hull(left)), ab / polyArea(hull(right)))
    const gain = solidity - polyArea(q) / polyArea(hull(q))
    if (solidity > .92 && gain > .035 && gain > score) { score = gain; split = [left, right] }
  }
  // A chain of three or more objects has one convex child and a still-concave
  // remainder. Requiring BOTH children to be convex leaves the whole chain merged.
  const simpleSplit = !!split
  if (!split && polyArea(q) / polyArea(hull(q)) < .85) {
    for (let a = 0; a < concave.length; a++) for (let b = a + 1; b < concave.length; b++) {
      const i = concave[a], j = concave[b], left = q.slice(i, j + 1), right = [...q.slice(j), ...q.slice(0, i + 1)]
      const aa = polyArea(left), ab = polyArea(right), sa = aa / polyArea(hull(left)), sb = ab / polyArea(hull(right))
      if (Math.min(aa, ab) < Math.max(45, size * size * .045) || distance(q[i], q[j]) > Math.sqrt(Math.min(aa, ab)) * .95) continue
      const gain = (aa * sa + ab * sb) / (aa + ab) - polyArea(q) / polyArea(hull(q))
      if (Math.max(sa, sb) > .87 && Math.min(sa, sb) > .42 && gain > Math.max(.035, score)) { score = gain; split = [left, right] }
    }
  }
  if (!split) return [p]
  // Keep the actual curved boundary on each side of the straight cut.
  const nearest = (v: Pt) => p.reduce((best, q, i) => distance(q, v) < distance(p[best], v) ? i : best, 0)
  const i = nearest(split[0][0]), j = nearest(split[0].at(-1)!)
  const arc = (a: number, b: number) => a <= b ? p.slice(a, b + 1) : [...p.slice(a), ...p.slice(0, b + 1)]
  const parts = [arc(i, j), arc(j, i)]
  if (simpleSplit) return split.flatMap((q, k) => splitNecks(curvedOutline(parts[k]) ? parts[k] : q, depth + 1))
  return parts.flatMap(q => splitNecks(q, depth + 1))
}

/** TLS line fit to each straight boundary run, then intersect neighbouring fitted lines. */
export function outline(points: Pt[]) {
  const size = Math.sqrt(polyArea(points)), raw = hull(points)
  let q = rdpClosed(raw, Math.max(1.5, size * .018))
  for (let pass = 0; pass < 6 && q.length > 3; pass++) {
    const i = q.findIndex((p, i) => distance(p, q[(i + 1) % q.length]) < size * .12)
    if (i < 0) break
    // A short corner bevel is replaced by the intersection of its two long neighbours.
    const a = q[(i + q.length - 1) % q.length], b = q[i], d = q[(i + 1) % q.length], e = q[(i + 2) % q.length]
    const den = (b[0] - a[0]) * (e[1] - d[1]) - (b[1] - a[1]) * (e[0] - d[0])
    if (Math.abs(den) < 1) break
    const t = ((d[0] - a[0]) * (e[1] - d[1]) - (d[1] - a[1]) * (e[0] - d[0])) / den
    const v: Pt = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    if (distance(v, b) > size * .18) break
    q[i] = v
    q.splice((i + 1) % q.length, 1)
  }
  // Suppress short bevels caused by SAM's low-resolution logits.
  for (let k = 0; k < 8 && q.length > 3; k++) {
    let best = -1, cost = size * .07
    for (let i = 0; i < q.length; i++) {
      const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length]
      const d = Math.abs(cross(a, b, q[i])) / Math.max(1, distance(a, b))
      if (d < cost) { best = i; cost = d }
    }
    if (best < 0) break
    q.splice(best, 1)
  }
  const lines = q.map((a, i) => {
    const b = q[(i + 1) % q.length], len = distance(a, b)
    const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len
    const run = points.filter(p => {
      const t = (p[0] - a[0]) * dx + (p[1] - a[1]) * dy
      return t > len * .12 && t < len * .88 && Math.abs(cross(a, b, p)) / len < Math.max(2, size * .025)
    })
    if (run.length < 4) return { c: a, d: [dx, dy] as Pt }
    const c = centre(run)
    let xx = 0, xy = 0, yy = 0
    for (const p of run) { const x = p[0] - c[0], y = p[1] - c[1]; xx += x * x; xy += x * y; yy += y * y }
    const theta = .5 * Math.atan2(2 * xy, xx - yy)
    return { c, d: [Math.cos(theta), Math.sin(theta)] as Pt }
  })
  const fit = lines.map((b, i) => {
    const a = lines[(i + lines.length - 1) % lines.length], den = a.d[0] * b.d[1] - a.d[1] * b.d[0]
    if (Math.abs(den) < .15) return q[i]
    const t = ((b.c[0] - a.c[0]) * b.d[1] - (b.c[1] - a.c[1]) * b.d[0]) / den
    const p: Pt = [a.c[0] + a.d[0] * t, a.c[1] + a.d[1] * t]
    return distance(p, q[i]) < size * .10 ? p : q[i]
  })
  return fit
}

/** Sustained contrast across a segment, clipped so a bolt or chalk mark cannot dominate. */
function edge(c: Crop, a: Pt, b: Pt, signed = false) {
  const len = distance(a, b)
  if (len < 3) return 0
  const nx = (b[1] - a[1]) / len, ny = (a[0] - b[0]) / len
  const n = Math.max(8, Math.min(36, Math.ceil(len / 2)))
  const values: number[] = []
  for (let i = 0; i < n; i++) {
    const [x, y] = mix(a, b, .1 + .8 * (i + .5) / n)
    if (c.ignore[(Math.round(y) * c.w + Math.round(x))]) continue
    const d = sample(c, x + nx * 2, y + ny * 2) - sample(c, x - nx * 2, y - ny * 2)
    values.push(clamp(d, -12, 12))
  }
  values.sort((a, b) => a - b)
  if (values.length < n / 2) return 0
  const count = values.length, trim = Math.floor(count * .2)
  let sum = 0
  for (let i = trim; i < count - trim; i++) sum += values[i]
  return (signed ? sum : Math.abs(sum)) / (count - trim * 2)
}
function ringFaces(o: Pt[], p: Pt[]) {
  return [...o.map((a, i) => [a, o[(i + 1) % o.length], p[(i + 1) % p.length], p[i]]), p]
}
/** A thin raised lip has a bright ridge between its two face boundaries. */
function ridge(c: Crop, a: Pt, b: Pt) {
  const len = distance(a, b), nx = (b[1] - a[1]) / len, ny = (a[0] - b[0]) / len
  if (len < 3) return 0
  const values: number[] = []
  for (let i = 0; i < 24; i++) {
    const [x, y] = mix(a, b, .1 + .8 * (i + .5) / 24)
    if (c.ignore[Math.round(y) * c.w + Math.round(x)]) continue
    const centre = sample(c, x, y)
    const sides = (sample(c, x + nx * 3, y + ny * 3) + sample(c, x - nx * 3, y - ny * 3)) / 2
    values.push(clamp(centre - sides, -5, 8))
  }
  values.sort((a, b) => a - b)
  if (values.length < 12) return 0
  const trim = Math.floor(values.length * .2), core = values.slice(trim, values.length - trim)
  return core.reduce((a, b) => a + b, 0) / core.length
}
function ringScore(o: Pt[], p: Pt[], measure: (a: Pt, b: Pt, lip: boolean) => number) {
  let score = 0
  for (let i = 0; i < p.length; i++) {
    if (!inside(o, ...p[i]) || cross(p[(i + p.length - 1) % p.length], p[i], p[(i + 1) % p.length]) <= 0) return -Infinity
    const j = (i + 1) % p.length
    const ox = o[j][0] - o[i][0], oy = o[j][1] - o[i][1], px = p[j][0] - p[i][0], py = p[j][1] - p[i][1]
    const angle = Math.abs(ox * py - oy * px) / Math.max(1, Math.hypot(ox, oy) * Math.hypot(px, py))
    // Saturate each boundary independently: a single bright lower lip must not
    // outweigh several missing upper edges and pull the entire pocket downwards.
    const response = measure(p[i], p[j], true)
    score += Math.min(6, response) + measure(o[i], p[i], false) - angle * 2.5
  }
  return score / p.length
}

/** Fit an inset face to image edges, first globally, then refine its corners independently. */
function pocket(c: Crop, o: Pt[]) {
  if (o.length < 6 || o.length > 8) return null
  const mid = centre(o), size = Math.sqrt(polyArea(o))
  // Corner refinement changes only two lip edges and one radial seam. Reuse the
  // other measurements by endpoint identity; this does not approximate the fit.
  const caches = [new WeakMap<Pt, WeakMap<Pt, number>>(), new WeakMap<Pt, WeakMap<Pt, number>>()]
  const measure = (a: Pt, b: Pt, lip: boolean) => {
    const cache = caches[lip ? 1 : 0]
    let row = cache.get(a)
    if (!row) { row = new WeakMap(); cache.set(a, row) }
    let value = row.get(b)
    if (value === undefined) {
      value = lip ? Math.max(0, ridge(c, a, b)) * 1.5 + .6 * edge(c, a, b) : .2 * edge(c, a, b)
      row.set(b, value)
    }
    return value
  }
  const samples = pixels(c, o).filter((_, i) => i % 3 === 0)
  const scoreFor = (p: Pt[]) => {
    for (let i = 0; i < p.length; i++) {
      const ratio = distance(p[i], p[(i + 1) % p.length]) / distance(o[i], o[(i + 1) % o.length])
      if (ratio < .45 || ratio > 1.15) return -Infinity
    }
    const e = ringScore(o, p, measure)
    if (!Number.isFinite(e)) return e
    const n = p.length, sums = new Float64Array(n + 1), squares = new Float64Array(n + 1), counts = new Int32Array(n + 1)
    // Each sample is already inside the outer polygon. Classify the annulus with
    // the inset half-planes and radial seams, avoiding seven polygon scans.
    const innerLines = p.map((a, i) => {
      const b = p[(i + 1) % n]
      return [a[1] - b[1], b[0] - a[0], b[1] * a[0] - b[0] * a[1]]
    })
    const radialLines = p.map((b, i) => {
      const a = o[i]
      return [a[1] - b[1], b[0] - a[0], b[1] * a[0] - b[0] * a[1]]
    })
    const innerSide = new Float64Array(n), radialSide = new Float64Array(n)
    for (const [x, y, L] of samples) {
      let face = n, central = true
      for (let i = 0; i < n; i++) {
        const a = innerLines[i]
        innerSide[i] = a[0] * x + a[1] * y + a[2]
        if (innerSide[i] < -.01) central = false
      }
      if (!central) {
        for (let i = 0; i < n; i++) { const a = radialLines[i]; radialSide[i] = a[0] * x + a[1] * y + a[2] }
        face = -1
        for (let i = 0; i < n; i++) if (innerSide[i] <= .01 && radialSide[i] <= .01 && radialSide[(i + 1) % n] >= -.01) { face = i; break }
        if (face < 0) return -Infinity
      }
      sums[face] += L; squares[face] += L * L; counts[face]++
    }
    let error = 0
    // The centre contains both the floor and its recessed side walls. Treating
    // them as one flat face rewards a shrunken pocket at the floor boundary.
    for (let i = 0; i <= n; i++) if (counts[i]) error += (squares[i] - sums[i] ** 2 / counts[i]) * (i === n ? .2 : 1)
    return e - Math.sqrt(error / Math.max(1, samples.length)) * .9
  }
  let best: Pt[] = [], score = -Infinity
  const seeds: { p: Pt[]; score: number }[] = []
  for (let s = .42; s <= .77; s += .05) for (let dy = -.12; dy <= .16; dy += .04) for (let dx = -.12; dx <= .12; dx += .04) {
    const p = o.map((v): Pt => [mid[0] + (v[0] - mid[0]) * s + dx * size, mid[1] + (v[1] - mid[1]) * s + dy * size])
    const v = scoreFor(p)
    if (Number.isFinite(v)) seeds.push({ p, score: v })
    if (v > score) { score = v; best = p }
  }
  if (best.length !== o.length) return null
  seeds.sort((a, b) => b.score - a.score)
  const starts: typeof seeds = []
  for (const seed of seeds) {
    if (starts.some(v => v.p.reduce((s, p, i) => s + distance(p, seed.p[i]), 0) / o.length < size * .06)) continue
    starts.push(seed)
    if (starts.length === 3) break
  }
  for (const initial of starts) {
    const current = initial.p.map(p => [...p] as Pt)
    let currentScore = initial.score
    for (const step of [size * .035, size * .018, size * .008]) for (let pass = 0; pass < 2; pass++) {
      // Move an entire supporting line, intersecting its neighbours. Shared
      // corners stay snapped, and both ends can cross a ridge's shallow valley
      // together instead of getting stuck in vertex-only coordinate descent.
      for (let i = 0; i < current.length; i++) {
        const j = (i + 1) % current.length, a = current[i], b = current[j], len = distance(a, b)
        const nx = (a[1] - b[1]) / len, ny = (b[0] - a[0]) / len
        let next = current.slice(), value = currentScore
        for (const sign of [-1, 1]) {
          const candidate = current.slice()
          for (const [k, neighbour] of [[i, (i + current.length - 1) % current.length], [j, (j + 1) % current.length]]) {
            const p = current[k], q = current[neighbour], dx = p[0] - q[0], dy = p[1] - q[1]
            const t = sign * step / (nx * dx + ny * dy)
            candidate[k] = [p[0] + dx * t, p[1] + dy * t]
          }
          if (candidate.some((p, k) => !p.every(Number.isFinite) || distance(p, initial.p[k]) > size * .2)) continue
          const v = scoreFor(candidate)
          if (v > value) { next = candidate; value = v }
        }
        current.splice(0, current.length, ...next); currentScore = value
      }
      for (let i = 0; i < current.length; i++) {
        const start = current[i]
        let next = start, value = currentScore
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) {
          const candidate: Pt = [start[0] + dx * step, start[1] + dy * step]
          if (distance(candidate, initial.p[i]) > size * .15) continue
          current[i] = candidate
          const v = scoreFor(current)
          if (v > value) { value = v; next = candidate }
        }
        current[i] = next; currentScore = value
      }
    }
    if (currentScore > score) { best = current; score = currentScore }
  }
  const responses = best.map((p, i) => edge(c, p, best[(i + 1) % best.length]))
  const coherent = responses.filter(v => v > 1.2).length
  const frac = polyArea(best) / polyArea(o)
  const confidence = ringScore(o, best, measure)
  if (coherent < Math.ceil(o.length * .5) || confidence < 2.1 || frac < .13 || frac > .65) return null
  return { inner: best, score: confidence, faces: ringFaces(o, best) }
}

function intersectLines(lines: { nx: number; ny: number; d: number }[]): Pt[] | null {
  const out: Pt[] = []
  for (let i = 0; i < lines.length; i++) {
    const a = lines[(i + lines.length - 1) % lines.length], b = lines[i], den = a.nx * b.ny - a.ny * b.nx
    if (Math.abs(den) < .08) return null
    out.push([(a.d * b.ny - a.ny * b.d) / den, (a.nx * b.d - a.d * b.nx) / den])
  }
  return out
}

function splitLine(p: Pt[], nx: number, ny: number, d: number) {
  const halves: Pt[][] = [[], []]
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], av = a[0] * nx + a[1] * ny - d, bv = b[0] * nx + b[1] * ny - d
    halves[av >= 0 ? 0 : 1].push(a)
    if ((av > 0 && bv < 0) || (av < 0 && bv > 0)) {
      const v = mix(a, b, av / (av - bv)); halves[0].push(v); halves[1].push(v)
    }
  }
  return halves
}

/** Look just inside the recovered lip for a second edge (the recessed floor).
 * Intersect offset supporting lines so the bevel remains a watertight planar ring. */
function insetFloor(c: Crop, lip: Pt[], size: number) {
  const lines = lip.map((a, i) => {
    const b = lip[(i + 1) % lip.length], len = distance(a, b), nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len
    let best = 0, offset = size * .025
    for (let d = Math.max(2, size * .012); d <= size * .16; d += 1.5) {
      const pa: Pt = [a[0] + nx * d, a[1] + ny * d], pb: Pt = [b[0] + nx * d, b[1] + ny * d]
      // With top-left light the inward-facing lower/right walls are dark.
      // Their floor boundary brightens towards the centre; the adjacent bright
      // lip has the opposite polarity and must not win this search.
      const polarity = nx + ny >= 0 ? 1 : -1
      const response = polarity * edge(c, mix(pa, pb, .15), mix(pa, pb, .85), true) - d / size * 2
      if (response > best) { best = response; offset = d }
    }
    // The lower recessed wall can be considerably deeper than the upper lip.
    // Keep the observed offset instead of clamping every face to a thin ring.
    return { nx, ny, d: a[0] * nx + a[1] * ny + offset, response: best }
  })
  if (lines.filter(v => v.response > 1.2).length < Math.ceil(lip.length / 2)) return null
  const floor = intersectLines(lines)
  if (!floor || floor.some(p => !p.every(Number.isFinite) || !inside(lip, ...p)) || polyArea(floor) < polyArea(lip) * .4) return null
  return floor
}
type Pixel = [number, number, number]
function pixels(c: Crop, p: Pt[]): Pixel[] {
  const out: Pixel[] = [], step = Math.max(2, Math.sqrt(polyArea(p) / 1800))
  const minX = Math.min(...p.map(v => v[0])), maxX = Math.max(...p.map(v => v[0]))
  const minY = Math.min(...p.map(v => v[1])), maxY = Math.max(...p.map(v => v[1]))
  for (let y = minY + 1; y < maxY; y += step) for (let x = minX + 1; x < maxX; x += step)
    if (!c.ignore[Math.round(y) * c.w + Math.round(x)] && inside(p, x, y)) out.push([x, y, sample(c, x, y)])
  return out
}

/** General volumes: a small convex planar partition, selected by photometric variance reduction. */
function planes(c: Crop, o: Pt[]) {
  const all = pixels(c, o), size = Math.sqrt(polyArea(o))
  const parts = [{ poly: o, pixels: all }]
  for (let iteration = 0; iteration < 3; iteration++) {
    let best: { i: number; nx: number; ny: number; d: number; gain: number } | undefined
    parts.forEach((part, index) => {
      const pp = part.pixels
      if (pp.length < all.length * .13) return
      const total = pp.reduce((s, v) => s + v[2], 0)
      // Histograms make every angle O(pixels + bins), rather than one scan per candidate line.
      for (let angle = 0; angle < Math.PI; angle += Math.PI / 60) {
        const nx = Math.cos(angle), ny = Math.sin(angle), projections = part.poly.map(v => v[0] * nx + v[1] * ny)
        const low = Math.min(...projections), high = Math.max(...projections), bins = 40
        const sums = new Float64Array(bins), counts = new Int32Array(bins)
        for (const [x, y, L] of pp) { const b = clamp(Math.floor((x * nx + y * ny - low) / (high - low) * bins), 0, bins - 1); sums[b] += L; counts[b]++ }
        let n = 0, sum = 0
        for (let b = 0; b < bins - 1; b++) {
          n += counts[b]; sum += sums[b]
          if (n < Math.max(all.length * .055, pp.length * .12) || pp.length - n < Math.max(all.length * .055, pp.length * .12)) continue
          const gain = (sum * sum / n + (total - sum) ** 2 / (pp.length - n) - total * total / pp.length) / all.length
          if (gain > (best?.gain ?? 1.4)) best = { i: index, nx, ny, d: low + (b + 1) / bins * (high - low), gain }
        }
      }
    })
    if (!best) break
    const { i, nx, ny, d } = best
    const part = parts[i], halves = splitLine(part.poly, nx, ny, d)
    if (halves.some(p => p.length < 3 || polyArea(p) < size * size * .04)) break
    parts.splice(i, 1, ...halves.map((poly, side) => ({ poly, pixels: part.pixels.filter(([x, y]) => (x * nx + y * ny >= d ? 0 : 1) === side) })))
  }
  return parts.map(v => v.poly)
}

/** One measured tone per plane; robust means reject holes, chalk and screw-on holds. */
function tones(c: Crop, faces: Pt[][], count: ToneCount = 4): Tone[] {
  const vals = faces.map(p => {
    const v = pixels(c, p).map(v => v[2]).sort((a, b) => a - b)
    const middle = v.slice(Math.floor(v.length * .15), Math.max(1, Math.ceil(v.length * .85)))
    return middle.reduce((a, b) => a + b, 0) / Math.max(1, middle.length)
  })
  const lo = Math.min(...vals), hi = Math.max(...vals), range = hi - lo
  if (range < 3) return faces.map(() => 1)
  if (count === 3) return vals.map(v => (v-lo)/range > .7 ? 0 : (v-lo)/range > .30 ? 1 : 3)
  if (count === 5) return vals.map(v => (v-lo)/range > .8 ? 0 : (v-lo)/range > .6 ? 4 : (v-lo)/range > .4 ? 1 : (v-lo)/range > .2 ? 2 : 3)
  return vals.map(v => { const t = (v - lo) / range; return t > .76 ? 0 : t > .48 ? 1 : t > .22 ? 2 : 3 })
}

/** Gradient-directed circular voting, followed by angular coverage and material checks.
 * Seams can vote for centres but cannot support a circular edge in most directions. */
function knobs(c: Crop, o: Pt[]): Pt[][] {
  const size = Math.sqrt(polyArea(o)), mid = centre(o)
  const interior = o.map(v => mix(mid, v, .91))
  const chromaAt = (px: number, py: number) => {
    const i = (clamp(Math.round(py), 0, c.h - 1) * c.w + clamp(Math.round(px), 0, c.w - 1)) * 3
    const sum = Math.max(1, c.rgb[i] + c.rgb[i + 1] + c.rgb[i + 2])
    return [c.rgb[i] / sum, c.rgb[i + 1] / sum, c.rgb[i + 2] / sum]
  }
  const body: number[][] = []
  for (let y = 0; y < c.h; y += 4) for (let x = 0; x < c.w; x += 4)
    if (c.mask[y * c.w + x] && inside(o, x, y)) body.push(chromaAt(x, y))
  const medianColor = (samples: number[][]) => [0, 1, 2].map(k => samples.map(v => v[k]).sort((a, b) => a - b)[samples.length >> 1])
  const bodyColor = medianColor(body)
  // A bolt, logo fleck or bevel junction is much smaller than a screw-on hold.
  // Ceil enforces this area floor even in small raster crops.
  const r0 = Math.max(4, Math.ceil(size * .05)), r1 = Math.max(r0 + 2, Math.ceil(size * .095))
  const voteRadius = Math.max(3, Math.floor(size * .035))
  const gx = new Float32Array(c.w * c.h), gy = new Float32Array(gx.length), votes = new Float32Array(gx.length)
  for (let y = 2; y < c.h - 2; y++) for (let x = 2; x < c.w - 2; x++) {
    const i = y * c.w + x
    if (!inside(interior, x, y)) continue
    gx[i] = (c.L[i + 1] - c.L[i - 1]) / 2; gy[i] = (c.L[i + c.w] - c.L[i - c.w]) / 2
    const magnitude = Math.hypot(gx[i], gy[i])
    if (magnitude < 1.1) continue
    const nx = gx[i] / magnitude, ny = gy[i] / magnitude
    for (let r = voteRadius; r <= r1; r++) for (const sign of [-1, 1]) {
      const xx = Math.round(x + nx * r * sign), yy = Math.round(y + ny * r * sign)
      if (xx >= 0 && xx < c.w && yy >= 0 && yy < c.h) votes[yy * c.w + xx] += Math.min(3, magnitude)
    }
  }
  const peaks: { x: number; y: number; v: number }[] = []
  for (let y = r0; y < c.h - r0; y++) for (let x = r0; x < c.w - r0; x++) {
    const i = y * c.w + x, v = votes[i]
    if (v < 12 || !inside(interior, x, y)) continue
    if (v >= votes[i - 1] && v >= votes[i + 1] && v >= votes[i - c.w] && v >= votes[i + c.w]) peaks.push({ x, y, v })
  }
  peaks.sort((a, b) => b.v - a.v)
  const circles: { x: number; y: number; r: number; score: number }[] = []
  for (const peak of peaks.slice(0, 100)) {
    const { x, y } = peak
    let best = { x, y, r: 0, score: 0 }
    for (let r = r0; r <= r1; r++) {
      let hits = 0, strength = 0
      const sectors = new Uint8Array(8)
      for (let a = 0; a < 32; a++) {
        const nx = Math.cos(a * Math.PI / 16), ny = Math.sin(a * Math.PI / 16)
        let response = 0
        for (const dr of [-1, 0, 1]) {
          const xx = Math.round(x + nx * (r + dr)), yy = Math.round(y + ny * (r + dr))
          if (xx < 1 || yy < 1 || xx >= c.w - 1 || yy >= c.h - 1) continue
          const i = yy * c.w + xx, magnitude = Math.hypot(gx[i], gy[i]), radial = Math.abs(gx[i] * nx + gy[i] * ny)
          if (radial > magnitude * .80) response = Math.max(response, radial)
        }
        if (response > 1.2) { hits++; sectors[a >> 2]++; strength += Math.min(4, response) }
      }
      const covered = [...sectors].filter(v => v >= 2).length
      const score = hits / 32 + strength / 128
      // Do not suppress nearby proposals before scoring their full circumference:
      // an off-centre bolt/partial arc otherwise hides the actual hold silhouette.
      if (hits >= 22 && covered >= 6 && score >= 1.42 && score > best.score) best = { x, y, r, score }
    }
    if (best.r) circles.push(best)
  }
  circles.sort((a, b) => b.score - a.score)
  const accepted: typeof circles = []
  for (const circle of circles) {
    const { x, y, r } = circle
    if (accepted.some(p => Math.hypot(p.x - x, p.y - y) < (p.r + r) * 1.2)) continue
    const coreColor = medianColor([chromaAt(x, y), ...Array.from({ length: 8 }, (_, a) =>
      chromaAt(x + Math.cos(a * Math.PI / 4) * r * .5, y + Math.sin(a * Math.PI / 4) * r * .5))])
    if (Math.hypot(...bodyColor.map((v, i) => v - coreColor[i])) > .1) continue
    const chroma = (px: number, py: number) => {
      const i = (clamp(Math.round(py), 0, c.h - 1) * c.w + clamp(Math.round(px), 0, c.w - 1)) * 3
      const sum = Math.max(1, c.rgb[i] + c.rgb[i + 1] + c.rgb[i + 2])
      return [c.rgb[i] / sum, c.rgb[i + 1] / sum, c.rgb[i + 2] / sum]
    }
    const material = chroma(x, y + r * 1.5), color = chroma(x, y)
    if (Math.hypot(...material.map((v, i) => v - color[i])) > .09) continue
    for (let yy = Math.max(0, Math.floor(y - r * 1.5)); yy < Math.min(c.h, y + r * 1.5); yy++)
      for (let xx = Math.max(0, Math.floor(x - r * 1.5)); xx < Math.min(c.w, x + r * 1.5); xx++)
        if (Math.hypot(xx - x, yy - y) < r * 1.5) c.ignore[yy * c.w + xx] = 1
    accepted.push(circle)
    if (accepted.length >= 12) break
  }
  return accepted.map(({ x, y, r }) => Array.from({ length: 28 }, (_, i): Pt => [x + Math.cos(i * Math.PI / 14) * r, y + Math.sin(i * Math.PI / 14) * r]))
}

/** Remove neutral cast shadows/tape from a colourful selected hold, preserving
 * low-chroma selections and falling back when too little material is supported. */
export function holdMaterialPolygons(img: Image, pts: Pt[], preserveHighlights = false) {
  // Warm wall shadows can dominate a SAM mask's median. The upper chroma
  // quantile describes the hold material without assuming a particular hue.
  const c = crop(img, pts), mask = cleanMask(c, true, .55, .7)
  if (preserveHighlights) {
    // On the wall, neutral pixels can be chalk or a specular edge of the hold.
    // Preserve bright pixels already selected by SAM; only the dark neutral
    // cast shadow should be trimmed. Mounted selections use the stricter mask
    // because bright tape between their lobes must remain outside the material.
    const light: number[] = []
    for (let i = 0; i < mask.length; i++) if (mask[i] && c.mask[i]) light.push(c.L[i])
    light.sort((a, b) => a - b)
    const threshold = (light[light.length >> 1] ?? 100) - 4
    for (let i = 0; i < mask.length; i++) if (c.mask[i] && c.L[i] >= threshold) mask[i] = 1
    // Leave small worn/dark patches on the selected silhouette intact. A cast
    // shadow is a substantial neutral lobe, not a tiny notch in its edge.
    const removed = new Uint8Array(mask.length)
    let selectedArea = 0
    for (let i = 0; i < mask.length; i++) { selectedArea += c.mask[i]; removed[i] = c.mask[i] && !mask[i] ? 1 : 0 }
    const gaps = components(removed, c.w, c.h)
    const material = components(mask, c.w, c.h)
    let largest = 1
    for (let i = 2; i <= material.n; i++) if (material.areas[i] > material.areas[largest]) largest = i
    const envelope = hull(traceComp(material.lab, largest, c.w, c.h).map(([x, y]): Pt => [x + .5, y + .5]))
    for (let i = 0; i < mask.length; i++)
      if (gaps.lab[i] && gaps.areas[gaps.lab[i]] < selectedArea * .08 && inside(envelope, i % c.w + .5, Math.floor(i / c.w) + .5)) mask[i] = 1
  }
  const cc = components(mask, c.w, c.h)
  const largest = Math.max(...cc.areas), out: Pt[][] = []
  for (let i = 1; i <= cc.n; i++) if (cc.areas[i] > Math.max(10, largest * .07)) {
    const raw = traceComp(cc.lab, i, c.w, c.h).map(([x, y]): Pt => [x + .5, y + .5])
    for (const p of splitNecks(raw)) out.push(p.map(c.toImage))
  }
  // A merged selection can include considerable tape/wall between its lobes.
  const retained = out.reduce((sum, p) => sum + polyArea(p), 0) / polyArea(pts)
  return retained >= (out.length > 1 ? .2 : .3) ? out : [pts]
}

/** Curves cannot be explained by a few long straight boundary runs. Measured on
 * the original contour, before the convex outline fitter can turn a circle into
 * a hexagon. A half sphere has one straight edge and a continuously curved rim.
 */
export function curvedOutline(contour: Pt[]) {
  // Neck splitting returns an already piecewise-linear contour. Do not interpret
  // its sparse vertices as lack of support for the intervening straight edges.
  if (contour.length <= 24) return false
  const size = Math.sqrt(polyArea(contour))
  const convex = hull(contour), q = rdpClosed(convex, Math.max(1.5, size * .018))
  const fitted = outline(contour)
  // Planarity needs boundary agreement, not just matching areas: an inscribed
  // and an inflated fit can have similar areas on a round shell. Use robust
  // residuals so perspective and softened segmentation corners remain planar.
  if (fitted.length <= 8 && Math.abs(polyArea(fitted) / polyArea(convex) - 1) < .08) {
    const errors = contour.map(p => Math.min(...fitted.map((a, i) => {
      const b = fitted[(i + 1) % fitted.length], dx = b[0] - a[0], dy = b[1] - a[1]
      const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) / size
    }))).sort((a, b) => a - b)
    const median = errors[Math.floor(errors.length * .5)]
    // A few protruding screw-on holds or rounded corners can occupy the tail.
    // A very small median still means most of the rim follows straight planes.
    if (median < .006 || median < .008 && errors[Math.floor(errors.length * .85)] < .018) return false
  }
  let perimeter = 0, straight = 0
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], len = distance(a, b)
    perimeter += len
    if (len < size * .45) continue
    straight += len
  }
  // Concavity alone is not curvature: occlusion, lettering and touching wedges
  // can make a planar mask ragged. Require a rim dominated by short changing
  // directions, rather than several long straight edges.
  return q.length >= 10 && straight / perimeter < .45
}

function curvedShape(c: Crop, contour: Pt[], id: string, kind: 'vol' | 'support', routeColor: boolean): GeoShape {
  const size = Math.sqrt(polyArea(contour)), convex = hull(contour)
  // Small segmentation notches are not dents in a shell. Keep deep concavities,
  // but fit a clean convex rim when the mask already nearly fills its envelope.
  const rim = polyArea(contour) / polyArea(convex) > .85 ? convex : contour
  const outline = smoothClosed(smoothClosed(rim, 0, 1), Math.max(1, size * .018), Math.max(2, size * .025))
  const mask = rasterPoly(contour, c.w, c.h)
  const lum = blurMasked(c.L, Float32Array.from(mask), c.w, c.h, Math.max(2, size * .07))
  const values: number[] = []
  for (let i = 0; i < mask.length; i++) if (mask[i]) values.push(lum[i])
  values.sort((a, b) => a - b)
  const regions: GeoShape['regions'] = []
  for (const [quantile, tone, high] of [[.42, 2, false], [.16, 3, false], [.84, 0, true]] as const) {
    const threshold = values[Math.floor(values.length * quantile)]
    const band = Uint8Array.from(mask, (m, i) => m && (high ? lum[i] > threshold : lum[i] < threshold) ? 1 : 0)
    const cc = components(smoothBin(band, c.w, c.h, Math.max(1.5, size * .035)), c.w, c.h)
    for (let k = 1; k <= cc.n; k++) if (cc.areas[k] > values.length * .06) {
      const raw = traceComp(cc.lab, k, c.w, c.h)
      const sm = smoothClosed(raw, Math.max(1.5, size * .03), Math.max(2, size * .04))
      regions.push({ t: tone, d: catmullD(sm.map(c.toImage)) })
    }
  }
  const outer = outline.map(c.toImage)
  return { kind, id, routeColor, d: catmullD(outer), regions, bolts: [],
    bb: [Math.min(...outer.map(v => v[0])), Math.min(...outer.map(v => v[1])), Math.max(...outer.map(v => v[0])), Math.max(...outer.map(v => v[1]))],
    structure: { method: 'curved', outline: outer, confidence: .8 } }
}

export function volumeGeometry(img: Image, pts: Pt[], id: string, kind: 'vol' | 'support', routeColor = false, occluders: Pt[][] = [], contextOnly = false, captureContour = false, redraw = false, acceptPocket?: (outer: Pt[], inner: Pt[]) => boolean, toneCount: ToneCount = 4) {
  if (pts.length < 3 || pts.some(p => !p.every(Number.isFinite)) || polyArea(pts) < 16) return { shapes: [], details: [] }
  const c = crop(img, pts), cc = components(redraw ? c.mask : cleanMask(c, kind === 'vol' || routeColor, .38, .5, .25), c.w, c.h)
  let coloredPixels = 0, materialPixels = 0
  for (let i = 0; i < c.mask.length; i++) if (c.mask[i]) {
    materialPixels++
    const rgb = c.rgb.subarray(i * 3, i * 3 + 3), delta = Math.max(...rgb) - Math.min(...rgb)
    if (delta > 28 && delta / Math.max(30, ...rgb) > .25) coloredPixels++
  }
  const origin = c.toImage([0, 0])
  for (const p of occluders)
    rasterPoly(p.map(([x, y]): Pt => [(x - origin[0]) / c.scale, (y - origin[1]) / c.scale]), c.w, c.h, c.ignore)
  const largest = Math.max(...cc.areas), contours: Pt[][] = []
  for (let i = 1; i <= cc.n; i++) if (cc.areas[i] >= Math.max(60, largest * .12)) {
    const raw = traceComp(cc.lab, i, c.w, c.h).map(([x, y]): Pt => [x + .5, y + .5])
    contours.push(...(redraw ? [raw] : splitNecks(raw)))
  }
  // Failed colour cleanup must not silently remove a selected volume.
  if (!contours.length) {
    contours.push(pts.map(([x, y]): Pt => [(x - origin[0]) / c.scale, (y - origin[1]) / c.scale]))
  }
  const shapes: GeoShape[] = [], details: { id: string; pts: Pt[] }[] = []
  for (const contour of contours) {
    const shapeId = shapes.length ? `${id}:${shapes.length}` : id
    if (curvedOutline(contour)) {
      shapes.push({ ...curvedShape(c, contour, shapeId, kind, routeColor), ...(captureContour ? { contour: contour.map(c.toImage) } : {}) })
      continue
    }
    const o = outline(contour)
    if (o.length < 3 || polyArea(o) < 40) continue
    const mounted = !contextOnly && coloredPixels > materialPixels * .35 && (kind === 'vol' || routeColor) ? knobs(c, o) : []
    const proposal = contextOnly ? null : pocket(c, o)
    const fitted = proposal && (!acceptPocket || acceptPocket(o.map(c.toImage), proposal.inner.map(c.toImage))) ? proposal : null
    const pyramid = fitted ? null : apexFacets(c, o)
    const floor = fitted ? insetFloor(c, fitted.inner, Math.sqrt(polyArea(o))) : null
    let faces = fitted
      ? floor ? [...fitted.faces.slice(0, -1), ...ringFaces(fitted.inner, floor)] : fitted.faces
      : pyramid?.faces ?? (redraw ? [o] : planes(c, o))
    const fallback = !fitted && faces.length === 1
    if (fallback && !redraw) { const mid = centre(o); faces = splitLine(o, Math.SQRT1_2, Math.SQRT1_2, (mid[0] + mid[1]) * Math.SQRT1_2) }
    const t = tones(c, faces, toneCount)
    if (fallback && !redraw) { t[0] = 2; t[1] = 1 }
    // Reserve the highlight for the lit sides/lip, preserving depth when the floor
    // has similar measured luminance (chalk or direct sun).
    if (fitted && t[t.length - 1] === 0) t[t.length - 1] = 1
    const outer = o.map(c.toImage)
    shapes.push({
      kind, id: shapeId, d: polyD(outer), routeColor, bolts: [],
      ...(captureContour ? { contour: contour.map(c.toImage) } : {}),
      regions: faces.map((p, i) => ({ d: polyD(p.map(c.toImage)), t: t[i] })),
      bb: [Math.min(...outer.map(v => v[0])), Math.min(...outer.map(v => v[1])), Math.max(...outer.map(v => v[0])), Math.max(...outer.map(v => v[1]))],
      structure: { method: fitted ? 'pocket' : pyramid ? 'apex' : fallback ? 'fallback' : 'planes', outline: outer, inner: fitted?.inner.map(c.toImage), floor: floor?.map(c.toImage), apex: pyramid ? c.toImage(pyramid.apex) : undefined, confidence: fitted?.score ?? pyramid?.score ?? 0 },
    })
    if (kind === 'vol' || routeColor) mounted.forEach((p, i) => details.push({ id: `${shapeId}:knob${i}`, pts: p.map(c.toImage) }))
  }
  return { shapes, details }
}

/** Circle voting supplies prompts only. Redraw requires a real local SAM mask. */
export function mountedHoldSeeds(img: Image, pts: Pt[]): Pt[][] {
  if (pts.length < 3 || polyArea(pts) < 400) return []
  const c = crop(img, pts), origin = c.toImage([0,0])
  return knobs(c, outline(pts.map(([x,y]):Pt => [(x-origin[0])/c.scale,(y-origin[1])/c.scale]))).map(p=>p.map(c.toImage))
}
