/**
 * A second, absolute-material pass. The local background model is useful on sparse
 * walls but can swallow large holds, or connect an entire painted wall through a
 * succession of similar pixels. Here every pixel must agree with the same hue.
 * Region geometry rejects lettering, tape, trims and long painted bands.
 */
import type { ColorBlob } from './colorDetect'
import { lab2hex, nameColor, type ColorKey } from './colors'
import type { Pt } from './types'
import { traceComp, rdpClosed, smoothClosed, rasterPoly } from './geo/raster'

const KEYS: ColorKey[] = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'black']
export interface Materials { blobs: ColorBlob[]; excluded: Pt[][] }
function envelope(points: Pt[]) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), lo: Pt[] = [], hi: Pt[] = []
  const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  for (const v of p) { while (lo.length > 1 && cross(lo.at(-2)!, lo.at(-1)!, v) <= 0) lo.pop(); lo.push(v) }
  for (const v of p.reverse()) { while (hi.length > 1 && cross(hi.at(-2)!, hi.at(-1)!, v) <= 0) hi.pop(); hi.push(v) }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)]
}
export function materialCandidates(L: Float32Array, A: Float32Array, B: Float32Array, w: number, h: number, scale: number): Materials {
  const n = w * h, codes = new Uint8Array(n)
  const integral = new Float64Array((w + 1) * (h + 1)), sw = w + 1, radius = Math.round(Math.max(w, h) * .07)
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += L[y * w + x]; integral[(y + 1) * sw + x + 1] = integral[y * sw + x + 1] + row } }
  const localL = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = i % w, y = (i / w) | 0, x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1), y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1)
    localL[i] = (integral[y1 * sw + x1] - integral[y0 * sw + x1] - integral[y1 * sw + x0] + integral[y0 * sw + x0]) / ((x1 - x0) * (y1 - y0))
    const c = Math.hypot(A[i], B[i]), name = nameColor(L[i], A[i], B[i])
    // Warm plaster and neutral shading must not seed yellow/orange material.
    const threshold = name === 'yellow' || name === 'orange' ? 32 : name === 'teal' ? 11 : 16
    if (c > threshold && (L[i] > 14 || c > 26)) codes[i] = KEYS.indexOf(name) + 1
    else if (L[i] < Math.max(25, Math.min(42, localL[i] * .55)) && c < 16) codes[i] = 9
  }
  // Close one-pixel bolt holes without joining different materials.
  const filled = codes.slice()
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x
    if (!codes[i] && codes[i - 1] && codes[i - 1] === codes[i + 1] && codes[i - w] === codes[i + w]) filled[i] = codes[i - 1]
  }
  const blobs: ColorBlob[] = [], excluded: Pt[][] = []
  let id = 10000
  {
    const m = Uint8Array.from(filled, v => v ? 1 : 0)
    const labels = new Int32Array(n), areas = [0], anchors: number[] = [0]
    let next = 0
    for (let i = 0; i < n; i++) {
      if (!m[i] || labels[i]) continue
      const id = ++next, stack = [i], ac = Math.hypot(A[i], B[i])
      areas.push(0); anchors.push(filled[i]); labels[i] = id
      while (stack.length) {
        const j = stack.pop()!; areas[id]++
        const x = j % w, y = (j / w) | 0
        for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) {
          if (k < 0 || !m[k] || labels[k] || ((filled[k] === 9) !== (filled[i] === 9))) continue
          if (filled[i] !== 9 && (A[k] * A[i] + B[k] * B[i]) / (Math.hypot(A[k], B[k]) * ac) < .75) continue
          labels[k] = id; stack.push(k)
        }
      }
    }
    const cc = { lab: labels, areas, n: next }
    const boxes = Array.from({ length: cc.n + 1 }, () => ({ x0: w, y0: h, x1: 0, y1: 0, sumL: 0, sumA: 0, sumB: 0, sum2: 0, edge: 0 }))
    // A chamfer transform supplies stroke thickness and a reliable interior SAM prompt.
    const dist = Float32Array.from(m, (v, i) => v ? (i < w || i >= n - w || i % w === 0 || i % w === w - 1 ? 1 : 1e6) : 0)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const k = cc.lab[i]
      if (k) dist[i] = Math.min(dist[i],
        (cc.lab[i - 1] === k ? dist[i - 1] : 0) + 1, (cc.lab[i - w] === k ? dist[i - w] : 0) + 1,
        (cc.lab[i - w - 1] === k ? dist[i - w - 1] : 0) + 1.414, (cc.lab[i - w + 1] === k ? dist[i - w + 1] : 0) + 1.414)
    }
    const maxD = new Float32Array(cc.n + 1), seeds = new Int32Array(cc.n + 1)
    for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) {
      const i = y * w + x, k = cc.lab[i]
      if (!k) continue
      dist[i] = Math.min(dist[i], (cc.lab[i + 1] === k ? dist[i + 1] : 0) + 1, (cc.lab[i + w] === k ? dist[i + w] : 0) + 1,
        (cc.lab[i + w + 1] === k ? dist[i + w + 1] : 0) + 1.414, (cc.lab[i + w - 1] === k ? dist[i + w - 1] : 0) + 1.414)
      if (dist[i] > maxD[k]) { maxD[k] = dist[i]; seeds[k] = i }
      const b = boxes[k]
      b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y)
      b.sumL += L[i]; b.sumA += A[i]; b.sumB += B[i]; b.sum2 += L[i] ** 2
      if ([i - 1, i + 1, i - w, i + w].some(j => cc.lab[j] !== k)) b.edge++
    }
    const core = Array.from({ length: cc.n + 1 }, () => ({ n: 0, s: 0, ss: 0 }))
    for (let i = 0; i < n; i++) {
      const k = cc.lab[i]
      if (k && dist[i] >= Math.max(1.7, maxD[k] * .45)) { core[k].n++; core[k].s += L[i]; core[k].ss += L[i] ** 2 }
    }
    for (let k = 1; k <= cc.n; k++) {
      const a = cc.areas[k], b = boxes[k], bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1
      const micro = anchors[k] === 4 || anchors[k] === 5
      if (a < (micro ? 5 : Math.max(9, n * .000025)) || a > n * .23 || bw < 2 || bh < 2) continue
      const raw = traceComp(cc.lab, k, w, h).map(([x, y]): Pt => [x + .5, y + .5])
      if (raw.length < 4) continue
      const poly = rdpClosed(raw, .7)
      const fill = a / (bw * bh), thick = maxD[k] / Math.sqrt(a)
      const elong = Math.max(bw, bh) / Math.min(bw, bh)
      const stdev = Math.sqrt(Math.max(0, b.sum2 / a - (b.sumL / a) ** 2))
      const co = core[k], coreStd = co.n ? Math.sqrt(Math.max(0, co.ss / co.n - (co.s / co.n) ** 2)) : stdev
      // Long thin bands can be diagonal or kinked, so use thickness/area too.
      const ribbon = (thick < .095 && a > 150) || elong > 8 || (fill < .25 && thick < .17)
      const lettering = maxD[k] < (micro ? 1.35 : 2.1) || (thick < .17 && b.edge / a > .48)
      // Uniform marker disks (START/10/25) have little shading and dark internal text.
      const lab: [number, number, number] = [b.sumL / a, b.sumA / a, b.sumB / a]
      let name = anchors[k] === 9 ? 'black' as ColorKey : nameColor(...lab)
      const hue = (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360
      if (name !== 'black' && hue > 300 && hue < 352 && lab[2] < -2 && (lab[0] < 55 || hue < 340)) name = 'purple'
      if (lab[0] < 25 && Math.hypot(lab[1], lab[2]) < 25) name = 'black'
      if (name === 'green' && lab[0] > 30 && Math.hypot(lab[1], lab[2]) < 40 && hue > 155) name = 'teal'
      if (name === 'teal' && a < n * .0003 && Math.hypot(lab[1], lab[2]) < 26) continue
      if (name === 'green' && a < n * .0001 && Math.hypot(lab[1], lab[2]) < 24) continue
      // Find actual dark printed islands inside a yellow tag, rather than treating
      // its text as shading. A bolt is a single compact island with much less ink.
      let ink = 0, inner = 0
      if (name === 'yellow' && a < n * .004) {
        const pw = bw + 2, ph = bh + 2
        const pm = rasterPoly(poly.map(([x, y]): Pt => [x - b.x0 + 1, y - b.y0 + 1]), pw, ph)
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
          if (!pm[(y + 1) * pw + x + 1]) continue
          const i = (y + b.y0) * w + x + b.x0
          inner++
          if (L[i] < lab[0] * .65 && Math.hypot(A[i], B[i]) < 24) ink++
        }
      }
      const marker = name === 'yellow' && a < n * .004 && (coreStd < 4 || stdev < 12) && ink / inner > .006 && fill > .25
      // Painted boundaries and ceiling regions touch the frame over a broad extent.
      const boundary = (b.x0 < 2 || b.x1 > w - 3 || b.y0 < 2 || b.y1 > h - 3) && a > n * .04
      const blackNoise = name === 'black' && (a < n * .0008 || fill < .32 || thick < .12 || b.edge / Math.sqrt(a) > 12 ||
        coreStd < 2 || elong > 3.4 || (b.y0 < 3 || b.x0 < 3 || b.x1 > w - 4) && b.y0 < h * .3)
      const flatGraphic = name !== 'black' && ((!micro && coreStd < 1.6 && co.n > 6 && (a < n * .001 || thick < .25)) || (!micro && maxD[k] < 3.4 && coreStd < 6) ||
        ((name === 'red' || name === 'orange') && coreStd < 9 && maxD[k] < 4 && elong > 2.4 && thick < .38 && fill > .45) ||
        (name === 'orange' && coreStd < 3 && elong > 6) || (name === 'orange' && a > n * .004 && coreStd < 5 && thick < .3 && fill < .75) ||
        (name === 'red' && a < n * .0015 && elong > 1.6 && coreStd < 8 && thick < .38))
      if (ribbon || lettering || marker || boundary || fill < .16 || blackNoise || flatGraphic) {
        if (a > 100) excluded.push(poly.map(([x, y]): Pt => [x * scale, y * scale]))
        continue
      }
      const corners = rdpClosed(envelope(raw), Math.max(1.4, Math.sqrt(a) * .035)).length
      const volume = a > n * .006 || a > n * .001 && corners <= 6
      blobs.push({
        id: id++, area: a * scale * scale, bbox: [b.x0 * scale, b.y0 * scale, (b.x1 + 1) * scale, (b.y1 + 1) * scale],
        pts: smoothClosed(raw, .6, 1).map(([x, y]): Pt => [x * scale, y * scale]),
        seed: [((seeds[k] % w) + .5) * scale, (((seeds[k] / w) | 0) + .5) * scale],
        lab, name, hex: lab2hex(...lab), volume, evidence: { coreStd, thickness: thick, ink: ink / Math.max(1, inner), fill },
      })
    }
  }
  // Repeated glyph-sized components on the same baseline are print, not a route.
  const text = new Set<number>()
  for (const b of blobs) {
    if (b.area > n * scale * scale * .0015) continue
    const bh = b.bbox[3] - b.bbox[1], cy = (b.bbox[1] + b.bbox[3]) / 2
    const neighbors = blobs.filter(q => q.name === b.name && q.area < n * scale * scale * .0015 &&
      Math.abs((q.bbox[1] + q.bbox[3]) / 2 - cy) < bh * 1.2 &&
      Math.abs(q.seed[0] - b.seed[0]) < bh * 13 &&
      (q.bbox[3] - q.bbox[1]) / bh > .45 && (q.bbox[3] - q.bbox[1]) / bh < 2)
    if (neighbors.length >= 4 && Math.max(...neighbors.map(q => q.bbox[2])) - Math.min(...neighbors.map(q => q.bbox[0])) > bh * 5)
      neighbors.forEach(q => text.add(q.id))
  }
  for (let i = blobs.length - 1; i >= 0; i--) if (text.has(blobs[i].id)) { excluded.push(blobs[i].pts); blobs.splice(i, 1) }
  return { blobs, excluded }
}
