/**
 * Supporting volumes: non-route volumes that carry route holds, so the holds don't float in the render.
 * Sources: (1) colour-detected volume blobs under a route hold, (2) a SlimSAM probe at each route hold —
 * the largest multimask candidate that contains the hold, is much bigger than it, and looks different
 * from what surrounds it (a volume, not a patch of wall).
 */
import type { Hold, Pt } from '../types'
import type { Detection } from '../colorClient'
import { holdDist, rgb2lab, type ColorKey } from '../colors'
import { sam } from '../sam'
import { rasterPoly } from './compute'
import { holdPolys } from './client'
import type { GeoSupportIn } from './types'
import { mark } from '../util'

const area = (p: Pt[]) => Math.abs(p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1] }, 0)) / 2
const centroid = (p: Pt[]): Pt => [p.reduce((a, v) => a + v[0], 0) / p.length, p.reduce((a, v) => a + v[1], 0) / p.length]
export function pip(p: Pt[], x: number, y: number) {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
function hullArea(p: Pt[]) {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: Pt[] = [], up: Pt[] = []
  for (const q of s) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (const q of s.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  return Math.max(1, area([...lo.slice(0, -1), ...up.slice(0, -1)]))
}
const med = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }
const iqr = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.75)] - s[Math.floor(s.length * 0.25)] }

/** colour statistics inside a polygon (minus route holds) vs a ring just outside it, on the 768-px analysis image */
function contrast(det: Detection, poly: Pt[], holdsP: Pt[][]) {
  const { w, h, scale } = det
  const q = poly.map(([x, y]) => [x / scale, y / scale] as Pt)
  const inside = rasterPoly(q, w, h)
  const c = centroid(q)
  const R = Math.sqrt(area(q) / Math.PI)
  const grow = 1 + Math.max(4, R * 0.18) / R
  const ring = rasterPoly(q.map(([x, y]) => [c[0] + (x - c[0]) * grow, c[1] + (y - c[1]) * grow] as Pt), w, h)
  const ex = new Uint8Array(w * h)
  for (const hp of holdsP) rasterPoly(hp.map(([x, y]) => [x / scale, y / scale] as Pt), w, h, ex)
  const Lin: number[] = [], Ain: number[] = [], Bin: number[] = [], Lr: number[] = [], Ar: number[] = [], Br: number[] = []
  const step = Math.max(1, Math.round(Math.sqrt(area(q)) / 60))
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = y * w + x
    if (ex[i] || !ring[i]) continue
    const [L, a, b] = rgb2lab(det.rgba[i * 4], det.rgba[i * 4 + 1], det.rgba[i * 4 + 2])
    if (inside[i]) { Lin.push(L); Ain.push(a); Bin.push(b) } else { Lr.push(L); Ar.push(a); Br.push(b) }
  }
  if (Lin.length < 20 || Lr.length < 10) return null
  const li = [med(Lin), med(Ain), med(Bin)], lr = [med(Lr), med(Ar), med(Br)]
  return { dE: Math.hypot((li[0] - lr[0]) * 0.7, li[1] - lr[1], li[2] - lr[2]), iqrIn: iqr(Lin), iqrRing: iqr(Lr), lab: li }
}

export async function findSupports(holds: Hold[], det: Detection | null, imgW: number, imgH: number, color: ColorKey | undefined, samReady: boolean, prev: GeoSupportIn[] = []): Promise<GeoSupportIn[]> {
  const t0 = performance.now()
  const out: (GeoSupportIn & { why: string })[] = []
  const hp = holdPolys(holds)
  const route = hp.filter((h) => !h.vol)
  const routeLab = det && color ? (() => {
    const bs = det.blobs.filter((b) => b.name === color && !b.volume)
    return bs.length ? [0, 1, 2].map((k) => med(bs.map((b) => b.lab[k]))) : null
  })() : null
  const allP = hp.map((h) => h.pts)
  const covered = (x: number, y: number) => out.some((s) => pip(s.pts, x, y)) || hp.some((h) => h.vol && pip(h.pts, x, y))
  // (0) supports found earlier (editing) that still carry a route hold are kept as they are
  for (const s0 of prev) if (route.some((h) => { const c = centroid(h.pts); return pip(s0.pts, c[0], c[1]) })) out.push({ ...s0, why: 'prev' })
  // (1) colour-detected volumes under a route hold
  if (det) {
    const used = new Set(holds.map((h) => (h.kind === 'poly' ? h.blobId : undefined)).filter((x) => x != null))
    for (const b of det.blobs) {
      if (!b.volume || used.has(b.id)) continue
      const bc = centroid(b.pts)
      if (out.some((s0) => pip(s0.pts, bc[0], bc[1]))) continue
      if (route.some((h) => { const c = centroid(h.pts); return pip(b.pts, c[0], c[1]) })) out.push({ pts: b.pts, routeColor: b.name === color, why: 'color' })
    }
  }
  // (2) SlimSAM probe at each uncovered route hold
  const dbg: any[] = []
  if (samReady && det) {
    for (const h of route) {
      const c = centroid(h.pts)
      if (covered(c[0], c[1])) continue
      const ha = area(h.pts)
      const original = holds.find(v => v.id === h.id)
      const seed = original?.kind === 'poly' ? original.seed : undefined
      const prompts = [c, ...(seed && Math.hypot(seed[0] - c[0], seed[1] - c[1]) > Math.sqrt(ha) * .15 ? [seed] : [])]
      for (const prompt of prompts) {
        const r = await sam.segmentAll(prompt[0] / imgW, prompt[1] / imgH)
        const all = (r.cands ?? []).map((k) => ({ ...k, pts: k.pts.map(([x, y]) => [x * imgW, y * imgH] as Pt) }))
          .map((k) => ({ ...k, a: area(k.pts) }))
        dbg.push({ hold: h.id, raw: all.map((k) => ({ a: +(k.a / ha).toFixed(1), score: +k.score.toFixed(2), pts: k.pts.filter((_, i) => i % 4 === 0).map(([x, y]) => [Math.round(x), Math.round(y)]) })) })
        const cands = all
          .filter((k) => k.a > ha * 3 && k.a < imgW * imgH * 0.08 && pip(k.pts, c[0], c[1]))
          // A large neutral mask cut by the frame is often the wall plane behind
          // an edge hold. Colour-detected cropped volumes are handled above.
          .filter(k => k.a < imgW * imgH * .025 || !k.pts.some(([x, y]) =>
            x < imgW * .004 || x > imgW * .996 || y < imgH * .004 || y > imgH * .996))
          .sort((a, b) => b.a - a.a)
        for (const k of cands) {
          const st = contrast(det, k.pts, allP)
          const d = { hold: h.id, a: Math.round(k.a / ha), frac: +(k.a / (imgW * imgH)).toFixed(4), hull: +(k.a / hullArea(k.pts)).toFixed(2), score: +k.score.toFixed(2), pts: k.pts.filter((_, i) => i % 4 === 0).map(([x, y]) => [Math.round(x), Math.round(y)]), ...(st ? { dE: +st.dE.toFixed(1), iqrIn: +st.iqrIn.toFixed(1), iqrRing: +st.iqrRing.toFixed(1) } : {}) }
          dbg.push(d)
          if (!st) continue
          // a volume: compact/convex, internally structured (lit + shaded faces), confidently segmented.
          // (rejects sun patches and wall panels, which are uniform and/or ragged)
          const hull = k.a / hullArea(k.pts)
          const sizeEvidence = k.a > ha * 8 || k.a > ha * 3 && hull > .92 && st.iqrIn > 12 && st.dE > 5 && Math.hypot(st.lab[1], st.lab[2]) < 16 && k.score > .7
          const isVol = k.score >= 0.5 && hull >= 0.82 && (st.iqrIn >= 10 || st.iqrIn >= 4 && st.dE >= 7 && k.score >= .6) && k.a < imgW * imgH * 0.08 && sizeEvidence
          if (!isVol) continue
          const kc = centroid(k.pts)
          if (out.some((s) => pip(s.pts, kc[0], kc[1]))) break
          out.push({ pts: k.pts, routeColor: !!routeLab && holdDist(st.lab, routeLab) < 18, why: 'sam' })
          break
        }
        if (covered(c[0], c[1])) break
      }
    }
  }
  ;(globalThis as any).__supportsDbg = { cands: dbg, out: out.map((s) => ({ why: s.why, n: s.pts.length, a: Math.round(area(s.pts)), routeColor: s.routeColor })) }
  mark('geo.supports', performance.now() - t0)
  return out.map(({ pts, routeColor }) => ({ pts: pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as Pt), routeColor }))
}
