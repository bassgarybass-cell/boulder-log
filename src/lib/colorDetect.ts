import type { Pt } from './types'
import { type ColorKey, holdDist, lab2hex, nameColor, rgb2lab } from './colors'
import { materialCandidates } from './materialDetect'
import { rasterPoly } from './geo/raster'
import { wallLines } from './geo/structure'

export interface ColorBlob {
  id: number
  area: number // full-res px^2
  bbox: [number, number, number, number] // full-res
  seed: Pt // interior point, full-res
  pts: Pt[] // outline polygon, full-res
  lab: [number, number, number]
  hex: string
  name: ColorKey
  volume: boolean
  evidence?: { coreStd: number; thickness: number; ink: number; fill: number }
}
export interface PaletteEntry { name: ColorKey; hex: string; count: number; volumes: number }
export interface DetectResult {
  blobs: ColorBlob[]
  palette: PaletteEntry[]
  ms: number
  /** label map at analysis scale (0 = none, else blob id) for hit-testing */
  labels: Int32Array
  w: number
  h: number
  scale: number // analysis px -> full px
  excluded?: Pt[][]
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DY = [0, 1, 1, 1, 0, -1, -1, -1]

/** box blur of 3 channels weighted by w, via integral images */
function weightedBlur(ch: Float32Array[], wgt: Float32Array, W: number, H: number, r: number): Float32Array[] {
  const n = ch.length
  const SW = W + 1
  const I = Array.from({ length: n + 1 }, () => new Float64Array(SW * (H + 1)))
  for (let y = 0; y < H; y++) {
    const rs = new Float64Array(n + 1)
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const w = wgt[i]
      for (let c = 0; c < n; c++) rs[c] += ch[c][i] * w
      rs[n] += w
      const o = (y + 1) * SW + x + 1
      for (let c = 0; c <= n; c++) I[c][o] = I[c][o - SW] + rs[c]
    }
  }
  const out = Array.from({ length: n }, () => new Float32Array(W * H))
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1)
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1)
      const a = y0 * SW + x0, b = y0 * SW + x1, c = y1 * SW + x0, d = y1 * SW + x1
      const ws = I[n][d] - I[n][b] - I[n][c] + I[n][a]
      const i = y * W + x
      for (let k = 0; k < n; k++) {
        out[k][i] = ws > 1e-3 ? (I[k][d] - I[k][b] - I[k][c] + I[k][a]) / ws : NaN
      }
    }
  }
  // fill NaNs (fully-masked windows) with the global wall mean
  let s0 = 0, s1 = 0, s2 = 0, sw = 0
  for (let i = 0; i < W * H; i++) if (wgt[i] > 0) { s0 += ch[0][i]; s1 += ch[1][i]; s2 += ch[2][i]; sw++ }
  const g = [s0 / Math.max(1, sw), s1 / Math.max(1, sw), s2 / Math.max(1, sw)]
  for (let k = 0; k < n; k++) for (let i = 0; i < W * H; i++) if (Number.isNaN(out[k][i])) out[k][i] = g[k]
  return out
}

function bgDist(L: number, a: number, b: number, bL: number, ba: number, bb: number) {
  const d = L - bL
  // darker than wall is often just shadow -> discount lightness; brighter counts more (white holds)
  const dl = d < 0 ? d * 0.42 : d * 1.25
  return Math.sqrt(dl * dl + (a - ba) ** 2 + (b - bb) ** 2)
}

function morph(m: Uint8Array, W: number, H: number, erode: boolean) {
  const o = new Uint8Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = erode ? 1 : 0
      for (let dy = -1; dy <= 1 && v === (erode ? 1 : 0); dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy
          const s = nx >= 0 && ny >= 0 && nx < W && ny < H ? m[ny * W + nx] : 0
          if (erode && !s) { v = 0; break }
          if (!erode && s) { v = 1; break }
        }
      o[y * W + x] = v
    }
  return o
}

function trace(m: Uint8Array, w: number, h: number): Pt[] {
  let start = -1
  for (let i = 0; i < w * h; i++) if (m[i]) { start = i; break }
  if (start < 0) return []
  const sx = start % w, sy = (start / w) | 0
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1
  const pts: Pt[] = [[sx, sy]]
  let x = sx, y = sy, dir = 7
  for (let step = 0; step < w * h * 4; step++) {
    let found = false
    const sd = dir % 2 === 0 ? (dir + 7) % 8 : (dir + 6) % 8
    for (let k = 0; k < 8; k++) {
      const d = (sd + k) % 8
      if (at(x + DX[d], y + DY[d])) { x += DX[d]; y += DY[d]; dir = d; found = true; break }
    }
    if (!found || (x === sx && y === sy)) break
    pts.push([x, y])
  }
  return pts
}
function rdp(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 4) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const st: [number, number][] = [[0, pts.length - 1]]
  while (st.length) {
    const [a, b] = st.pop()!
    const [ax, ay] = pts[a], [bx, by] = pts[b]
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1
    let md = 0, mi = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len
      if (d > md) { md = d; mi = i }
    }
    if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]) }
  }
  return pts.filter((_, i) => keep[i])
}
function chaikin(p: Pt[], it: number): Pt[] {
  for (let k = 0; k < it; k++) {
    const q: Pt[] = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length]
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    p = q
  }
  return p
}

export interface DetectOpts { threshold?: number }

/** rgba: analysis-size RGBA pixels. fullW: width of the full corrected image. */
export function detectHolds(rgba: Uint8ClampedArray, W: number, H: number, fullW: number, o: DetectOpts = {}): DetectResult {
  const t0 = performance.now()
  const N = W * H
  const scale = fullW / W
  const T = o.threshold ?? 15
  const L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const [l, a, b] = rgb2lab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])
    L[i] = l; A[i] = a; B[i] = b
  }
  // 1) local wall colour = MODE of colours in a window around each grid cell. Robust even when
  //    holds cover a big part of the wall (a blur/mean would be dragged towards the holds).
  const cs = Math.max(8, Math.round(Math.max(W, H) / 48))
  const gw = Math.ceil(W / cs), gh = Math.ceil(H / cs)
  type Bin = { n: number; l: number; a: number; b: number }
  const cellH: Map<number, Bin>[] = []
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const m = new Map<number, Bin>()
    for (let y = gy * cs; y < Math.min(H, gy * cs + cs); y++) for (let x = gx * cs; x < Math.min(W, gx * cs + cs); x++) {
      const i = y * W + x
      const key = (Math.floor(L[i] / 12) * 64 + Math.floor(A[i] / 9 + 32)) * 64 + Math.floor(B[i] / 9 + 32)
      let e = m.get(key)
      if (!e) m.set(key, (e = { n: 0, l: 0, a: 0, b: 0 }))
      e.n++; e.l += L[i]; e.a += A[i]; e.b += B[i]
    }
    cellH.push(m)
  }
  const R = 5
  const bgc = new Float32Array(gw * gh * 3)
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const acc = new Map<number, Bin>()
    for (let y = Math.max(0, gy - R); y <= Math.min(gh - 1, gy + R); y++) for (let x = Math.max(0, gx - R); x <= Math.min(gw - 1, gx + R); x++) {
      for (const [k, e] of cellH[y * gw + x]) {
        const t = acc.get(k)
        if (t) { t.n += e.n; t.l += e.l; t.a += e.a; t.b += e.b } else acc.set(k, { ...e })
      }
    }
    let best: Bin | null = null
    for (const e of acc.values()) if (!best || e.n > best.n) best = e
    const o = (gy * gw + gx) * 3
    bgc[o] = best!.l / best!.n; bgc[o + 1] = best!.a / best!.n; bgc[o + 2] = best!.b / best!.n
  }
  let fg = new Uint8Array(N)
  for (let y = 0; y < H; y++) {
    const gy = Math.min(gh - 1, (y / cs) | 0)
    for (let x = 0; x < W; x++) {
      const gx = Math.min(gw - 1, (x / cs) | 0)
      const i = y * W + x
      let md = Infinity
      // nearest-wall among neighbouring cells: no false strips where two wall colours meet
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = gx + dx, cy = gy + dy
        if (cx < 0 || cy < 0 || cx >= gw || cy >= gh) continue
        const o = (cy * gw + cx) * 3
        const d = bgDist(L[i], A[i], B[i], bgc[o], bgc[o + 1], bgc[o + 2])
        if (d < md) md = d
      }
      fg[i] = md > T ? 1 : 0
    }
  }
  const wallLAt = (x: number, y: number) => bgc[(Math.min(gh - 1, (y / cs) | 0) * gw + Math.min(gw - 1, (x / cs) | 0)) * 3]
  // 2) clean: open (remove specks, t-nut holes, thin seams), then close tiny gaps
  fg = morph(morph(fg, W, H, true), W, H, false)
  fg = morph(morph(fg, W, H, false), W, H, true)

  // 3) connected components (4-conn), only joining similar colours so touching holds of
  //    different colours stay separate
  const [sL, sA, sB] = weightedBlur([L, A, B], new Float32Array(N).fill(1), W, H, 1)
  const near = (i: number, j: number) => {
    const dl = (sL[i] - sL[j]) * 0.5
    return dl * dl + (sA[i] - sA[j]) ** 2 + (sB[i] - sB[j]) ** 2 < 18 * 18
  }
  const lab = new Int32Array(N)
  let next = 0
  const comps: { area: number; x0: number; y0: number; x1: number; y1: number; sx: number; sy: number; pix: number[] }[] = []
  const stack: number[] = []
  for (let i = 0; i < N; i++) {
    if (!fg[i] || lab[i]) continue
    const id = ++next
    const c = { area: 0, x0: W, y0: H, x1: 0, y1: 0, sx: 0, sy: 0, pix: [] as number[] }
    lab[i] = id
    stack.push(i)
    while (stack.length) {
      const j = stack.pop()!
      const x = j % W, y = (j / W) | 0
      c.area++; c.sx += x; c.sy += y; c.pix.push(j)
      if (x < c.x0) c.x0 = x
      if (x > c.x1) c.x1 = x
      if (y < c.y0) c.y0 = y
      if (y > c.y1) c.y1 = y
      if (x > 0 && fg[j - 1] && !lab[j - 1] && near(j, j - 1)) { lab[j - 1] = id; stack.push(j - 1) }
      if (x < W - 1 && fg[j + 1] && !lab[j + 1] && near(j, j + 1)) { lab[j + 1] = id; stack.push(j + 1) }
      if (y > 0 && fg[j - W] && !lab[j - W] && near(j, j - W)) { lab[j - W] = id; stack.push(j - W) }
      if (y < H - 1 && fg[j + W] && !lab[j + W] && near(j, j + W)) { lab[j + W] = id; stack.push(j + W) }
    }
    comps.push(c)
  }

  // 3b) volumes / big painted shapes: they are larger than the blur window, so the fine pass only
  //     sees their edges. Find them on a coarse grid with a much larger window.
  const vols = findVolumes(L, A, B, W, H, T)

  // 4) filter + describe
  const minA = Math.max(14, N * 0.00011)
  const volA = N * 0.022
  const maxA = N * 0.2
  const blobs: ColorBlob[] = []
  const outLabels = new Int32Array(N)
  for (let k = 0; k < comps.length; k++) {
    const c = comps[k]
    const id = k + 1
    if (c.area < minA || c.area > maxA) continue
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1
    const fill = c.area / (bw * bh)
    const elong = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh))
    if (fill < 0.22 || (elong > 5 && fill < 0.55) || elong > 9) continue // tape, seams, cables, smears
    // robust colour: chromatic pixels dominate (suppresses chalk + specular highlights)
    const chroma = c.pix.map((j) => Math.hypot(A[j], B[j]))
    const sorted = [...chroma].sort((a, b) => a - b)
    const med = sorted[sorted.length >> 1]
    const p60 = sorted[Math.floor(sorted.length * 0.6)]
    let tL = 0, sa = 0, sb = 0, n = 0
    const Ls = c.pix.map((j) => L[j]).sort((a, b) => a - b)
    const medL = Ls[Ls.length >> 1]
    for (let q = 0; q < c.pix.length; q++) {
      const j = c.pix[q]
      if (med > 14 ? chroma[q] >= p60 : true) { tL += L[j]; sa += A[j]; sb += B[j]; n++ }
    }
    const col: [number, number, number] = [med > 14 ? tL / n : medL, sa / n, sb / n]
    // drop fragments of a volume that share its colour
    if (vols.list.length) {
      let inV = 0, vi = -1
      for (const j of c.pix) { const v = vols.map[j]; if (v) { inV++; vi = v - 1 } }
      if (inV > c.pix.length * 0.5 && vi >= 0 && holdDist(col, vols.list[vi].lab) < 20) continue
    }
    for (const j of c.pix) outLabels[j] = id
    // outline at analysis scale
    const pw = bw + 2, ph = bh + 2
    const sub = new Uint8Array(pw * ph)
    for (const j of c.pix) sub[((j / W | 0) - c.y0 + 1) * pw + (j % W) - c.x0 + 1] = 1
    // fill interior holes so the trace is the outer boundary
    const raw = trace(sub, pw, ph)
    if (raw.length < 3) continue
    const pts = chaikin(rdp(raw, 0.7), 2).map(([x, y]) => [(x + c.x0 - 1 + 0.5) * scale, (y + c.y0 - 1 + 0.5) * scale] as Pt)
    // seed: blob pixel nearest the centroid, nudged inward by a chamfer distance transform
    const dist = new Float32Array(pw * ph)
    for (let i = 0; i < pw * ph; i++) dist[i] = sub[i] ? 1e9 : 0
    for (let y = 1; y < ph - 1; y++) for (let x = 1; x < pw - 1; x++) {
      const i = y * pw + x
      if (sub[i]) dist[i] = Math.min(dist[i], dist[i - 1] + 1, dist[i - pw] + 1, dist[i - pw - 1] + 1.4, dist[i - pw + 1] + 1.4)
    }
    let best = 0, bi = 0
    for (let y = ph - 2; y > 0; y--) for (let x = pw - 2; x > 0; x--) {
      const i = y * pw + x
      if (sub[i]) {
        dist[i] = Math.min(dist[i], dist[i + 1] + 1, dist[i + pw] + 1, dist[i + pw + 1] + 1.4, dist[i + pw - 1] + 1.4)
        if (dist[i] > best) { best = dist[i]; bi = i }
      }
    }
    const seed: Pt = [((bi % pw) + c.x0 - 1 + 0.5) * scale, (((bi / pw) | 0) + c.y0 - 1 + 0.5) * scale]
    blobs.push({
      id, area: c.area * scale * scale,
      bbox: [c.x0 * scale, c.y0 * scale, (c.x1 + 1) * scale, (c.y1 + 1) * scale],
      seed, pts, lab: col, hex: lab2hex(col[0], col[1], col[2]), name: nameColor(col[0], col[1], col[2], wallLAt(seed[0] / scale, seed[1] / scale)),
      volume: c.area > volA,
    })
  }
  let vid = comps.length + 1
  for (const v of vols.list) {
    const id = vid++
    for (let i = 0; i < N; i++) if (vols.map[i] === v.idx + 1 && !outLabels[i]) outLabels[i] = id
    blobs.push({ id, area: v.area * scale * scale, bbox: v.bbox.map((q) => q * scale) as any, seed: [v.seed[0] * scale, v.seed[1] * scale],
      pts: v.pts.map(([x, y]) => [x * scale, y * scale] as Pt), lab: v.lab, hex: lab2hex(...v.lab), name: nameColor(...v.lab), volume: true })
  }
  // Replace hue-drifting connected components with absolute-material candidates.
  // Keep the sparse, warm-wall detector for low-chroma colours and a selection whose
  // material area and silhouette already agree (important for chalk/worn holds).
  const materials = materialCandidates(L, A, B, W, H, scale)
  const colorful = new Set(['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'])
  const original = [...blobs]
  blobs.length = 0
  for (const b of materials.blobs) {
    const old = original.find(q => q.name === b.name && q.area / b.area > .8 && q.area / b.area < 1.4 &&
      Math.hypot(q.seed[0] - b.seed[0], q.seed[1] - b.seed[1]) < Math.sqrt(b.area) * .4)
    blobs.push(old && b.name === 'yellow' ? { ...old, volume: old.volume || b.volume } : b)
  }
  for (const b of original) {
    if (colorful.has(b.name) || b.name === 'black') continue
    const [x0, y0, x1, y1] = b.bbox, bw = x1 - x0, bh = y1 - y0
    // Neutral text, watermark and wall-paint components are generally thin, flat,
    // sprawling or border-connected; retain compact shaded neutral holds only.
    if (b.area / (bw * bh) < .65 || Math.max(bw, bh) / Math.min(bw, bh) > 3.5 || b.volume) continue
    let lo = 100, hi = 0, sum = 0, cnt = 0
    for (let y = Math.max(0, Math.floor(y0 / scale)); y < Math.min(H, y1 / scale); y++)
      for (let x = Math.max(0, Math.floor(x0 / scale)); x < Math.min(W, x1 / scale); x++) {
        const i = y * W + x
        if (outLabels[i] !== b.id) continue
        lo = Math.min(lo, L[i]); hi = Math.max(hi, L[i]); sum += L[i]; cnt++
      }
    if (hi - lo < 20 || (b.name === 'white' && sum / cnt > 80)) continue
    const cx = (x0 + x1) / 2 / scale, cy = (y0 + y1) / 2 / scale
    const ring: number[] = []
    for (let t = 0; t < 48; t++) {
      const a = t * Math.PI / 24
      const x = Math.round(cx + Math.cos(a) * bw / scale * .65), y = Math.round(cy + Math.sin(a) * bh / scale * .65)
      if (x >= 0 && y >= 0 && x < W && y < H) ring.push(L[y * W + x])
    }
    ring.sort((a, b) => a - b)
    if (ring.length < 20 || ring[Math.floor(ring.length * .8)] - ring[Math.floor(ring.length * .2)] < 12) continue
    blobs.push(b)
  }
  // Floor tape has the right hue but is not attached to the wall. Only reject it
  // when a long observed wall/floor boundary spans its x coordinate.
  const ground = wallLines({ rgba, w: W, h: H }, blobs.filter(b => b.volume || b.area > N * scale * scale * .003)
    .map(b => b.pts.map(([x, y]): Pt => [x / scale, y / scale]))).filter(l => l.kind === 'floor' && Math.abs(l.a[0] - l.b[0]) > W * .4)
  for (let i = blobs.length - 1; i >= 0; i--) {
    const b = blobs[i], [x, y] = b.seed.map(v => v / scale)
    const floors = ground.filter(l => x >= Math.min(l.a[0], l.b[0]) - W * .08 && x <= Math.max(l.a[0], l.b[0]) + W * .08)
      .map(l => l.a[1] + (x - l.a[0]) * (l.b[1] - l.a[1]) / (l.b[0] - l.a[0]))
    if (floors.length && y > Math.max(...floors) + H * .025 && b.area < N * scale * scale * .003) blobs.splice(i, 1)
  }
  for (const neutral of ['white', 'grey']) {
    const bs = blobs.filter(b => b.name === neutral)
    if (bs.length < 3) for (const b of bs) blobs.splice(blobs.indexOf(b), 1)
  }
  outLabels.fill(0)
  // Rebuild hit testing from accepted silhouettes; no stale rejected-label hits.
  for (const b of blobs) {
    const q = b.pts.map(([x, y]): Pt => [x / scale, y / scale])
    const mask = rasterPoly(q, W, H)
    for (let i = 0; i < N; i++) if (mask[i]) outLabels[i] = b.id
  }
  // 4b) a painted volume's mean colour mixes lit + shaded faces, so it can land just across a hue
  //     boundary (mustard-yellow volume -> 'orange'). Snap it to a hold colour group of nearly the same hue.
  {
    const hue = (l: number[]) => ((Math.atan2(l[2], l[1]) * 180) / Math.PI + 360) % 360
    const g = new Map<ColorKey, number[]>()
    for (const b of blobs) if (!b.volume && Math.hypot(b.lab[1], b.lab[2]) > 30) g.set(b.name, [...(g.get(b.name) ?? []), hue(b.lab)])
    const cnt = (n: ColorKey) => g.get(n)?.length ?? 0
    for (const b of blobs) {
      if (!b.volume || Math.hypot(b.lab[1], b.lab[2]) < 20) continue
      const h = hue(b.lab)
      let best: ColorKey | null = null, bd = 14
      for (const [n, hs] of g) {
        if (hs.length < 2) continue
        const m = hs.reduce((x, y) => x + y, 0) / hs.length
        const d = Math.abs(((h - m + 540) % 360) - 180)
        if (d < bd) { bd = d; best = n }
      }
      if (best && best !== b.name && cnt(best) > cnt(b.name)) b.name = best
    }
  }
  // 5) palette, by named colour (volumes excluded from the count)
  let groups = new Map<ColorKey, ColorBlob[]>()
  for (const b of blobs) groups.set(b.name, [...(groups.get(b.name) ?? []), b])
  // 5a) washed-out members of a colourful group are shadow/sunlight edges or volume rims on a
  //     warm-tinted wall (e.g. beige wall in sun reads 'yellow'), not holds of that colour
  const ACH = new Set<ColorKey>(['white', 'grey', 'black'])
  const drop = new Set<number>()
  for (const [name, bs] of groups) {
    if (ACH.has(name)) continue
    const hs = bs.filter((b) => !b.volume)
    if (hs.length < 3) continue
    const cs = hs.map((b) => Math.hypot(b.lab[1], b.lab[2])).sort((x, y) => x - y)
    const medC = cs[cs.length >> 1]
    for (const b of hs) { const c = Math.hypot(b.lab[1], b.lab[2]); if (c < 30 && c < medC * 0.55) drop.add(b.id) }
  }
  if (drop.size) {
    for (let i = blobs.length - 1; i >= 0; i--) if (drop.has(blobs[i].id)) blobs.splice(i, 1)
    for (let i = 0; i < N; i++) if (drop.has(outLabels[i])) outLabels[i] = 0
    groups = new Map<ColorKey, ColorBlob[]>()
    for (const b of blobs) groups.set(b.name, [...(groups.get(b.name) ?? []), b])
  }
  const palette: PaletteEntry[] = [...groups.entries()]
    .map(([name, bs]) => {
      const hs = bs.filter((b) => !b.volume)
      const src = hs.length ? hs : bs
      const m = [0, 1, 2].map((k) => src.reduce((s, b) => s + b.lab[k] * b.area, 0) / src.reduce((s, b) => s + b.area, 0))
      return { name, hex: lab2hex(m[0], m[1], m[2]), count: hs.length, volumes: bs.length - hs.length }
    })
    .filter((p) => p.count > 0 || p.volumes > 0)
    .sort((a, b) => b.count - a.count)
  return { blobs, palette, ms: performance.now() - t0, labels: outLabels, w: W, h: H, scale, excluded: materials.excluded }
}

interface Vol { idx: number; area: number; bbox: number[]; seed: Pt; pts: Pt[]; lab: [number, number, number] }
function findVolumes(L: Float32Array, A: Float32Array, B: Float32Array, W: number, H: number, T: number): { map: Uint8Array; list: Vol[] } {
  const f = 4
  const w = Math.floor(W / f), h = Math.floor(H / f), n = w * h
  const cl = new Float32Array(n), ca = new Float32Array(n), cb = new Float32Array(n)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0, b = 0, l = 0
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const j = (y * f + dy) * W + x * f + dx; l += L[j]; a += A[j]; b += B[j] }
    const i = y * w + x
    cl[i] = l / (f * f); ca[i] = a / (f * f); cb[i] = b / (f * f)
  }
  const r = Math.round(Math.max(w, h) * 0.3)
  const [bl, ba, bb] = weightedBlur([cl, ca, cb], new Float32Array(n).fill(1), w, h, r)
  let m = new Uint8Array(n)
  for (let i = 0; i < n; i++) m[i] = bgDist(cl[i], ca[i], cb[i], bl[i], ba[i], bb[i]) > T * 1.2 ? 1 : 0
  m = morph(morph(m, w, h, true), w, h, false)
  const lab = new Int32Array(n)
  const list: Vol[] = []
  const full = new Uint8Array(W * H)
  let id = 0
  for (let s = 0; s < n; s++) {
    if (!m[s] || lab[s]) continue
    id++
    const st = [s]; lab[s] = id
    const pix: number[] = []
    while (st.length) {
      const j = st.pop()!; pix.push(j)
      const x = j % w, y = (j / w) | 0
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const k = ny * w + nx
        if (m[k] && !lab[k] && Math.hypot((cl[k] - cl[j]) * 0.5, ca[k] - ca[j], cb[k] - cb[j]) < 14) { lab[k] = id; st.push(k) }
      }
    }
    if (pix.length < n * 0.03 || pix.length > n * 0.45) continue
    // must be fairly uniform in colour (painted volume / wooden box), not a cluster of holds
    const mean = [0, 0, 0]
    for (const j of pix) { mean[0] += cl[j]; mean[1] += ca[j]; mean[2] += cb[j] }
    mean[0] /= pix.length; mean[1] /= pix.length; mean[2] /= pix.length
    let v = 0
    for (const j of pix) v += Math.hypot((cl[j] - mean[0]) * 0.5, ca[j] - mean[1], cb[j] - mean[2])
    if (v / pix.length > 12) continue
    // sunlight patch: brighter than the surrounding wall but hardly any extra colour -> not a volume
    {
      let gl = 0, ga = 0, gb = 0
      for (const j of pix) { gl += bl[j]; ga += ba[j]; gb += bb[j] }
      gl /= pix.length; ga /= pix.length; gb /= pix.length
      if (mean[0] > gl + 2 && Math.hypot(mean[1] - ga, mean[2] - gb) < 14 && Math.hypot(mean[1], mean[2]) < 24) continue
    }
    let x0 = w, y0 = h, x1 = 0, y1 = 0
    const pw = w + 2
    const sub = new Uint8Array(pw * (h + 2))
    for (const j of pix) {
      const x = j % w, y = (j / w) | 0
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
      sub[(y + 1) * pw + x + 1] = 1
      for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) full[(y * f + dy) * W + x * f + dx] = list.length + 1
    }
    const raw = trace(sub, pw, h + 2)
    const pts = chaikin(rdp(raw, 0.6), 2).map(([x, y]) => [(x - 1 + 0.5) * f, (y - 1 + 0.5) * f] as Pt)
    const cx = pix.reduce((a, j) => a + (j % w), 0) / pix.length, cy = pix.reduce((a, j) => a + ((j / w) | 0), 0) / pix.length
    list.push({ idx: list.length, area: pix.length * f * f, bbox: [x0 * f, y0 * f, (x1 + 1) * f, (y1 + 1) * f], seed: [cx * f, cy * f], pts, lab: mean as [number, number, number] })
  }
  return { map: full, list }
}

/** blobs whose colour is close to `ref` (eyedropper) */
export function similarBlobs(blobs: ColorBlob[], ref: number[], tol = 16) {
  return blobs.filter((b) => holdDist(b.lab, ref) < tol)
}
