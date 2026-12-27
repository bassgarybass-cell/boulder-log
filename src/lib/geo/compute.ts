/**
 * Geometric route rendering: keep organic holds as smooth tone bands, reconstruct volumes
 * as separate straight-sided instances and planar facets, and recover the wall's t-nut grid.
 * Pure functions: runs in a Web Worker (or on the main thread for benchmarks).
 */
import type { Pt } from '../types'
import { GEO_V, type GeoInput, type GeoRoute, type GeoShape, type Tone } from './types'
import { holdMaterialPolygons, volumeGeometry } from './volumes'
import { wallLines } from './structure'
import { applyColorFirst, freshAudit, prepareColorFirst } from '../colorfirst/geometry'

import { blur, lstar, rasterPoly, smoothBin, components, traceComp, smoothClosed, rdpClosed, polyD, catmullD, blurMasked, kmeans1d, polyArea } from './raster'
export { blur, rasterPoly, polyD, catmullD } from './raster'

// ---------------------------------------------------------------- one shape
interface ShapeOpts {
  kind: GeoShape['kind']
  id: string
  pts: Pt[]
  allow2Bolts: boolean
  captureContour?: boolean
  toneCount?: import('./types').ToneCount
}

export function shapeGeo(img: { rgba: Uint8ClampedArray; w: number; h: number }, o: ShapeOpts): GeoShape | null {
  const isHold = o.kind === 'hold'
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of o.pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y }
  const pad = 4
  x0 = Math.max(0, Math.floor(x0) - pad); y0 = Math.max(0, Math.floor(y0) - pad)
  x1 = Math.min(img.w, Math.ceil(x1) + pad); y1 = Math.min(img.h, Math.ceil(y1) + pad)
  const bw = x1 - x0, bh = y1 - y0
  if (bw < 4 || bh < 4) return null
  const ds = Math.max(1, Math.ceil(Math.max(bw, bh) / (isHold ? 160 : 300)))
  const w = Math.max(2, Math.floor(bw / ds)), h = Math.max(2, Math.floor(bh / ds))
  const toImg = (p: Pt): Pt => [x0 + p[0] * ds, y0 + p[1] * ds]
  // crop: L* (box-averaged when downsampling)
  const L = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let a = 0, n = 0
      for (let dy = 0; dy < ds; dy++) {
        const yy = y0 + y * ds + dy
        if (yy >= img.h) break
        for (let dx = 0; dx < ds; dx++) {
          const xx = x0 + x * ds + dx
          if (xx >= img.w) break
          const i = (yy * img.w + xx) * 4
          a += lstar(img.rgba[i], img.rgba[i + 1], img.rgba[i + 2]); n++
        }
      }
      L[y * w + x] = n ? a / n : 50
    }
  // mask from the (SAM-refined) polygon
  const local = o.pts.map(([x, y]) => [(x - x0) / ds, (y - y0) / ds] as Pt)
  let m = rasterPoly(local, w, h)
  m = smoothBin(m, w, h, isHold ? 1.1 : 1.6)
  const cc = components(m, w, h)
  if (!cc.n) return null
  let big = 1
  for (let i = 2; i <= cc.n; i++) if (cc.areas[i] > cc.areas[big]) big = i
  for (let i = 0; i < m.length; i++) m[i] = cc.lab[i] === big ? 1 : 0
  const area = cc.areas[big]
  if (area < 12) return null
  const size = Math.sqrt(area) // crop px

  // outline
  const raw = traceComp(cc.lab, big, w, h).map(([x, y]) => [x + 0.5, y + 0.5] as Pt)
  let outlinePts: Pt[]
  let d: string
  if (isHold) {
    outlinePts = smoothClosed(raw, Math.max(1.2, size * 0.035), Math.max(2.2, size * 0.06))
    d = catmullD(outlinePts.map(toImg))
  } else {
    const sm = smoothClosed(raw, 1.5, 2)
    outlinePts = rdpClosed(sm, Math.max(2, size * 0.035))
    d = polyD(outlinePts.map(toImg))
  }

  // ---- tone bands
  const mf = new Float32Array(w * h)
  for (let i = 0; i < m.length; i++) mf[i] = m[i]
  const sig = isHold ? Math.min(4, Math.max(1.1, size * 0.045)) : Math.min(6, Math.max(1.6, size * 0.03))
  const Ls = blurMasked(L, mf, w, h, sig)
  // per-shape brightness normalisation (sun vs shade): robust percentiles inside the mask
  const core: number[] = []
  for (let i = 0; i < m.length; i++) if (m[i]) core.push(i)
  const vals = new Float32Array(core.length)
  core.forEach((j, k) => (vals[k] = Ls[j]))
  const srt = Float32Array.from(vals).sort()
  const P = (t: number) => srt[Math.round(t * (srt.length - 1))]
  const lo = P(0.03), hi = P(0.97), rng = Math.max(hi - lo, 4)
  // consistent light from the top-left: small bias across the shape
  let cx = 0, cy = 0
  for (const j of core) { cx += j % w; cy += (j / w) | 0 }
  cx /= core.length; cy /= core.length
  const rx = Math.max(2, w / 2), ry = Math.max(2, h / 2)
  const bias = isHold ? 0.22 : 0.06
  const Ln = new Float32Array(w * h)
  for (const j of core) {
    const g = -(((j % w) - cx) / rx + (((j / w) | 0) - cy) / ry) * 0.5
    Ln[j] = (Ls[j] - lo) / rng + bias * g
  }
  const nv = new Float32Array(core.length)
  core.forEach((j, k) => (nv[k] = Ln[j]))
  const { c, q } = kmeans1d(nv, 4, [0.1, 0.38, 0.66, 0.9])
  const clampQ = (v: number, a: number, b: number) => Math.min(q(b), Math.max(q(a), v))
  const t0 = clampQ((c[0] + c[1]) / 2, 0.08, 0.24)
  const t1 = clampQ((c[1] + c[2]) / 2, 0.3, 0.5)
  const t2 = clampQ((c[2] + c[3]) / 2, isHold ? 0.8 : 0.76, isHold ? 0.92 : 0.9)
  const regions: GeoShape['regions'] = []
  const s2 = isHold ? Math.max(1.0, size * 0.05) : Math.max(1.4, size * 0.025)
  const minA = isHold ? Math.max(10, area * 0.045) : Math.max(30, area * 0.03)
  const bands: [Tone, (v: number) => boolean][] = o.toneCount === 3 ? [[3, v => v < t1], [0, v => v > t2]] :
    [[2, v => v < t1], [3, v => v < t0], ...(o.toneCount === 5 ? [[4, (v: number) => v > q(.64)] as [Tone, (v: number) => boolean]] : []), [0, v => v > t2]]
  for (const [t, test] of bands) {
    const b = new Uint8Array(w * h)
    for (const j of core) if (test(Ln[j])) b[j] = 1
    const sb = smoothBin(b, w, h, s2)
    for (let i = 0; i < sb.length; i++) sb[i] &= m[i]
    const rc = components(sb, w, h)
    for (let id = 1; id <= rc.n; id++) {
      if (rc.areas[id] < minA) continue
      const tr = traceComp(rc.lab, id, w, h).map(([x, y]) => [x + 0.5, y + 0.5] as Pt)
      if (tr.length < 6) continue
      if (isHold) {
        const sm = smoothClosed(tr, Math.max(1, size * 0.04), Math.max(2, size * 0.055))
        regions.push({ t, d: catmullD(sm.map(toImg)) })
      } else {
        const sm = smoothClosed(tr, 1.4, 2)
        const pg = rdpClosed(sm, Math.max(1.6, Math.sqrt(rc.areas[id]) * 0.06))
        if (pg.length >= 3 && polyArea(pg) > minA * 0.6) regions.push({ t, d: polyD(pg.map(toImg)) })
      }
    }
  }

  // ---- bolt hole: darkest compact blob well inside the hold
  const bolts: [number, number, number][] = []
  if (isHold && area * ds * ds > 120) {
    const fine = blurMasked(L, mf, w, h, Math.max(0.7, size * 0.02))
    const bg = blurMasked(L, mf, w, h, Math.max(2.5, size * 0.12))
    const inner = smoothBin(m, w, h, Math.max(1.5, size * 0.09), 0.97)
    const dark = new Float32Array(w * h).fill(0)
    for (let i = 0; i < m.length; i++) if (inner[i]) dark[i] = fine[i] - bg[i]
    const rImg = Math.min(7, Math.max(1.6, Math.sqrt(area) * ds * 0.055))
    const thr = -Math.max(5, rng * 0.16)
    for (let k = 0; k < (o.allow2Bolts ? 2 : 1); k++) {
      let bi = -1, bv = thr
      for (let i = 0; i < dark.length; i++) if (dark[i] < bv) { bv = dark[i]; bi = i }
      if (bi < 0) break
      const bx = bi % w, by = (bi / w) | 0
      const [ix, iy] = toImg([bx + 0.5, by + 0.5])
      bolts.push([Math.round(ix * 10) / 10, Math.round(iy * 10) / 10, Math.round(rImg * 10) / 10])
      // suppress around it for a possible second bolt (merged holds)
      const rr = size * 0.42
      for (let y = Math.max(0, by - rr | 0); y < Math.min(h, by + rr + 1); y++)
        for (let x = Math.max(0, bx - rr | 0); x < Math.min(w, bx + rr + 1); x++)
          if (Math.hypot(x - bx, y - by) < rr) dark[y * w + x] = 0
    }
  }
  const ob = outlinePts.map(toImg)
  const bb: [number, number, number, number] = [
    Math.min(...ob.map((p) => p[0])), Math.min(...ob.map((p) => p[1])),
    Math.max(...ob.map((p) => p[0])), Math.max(...ob.map((p) => p[1])),
  ]
  return { kind: o.kind, id: o.id, d, regions, bolts, bb, ...(o.captureContour ? { contour: raw.map(toImg) } : {}) }
}

// ---------------------------------------------------------------- t-nut dot grid
interface Dots { dots: number[]; lattice: boolean; r: number }

/** 1-D running max/min (window 2r+1) along rows of a Uint8 image, van Herk / Gil-Werman */
function rowFilter(src: Uint8Array, w: number, h: number, r: number, isMax: boolean) {
  const k = 2 * r + 1, n = w + 2 * r
  const out = new Uint8Array(w * h)
  const v = new Uint8Array(n), g = new Uint8Array(n), hh = new Uint8Array(n)
  const pad = isMax ? 0 : 255
  for (let i = 0; i < r; i++) { v[i] = pad; v[n - 1 - i] = pad }
  for (let y = 0; y < h; y++) {
    const o = y * w
    v.set(src.subarray(o, o + w), r)
    for (let b0 = 0; b0 < n; b0 += k) {
      const b1 = Math.min(n, b0 + k)
      g[b0] = v[b0]
      hh[b1 - 1] = v[b1 - 1]
      if (isMax) {
        for (let i = b0 + 1; i < b1; i++) { const a = g[i - 1], c = v[i]; g[i] = a > c ? a : c }
        for (let i = b1 - 2; i >= b0; i--) { const a = hh[i + 1], c = v[i]; hh[i] = a > c ? a : c }
      } else {
        for (let i = b0 + 1; i < b1; i++) { const a = g[i - 1], c = v[i]; g[i] = a < c ? a : c }
        for (let i = b1 - 2; i >= b0; i--) { const a = hh[i + 1], c = v[i]; hh[i] = a < c ? a : c }
      }
    }
    const r2 = 2 * r
    if (isMax) for (let i = 0; i < w; i++) { const a = hh[i], b = g[i + r2]; out[o + i] = a > b ? a : b }
    else for (let i = 0; i < w; i++) { const a = hh[i], b = g[i + r2]; out[o + i] = a < b ? a : b }
  }
  return out
}
/** same along columns, processed row-wise (cache friendly) */
function colFilter(src: Uint8Array, w: number, h: number, r: number, isMax: boolean) {
  const k = 2 * r + 1, n = h + 2 * r
  const pad = isMax ? 0 : 255
  // padded copy
  const v = new Uint8Array(n * w).fill(pad)
  v.set(src, r * w)
  const g = new Uint8Array(n * w), hh = new Uint8Array(n * w)
  for (let i = 0; i < n; i++) {
    const o = i * w
    if (i % k === 0) { g.set(v.subarray(o, o + w), o); continue }
    if (isMax) for (let x = o; x < o + w; x++) { const a = g[x - w], b = v[x]; g[x] = a > b ? a : b }
    else for (let x = o; x < o + w; x++) { const a = g[x - w], b = v[x]; g[x] = a < b ? a : b }
  }
  for (let i = n - 1; i >= 0; i--) {
    const o = i * w
    if (i === n - 1 || (i + 1) % k === 0) { hh.set(v.subarray(o, o + w), o); continue }
    if (isMax) for (let x = o; x < o + w; x++) { const a = hh[x + w], b = v[x]; hh[x] = a > b ? a : b }
    else for (let x = o; x < o + w; x++) { const a = hh[x + w], b = v[x]; hh[x] = a < b ? a : b }
  }
  const out = new Uint8Array(w * h)
  const off = 2 * r * w
  if (isMax) for (let i = 0; i < w * h; i++) { const a = hh[i], b = g[i + off]; out[i] = a > b ? a : b }
  else for (let i = 0; i < w * h; i++) { const a = hh[i], b = g[i + off]; out[i] = a < b ? a : b }
  return out
}

function inPoly(p: Pt[], x: number, y: number) {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
function convexHull(pts: Pt[]): Pt[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: Pt[] = [], up: Pt[] = []
  for (const q of s) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (let i = s.length - 1; i >= 0; i--) { const q = s[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  return [...lo.slice(0, -1), ...up.slice(0, -1)]
}

export function findDots(img: { rgba: Uint8ClampedArray; w: number; h: number }, polys: Pt[][]): Dots {
  const f = Math.max(1, Math.round(Math.max(img.w, img.h) / 1300))
  const W = Math.floor(img.w / f), H = Math.floor(img.h / f)
  const Y = new Uint8Array(W * H)
  const d = img.rgba
  if (f === 1) {
    for (let i = 0, j = 0; i < W * H; i++, j += 4) Y[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8
  } else {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let a = 0
        for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) {
          const i = ((y * f + dy) * img.w + x * f + dx) * 4
          a += d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29
        }
        Y[y * W + x] = (a / (f * f)) >> 8
      }
  }
  // exclusion: route shapes grown by ~7 px (polygon scaled about its centroid)
  const exB = new Uint8Array(W * H)
  for (const p of polys) {
    const q = p.map(([x, y]) => [x / f, y / f] as Pt)
    const cx = q.reduce((a, v) => a + v[0], 0) / q.length, cy = q.reduce((a, v) => a + v[1], 0) / q.length
    const R = Math.sqrt(Math.max(1, polyArea(q)) / Math.PI)
    const s = 1 + 7 / R
    rasterPoly(q.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s] as Pt), W, H, exB)
  }
  // black-hat (closing - image) picks small dark pits = t-nut holes
  const close = colFilter(rowFilter(colFilter(rowFilter(Y, W, H, 5, true), W, H, 5, true), W, H, 5, false), W, H, 5, false)
  const bin = new Uint8Array(W * H)
  for (let i = 0; i < bin.length; i++) if (close[i] - Y[i] > 26 && !exB[i]) bin[i] = 1
  // sparse labelling with on-the-fly stats (no full label image)
  const P: Pt[] = []
  let ra = 0
  const st: number[] = []
  for (let i0 = 0; i0 < bin.length; i0++) {
    if (!bin[i0]) continue
    bin[i0] = 0
    st.push(i0)
    let a = 0, sx = 0, sy = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
    while (st.length) {
      const j = st.pop()!
      const x = j % W, y = (j / W) | 0
      a++; sx += x; sy += y
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (x > 0 && bin[j - 1]) { bin[j - 1] = 0; st.push(j - 1) }
      if (x < W - 1 && bin[j + 1]) { bin[j + 1] = 0; st.push(j + 1) }
      if (j >= W && bin[j - W]) { bin[j - W] = 0; st.push(j - W) }
      if (j < W * (H - 1) && bin[j + W]) { bin[j + W] = 0; st.push(j + W) }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    if (a < 3 || a > 45 || bw > 9 || bh > 9 || Math.max(bw, bh) > 2.2 * Math.min(bw, bh)) continue
    if (x0 < 3 || y0 < 3 || x1 > W - 4 || y1 > H - 4) continue
    P.push([sx / a, sy / a])
    ra += a
  }
  const rDet = Math.sqrt(ra / Math.max(1, P.length) / Math.PI) * f
  if (P.length < 20) return { dots: [], lattice: false, r: rDet }

  // ---- lattice vectors from the neighbour-displacement histogram
  const Rm = Math.round(Math.max(W, H) * 0.07)
  const hw = Rm * 2 + 1
  const hist = new Float32Array(hw * (Rm + 1))
  const hc = Rm + 4
  const hgw = Math.ceil(W / hc)
  const grid = new Map<number, number[]>()
  P.forEach(([x, y], i) => { const k = ((y / hc) | 0) * hgw + ((x / hc) | 0); grid.set(k, [...(grid.get(k) ?? []), i]) })
  const near = (x: number, y: number, R: number, fn: (j: number) => void) => {
    const gx = (x / hc) | 0, gy = (y / hc) | 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const j of grid.get((gy + dy) * hgw + gx + dx) ?? []) {
      if (Math.abs(P[j][0] - x) <= R && Math.abs(P[j][1] - y) <= R) fn(j)
    }
  }
  for (let i = 0; i < P.length; i++) {
    const [x, y] = P[i]
    near(x, y, Rm, (j) => {
      if (j === i) return
      let dx = P[j][0] - x, dy = P[j][1] - y
      if (dy < 0 || (dy === 0 && dx < 0)) { dx = -dx; dy = -dy }
      if (Math.hypot(dx, dy) < 5) return
      hist[Math.round(dy) * hw + Math.round(dx) + Rm] += 1
    })
  }
  const hs = blur(hist, hw, Rm + 1, 0.8)
  const peaks: { v: Pt; n: number }[] = []
  for (let y = 0; y <= Rm; y++)
    for (let x = 1; x < hw - 1; x++) {
      const v = hs[y * hw + x]
      if (v < 2) continue
      let mx = true
      for (let dy = -1; dy <= 1 && mx; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const yy = y + dy, xx = x + dx
        if (yy < 0 || yy > Rm || xx < 0 || xx >= hw) continue
        if (hs[yy * hw + xx] > v) { mx = false; break }
      }
      if (mx && Math.hypot(x - Rm, y) >= 5) peaks.push({ v: [x - Rm, y], n: v })
    }
  peaks.sort((a, b) => b.n - a.n)
  const strong = peaks.filter((p) => p.n >= peaks[0]?.n * 0.35)
  const len = (v: Pt) => Math.hypot(v[0], v[1])
  let lattice = false
  let v1: Pt | null = null, v2: Pt | null = null
  if (strong.length >= 2) {
    // shortest strong vectors that are not collinear = primitive basis
    const byLen = [...strong].sort((a, b) => len(a.v) - len(b.v))
    v1 = byLen[0].v
    for (const p of byLen.slice(1)) {
      const cr = Math.abs(v1[0] * p.v[1] - v1[1] * p.v[0]) / (len(v1) * len(p.v))
      if (cr > 0.42) { v2 = p.v; break }
    }
    // t-nuts are ~20 cm apart; a very short "lattice" is texture (mats, carpet, wood grain)
    if (v2 && Math.min(len(v1), len(v2)) < 12) { v1 = null; v2 = null }
  }
  // refine basis vectors to sub-pixel means of nearby displacements
  const supported = new Uint8Array(P.length)
  if (v1 && v2) {
    const refine = (v: Pt): Pt => {
      let sx = 0, sy = 0, n = 0
      const tol = Math.max(2, len(v) * 0.15)
      for (let i = 0; i < P.length; i++) near(P[i][0], P[i][1], Rm, (j) => {
        const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1]
        if (Math.hypot(dx - v[0], dy - v[1]) < tol) { sx += dx; sy += dy; n++ }
      })
      return n ? [sx / n, sy / n] : v
    }
    v1 = refine(v1); v2 = refine(v2)
    const tol = Math.max(2.5, Math.min(len(v1), len(v2)) * 0.11)
    const alive = new Uint8Array(P.length).fill(1)
    const has = (x: number, y: number) => {
      let f2 = false
      near(x, y, tol, (j) => { if (!f2 && alive[j] && Math.hypot(P[j][0] - x, P[j][1] - y) < tol) f2 = true })
      return f2
    }
    let sup = 0
    // iterative pruning: a real t-nut has lattice neighbours that are themselves real
    for (let it = 0; it < 3; it++) {
      const keep = new Uint8Array(P.length)
      sup = 0
      for (let i = 0; i < P.length; i++) {
        if (!alive[i]) continue
        const [x, y] = P[i]
        let k = 0
        for (const v of [v1, v2]) { if (has(x + v[0], y + v[1])) k++; if (has(x - v[0], y - v[1])) k++ }
        if (k >= 2) { keep[i] = 1; sup++ }
      }
      alive.set(keep)
    }
    supported.set(alive)
    lattice = sup >= 30 && sup / P.length > 0.12
    if (lattice) {
      // fill the lattice: walk from every confirmed nut along ±v1/±v2 (up to 5 steps from a real one),
      // staying inside the convex hull of the confirmed nuts and outside the route shapes.
      // Local stepping keeps any residual perspective drift.
      const extra: Pt[] = []
      const exAt = (x: number, y: number) => x < 2 || y < 2 || x >= W - 2 || y >= H - 2 || exB[(y | 0) * W + (x | 0)] > 0
      const dup = new Map<number, Pt[]>()
      const dupR = Math.min(len(v1), len(v2)) * 0.45
      const dc = Math.max(4, dupR)
      const dkey = (x: number, y: number) => ((y / dc) | 0) * 100000 + ((x / dc) | 0)
      const addDup = (x: number, y: number) => { const kk = dkey(x, y); const a2 = dup.get(kk); if (a2) a2.push([x, y]); else dup.set(kk, [[x, y]]) }
      const isDup = (x: number, y: number) => {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const q of dup.get(dkey(x + dx * dc, y + dy * dc)) ?? []) if (Math.hypot(q[0] - x, q[1] - y) < dupR) return true
        return false
      }
      const real: Pt[] = []
      for (let i = 0; i < P.length; i++) if (supported[i]) { real.push(P[i]); addDup(P[i][0], P[i][1]) }
      const hull = convexHull(real)
      const hc0 = real.reduce((a2, q) => [a2[0] + q[0] / real.length, a2[1] + q[1] / real.length], [0, 0])
      const grow = Math.min(len(v1), len(v2)) * 0.5
      const hullG = hull.map(([x, y]) => { const dx = x - hc0[0], dy = y - hc0[1], d = Math.hypot(dx, dy) || 1; return [x + (dx / d) * grow, y + (dy / d) * grow] as Pt })
      const queue: [number, number, number][] = real.map(([x, y]) => [x, y, 0])
      const vs: Pt[] = [v1, v2, [-v1[0], -v1[1]], [-v2[0], -v2[1]]]
      // fill bridges gaps; it never more than doubles what was really seen
      const cap = Math.min(6000, real.length)
      for (let qi = 0; qi < queue.length && extra.length < cap; qi++) {
        const [x, y, d] = queue[qi]
        if (d >= 5) continue
        for (const v of vs) {
          const nx = x + v[0], ny = y + v[1]
          if (isDup(nx, ny) || exAt(nx, ny) || !inPoly(hullG, nx, ny)) continue
          extra.push([nx, ny])
          addDup(nx, ny)
          queue.push([nx, ny, d + 1])
        }
      }
      const out: number[] = []
      for (let i = 0; i < P.length; i++) if (supported[i]) out.push((P[i][0] + 0.5) * f, (P[i][1] + 0.5) * f)
      for (const [x, y] of extra) out.push((x + 0.5) * f, (y + 0.5) * f)
      return { dots: out.map((v) => Math.round(v * 10) / 10), lattice, r: rDet }
    }
  }
  // no reliable lattice: keep only detections that have a neighbour at a consistent spacing
  if (!v1) return { dots: [], lattice: false, r: rDet }
  const out: number[] = []
  for (let i = 0; i < P.length; i++) if (supported[i]) out.push((P[i][0] + 0.5) * f, (P[i][1] + 0.5) * f)
  return { dots: out.length >= 30 ? out.map((v) => Math.round(v * 10) / 10) : [], lattice: false, r: rDet }
}

// ---------------------------------------------------------------- entry
export function computeGeo(original: GeoInput): GeoRoute {
  const t0 = performance.now()
  const colorFirst = original.style === 'colorfirst'
  const audit = freshAudit(original)
  const inp = colorFirst ? prepareColorFirst(original, audit) : original
  const img = { rgba: inp.rgba, w: inp.w, h: inp.h }
  const areas = inp.holds.filter((h) => !h.vol).map((h) => polyArea(h.pts)).sort((a, b) => a - b)
  const medA = areas.length ? areas[areas.length >> 1] : 0
  const shapes: GeoShape[] = []
  const details: { id: string; pts: Pt[] }[] = []
  const occluders = inp.holds.filter(h => !h.vol).map(h => h.pts)
  inp.supports.forEach((s, i) => {
    const g = volumeGeometry(img, s.pts, 'sup-' + i, 'support', s.routeColor, occluders, false, colorFirst)
    shapes.push(...g.shapes); details.push(...g.details)
  })
  // big shapes first so small holds draw on top
  const hs = [...inp.holds].sort((a, b) => polyArea(b.pts) - polyArea(a.pts))
  for (const h of hs) {
    const a = polyArea(h.pts)
    if (h.vol) {
      const g = volumeGeometry(img, h.pts, h.id, 'vol', false, occluders, false, colorFirst)
      shapes.push(...g.shapes); details.push(...g.details)
      continue
    }
    const cx = h.pts.reduce((s, p) => s + p[0], 0) / h.pts.length, cy = h.pts.reduce((s, p) => s + p[1], 0) / h.pts.length
    const mounted = inp.supports.some(s => inPoly(s.pts, cx, cy)) || inp.holds.some(v => v.vol && inPoly(v.pts, cx, cy))
    const polygons = holdMaterialPolygons(img, h.pts, !mounted)
    polygons.forEach((pts, i) => {
      const g = shapeGeo(img, { kind: 'hold', id: i ? `${h.id}:${i}` : h.id, pts,
        allow2Bolts: polygons.length === 1 && medA > 0 && a > medA * 2.2, captureContour: colorFirst })
      if (g) shapes.push(g)
    })
  }
  for (const h of details) {
    const c: Pt = [h.pts.reduce((s, p) => s + p[0], 0) / h.pts.length, h.pts.reduce((s, p) => s + p[1], 0) / h.pts.length]
    if (inp.holds.some(h => !h.vol && inPoly(h.pts, ...c))) continue
    const g = shapeGeo(img, { kind: 'hold', id: h.id, pts: h.pts, allow2Bolts: false, captureContour: colorFirst })
    if (g) shapes.push(g)
  }
  const dots = findDots(img, [...inp.holds.map((h) => h.pts), ...inp.supports.map((s) => s.pts)])
  const tw = performance.now()
  const context: GeoShape[] = []
  for (const [i, s] of (inp.context ?? []).entries()) {
    const cx = s.pts.reduce((v, p) => v + p[0], 0) / s.pts.length, cy = s.pts.reduce((v, p) => v + p[1], 0) / s.pts.length
    if (inp.holds.some(h => inPoly(h.pts, cx, cy))) continue
    if (shapes.some(v => v.kind !== 'hold' && inPoly(v.structure?.outline ?? [], cx, cy))) continue
    context.push(...volumeGeometry(img, s.pts, 'context-' + i, 'support', false, [], true, colorFirst).shapes)
  }
  const lines = colorFirst ? [] : wallLines(img, [...inp.holds.map(h => h.pts), ...inp.supports.map(s => s.pts), ...(inp.context ?? []).map(s => s.pts)])
  const g: GeoRoute = { v: GEO_V, key: inp.key, w: inp.w, h: inp.h, shapes, dots: dots.dots, dotR: dots.r, lattice: dots.lattice,
    wall: { lines, volumes: context, ms: Math.round(performance.now() - tw) }, ms: Math.round(performance.now() - t0) }
  const result = colorFirst ? applyColorFirst(g, inp, audit) : g
  result.ms = Math.round(performance.now() - t0)
  return result
}
