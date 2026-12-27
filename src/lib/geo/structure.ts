/** Bounded gradient/Hough line extraction in the photograph's coordinate system.
 * No rectification, axis snapping, regular wall template or reference coordinates.
 * Coloured objects are masked. Long painted steps are rejected by cross-edge
 * luminance, while thin seams, neutral panel breaks and wall/floor edges survive.
 */
import type { Pt } from '../types'
import type { WallLine } from './types'
import { blur, lstar, rasterPoly, components, traceComp, rdpClosed } from './raster'
type Image = { rgba: Uint8ClampedArray; w: number; h: number }
export function wallLines(img: Image, objects: Pt[][]): WallLine[] {
  const s = Math.max(1, Math.max(img.w, img.h) / 640)
  const w = Math.round(img.w / s), h = Math.round(img.h / s), n = w * h
  const L = new Float32Array(n), chroma = new Float32Array(n)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (Math.min(img.h - 1, Math.floor((y + .5) * s)) * img.w + Math.min(img.w - 1, Math.floor((x + .5) * s))) * 4
    L[y * w + x] = lstar(img.rgba[p], img.rgba[p + 1], img.rgba[p + 2])
    chroma[y * w + x] = Math.max(img.rgba[p], img.rgba[p + 1], img.rgba[p + 2]) - Math.min(img.rgba[p], img.rgba[p + 1], img.rgba[p + 2])
  }
  const l = blur(L, w, h, 1.2), mask = new Uint8Array(n)
  for (const p of objects) {
    const cx = p.reduce((v, q) => v + q[0], 0) / p.length, cy = p.reduce((v, q) => v + q[1], 0) / p.length
    const grown = p.map(([x, y]): Pt => [(cx + (x - cx) * 1.06) / s, (cy + (y - cy) * 1.06) / s])
    rasterPoly(grown, w, h, mask)
  }
  const diag = Math.hypot(w, h), R = Math.ceil(diag / 2), stride = R * 2 + 1, angles = 180
  const votes = new Float32Array(angles * stride)
  const cos = Float32Array.from({ length: angles }, (_, i) => Math.cos(i * Math.PI / angles))
  const sin = Float32Array.from({ length: angles }, (_, i) => Math.sin(i * Math.PI / angles))
  const edges: { x: number; y: number; a: number; v: number }[] = []
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    const i = y * w + x
    if (mask[i] || chroma[i] > 38) continue
    const gx = l[i + 1] - l[i - 1], gy = l[i + w] - l[i - w], v = Math.hypot(gx, gy)
    if (v < 1.2) continue
    const a = (Math.round(Math.atan2(gy, gx) * angles / Math.PI) + angles) % angles
    edges.push({ x, y, a, v })
    for (let da = -2; da <= 2; da++) {
      const b = (a + da + angles) % angles, r = Math.round((x * cos[b] + y * sin[b]) / 2) + R
      votes[b * stride + r] += Math.min(3, v)
    }
  }
  const candidates: { a: number; r: number; score: number }[] = []
  for (let a = 0; a < angles; a++) for (let r = 1; r < stride - 1; r++) {
    const i = a * stride + r, score = votes[i]
    if (score < diag * .22 || score < votes[i - 1] || score < votes[i + 1]) continue
    candidates.push({ a, r: (r - R) * 2, score })
  }
  candidates.sort((a, b) => b.score - a.score)
  const lines: (WallLine & { score: number; angle: number; rho: number })[] = []
  const at = (x: number, y: number) => l[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))]
  for (const c of candidates.slice(0, 160)) {
    const nx = cos[c.a], ny = sin[c.a], dx = -ny, dy = nx
    if (lines.some(v => Math.min(Math.abs(v.angle - c.a), 180 - Math.abs(v.angle - c.a)) < 3 && Math.abs(v.rho - c.r) < 5)) continue
    const ts = edges.filter(e => Math.abs(e.x * nx + e.y * ny - c.r) < 2 &&
      Math.min(Math.abs(e.a - c.a), 180 - Math.abs(e.a - c.a)) < 12).map(e => e.x * dx + e.y * dy).sort((a, b) => a - b)
    if (ts.length < 20) continue
    let begin = 0, best: [number, number] = [0, 0]
    for (let i = 1; i <= ts.length; i++) {
      if (i < ts.length && ts[i] - ts[i - 1] < 12) continue
      if (ts[i - 1] - ts[begin] > best[1] - best[0]) best = [ts[begin], ts[i - 1]]
      begin = i
    }
    const len = best[1] - best[0]
    if (len < Math.min(w, h) * .2) continue
    let good = 0, saturated = 0, step = 0, narrow = 0
    const steps = Math.max(20, Math.ceil(len / 4))
    for (let i = 0; i < steps; i++) {
      const t = best[0] + (i + .5) / steps * len, x = nx * c.r + dx * t, y = ny * c.r + dy * t
      const p = Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))
      if (mask[p]) continue
      good++
      if (chroma[p] > 35) saturated++
      const a = at(x + nx * 5, y + ny * 5), b = at(x - nx * 5, y - ny * 5)
      step += Math.abs(a - b)
      narrow += Math.abs(a + b - 2 * at(x, y)) / 2
    }
    if (good < steps * .45 || saturated > good * .12) continue
    // White/navy paint has a broad high-contrast step. A seam has a narrow ridge.
    const floor = Math.abs(dy) < .2 && len > w * .45 && (ny * c.r + dy * (best[0] + best[1]) / 2) > h * .65
    if (step / good > 22 && narrow < step * .7 && !floor) continue
    const a: Pt = [(nx * c.r + dx * best[0]) * s, (ny * c.r + dy * best[0]) * s]
    const b: Pt = [(nx * c.r + dx * best[1]) * s, (ny * c.r + dy * best[1]) * s]
    if (Math.max(a[1], b[1]) < img.h * .06 || Math.min(a[1], b[1]) > img.h * .96) continue
    const confidence = Math.min(1, good / steps * len / (diag * .35))
    lines.push({ a, b, kind: floor ? 'floor' : 'seam', confidence, score: len * good / steps, angle: c.a, rho: c.r })
  }
  // Some walls mark a plane break with a flat, saturated trim. Recover the
  // centre of two long parallel strip boundaries ONLY when neutral wall shading
  // differs on its two sides. The trim itself is never a route object.
  const trim = new Uint8Array(n)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.min(img.h - 1, Math.floor((y + .5) * s)) * img.w + Math.min(img.w - 1, Math.floor((x + .5) * s))) * 4
    const r = img.rgba[i], g = img.rgba[i + 1], b = img.rgba[i + 2]
    trim[y * w + x] = r > 120 && g > 55 && r > g * 1.15 && g > b * 1.5 && r - b > 90 ? 1 : 0
  }
  const tc = components(trim, w, h)
  for (let id = 1; id <= tc.n; id++) {
    if (tc.areas[id] < n * .004) continue
    const p = rdpClosed(traceComp(tc.lab, id, w, h), 2)
    const bw = Math.max(...p.map(v => v[0])) - Math.min(...p.map(v => v[0])), bh = Math.max(...p.map(v => v[1])) - Math.min(...p.map(v => v[1]))
    if (tc.areas[id] / (bw * bh) > .28 && Math.max(bw, bh) / Math.max(1, Math.min(bw, bh)) < 7) continue
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < diag * .16) continue
      const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len, nx = -dy, ny = dx
      for (let j = i + 2; j < p.length; j++) {
        const c = p[j], d = p[(j + 1) % p.length], len2 = Math.hypot(d[0] - c[0], d[1] - c[1])
        if (len2 < diag * .14 || Math.abs(dx * (d[1] - c[1]) - dy * (d[0] - c[0])) / len2 > .12) continue
        const off = (c[0] - a[0]) * nx + (c[1] - a[1]) * ny
        if (Math.abs(off) < 3 || Math.abs(off) > Math.max(w, h) * .065) continue
        const ts = [(c[0] - a[0]) * dx + (c[1] - a[1]) * dy, (d[0] - a[0]) * dx + (d[1] - a[1]) * dy].sort((a, b) => a - b)
        const t0 = Math.max(0, ts[0]), t1 = Math.min(len, ts[1])
        if (t1 - t0 < diag * .13) continue
        let difference = 0, good = 0
        for (let k = 0; k < 24; k++) {
          const t = t0 + (t1 - t0) * (k + .5) / 24, x = a[0] + dx * t + nx * off / 2, y = a[1] + dy * t + ny * off / 2
          const width = Math.abs(off) / 2 + 5
          const ix = Math.round(x), iy = Math.round(y)
          if (ix < 0 || iy < 0 || ix >= w || iy >= h || mask[iy * w + ix]) continue
          difference += Math.min(30, Math.abs(at(x + nx * width, y + ny * width) - at(x - nx * width, y - ny * width))); good++
        }
        if (good < 10 || difference / good < 3) continue
        const pa: Pt = [(a[0] + dx * t0 + nx * off / 2) * s, (a[1] + dy * t0 + ny * off / 2) * s]
        const pb: Pt = [(a[0] + dx * t1 + nx * off / 2) * s, (a[1] + dy * t1 + ny * off / 2) * s]
        const angle = (Math.round(Math.atan2(ny, nx) * 180 / Math.PI) + 180) % 180
        lines.push({ a: pa, b: pb, kind: 'seam', confidence: .85, score: (t1 - t0) * 2, angle, rho: (pa[0] / s) * cos[angle] + (pa[1] / s) * sin[angle] })
      }
    }
  }
  // The strongest few edges express perspective without tracing every board or bolt.
  const chosen: typeof lines = []
  const ground = lines.filter(l => l.kind === 'floor').sort((a, b) => b.score - a.score)[0]
  for (const l of lines.sort((a, b) => b.score - a.score)) {
    if (ground && l !== ground) {
      const below = (p: Pt) => p[1] > ground.a[1] + (p[0] - ground.a[0]) * (ground.b[1] - ground.a[1]) / (ground.b[0] - ground.a[0]) + img.h * .015
      if (below(l.a) && below(l.b)) continue
    }
    const near = chosen.some(q => {
      const delta = Math.min(Math.abs(q.angle - l.angle), 180 - Math.abs(q.angle - l.angle))
      if (delta > 10) return false
      const len = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1])
      const dist = (p: Pt) => Math.abs((q.b[0] - q.a[0]) * (p[1] - q.a[1]) - (q.b[1] - q.a[1]) * (p[0] - q.a[0])) / len
      return Math.min(dist(l.a), dist(l.b)) < Math.max(img.w, img.h) * .018
    })
    if (near || l.kind === 'floor' && chosen.some(q => q.kind === 'floor')) continue
    chosen.push(l)
    if (chosen.length >= 5) break
  }
  return chosen.map(({ a, b, kind, confidence }) => ({ a, b, kind, confidence }))
}
