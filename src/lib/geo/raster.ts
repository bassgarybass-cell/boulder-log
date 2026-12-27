import type { Pt } from '../types'

// ---------------------------------------------------------------- small raster helpers
const LIN = new Float32Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
/** CIE L* (0..100) from sRGB */
export function lstar(r: number, g: number, b: number) {
  const Y = 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b]
  return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y
}

function gaussKernel(s: number) {
  const r = Math.max(1, Math.ceil(s * 2.6))
  const k = new Float32Array(r * 2 + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * s * s))
  for (let i = 0; i < k.length; i++) k[i] /= sum
  return { k, r }
}
/** box sizes for n-pass box blur approximating a gaussian (Kovesi) */
function boxSizes(s: number, n: number) {
  const wl0 = Math.floor(Math.sqrt((12 * s * s) / n + 1))
  const wl = wl0 % 2 === 0 ? wl0 - 1 : wl0
  const wu = wl + 2
  const m = Math.round((12 * s * s - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4))
  return Array.from({ length: n }, (_, i) => ((i < m ? wl : wu) - 1) / 2)
}
function boxH(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  const iarr = 1 / (r + r + 1)
  for (let y = 0; y < h; y++) {
    const o = y * w
    const fv = src[o], lv = src[o + w - 1]
    let acc = (r + 1) * fv
    for (let j = 0; j < r; j++) acc += src[o + Math.min(j, w - 1)]
    for (let x = 0; x < w; x++) {
      const add = x + r < w ? src[o + x + r] : lv
      const sub = x - r - 1 >= 0 ? src[o + x - r - 1] : fv
      acc += add - sub
      dst[o + x] = acc * iarr
    }
  }
}
function boxV(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  const iarr = 1 / (r + r + 1)
  const acc = new Float32Array(w)
  for (let x = 0; x < w; x++) {
    let a = (r + 1) * src[x]
    for (let j = 0; j < r; j++) a += src[Math.min(j, h - 1) * w + x]
    acc[x] = a
  }
  for (let y = 0; y < h; y++) {
    const ya = y + r < h ? (y + r) * w : (h - 1) * w
    const ys = y - r - 1 >= 0 ? (y - r - 1) * w : 0
    const o = y * w
    for (let x = 0; x < w; x++) {
      acc[x] += src[ya + x] - src[ys + x]
      dst[o + x] = acc[x] * iarr
    }
  }
}
/** separable gaussian blur, clamped edges (3-pass box blur for larger sigma) */
export function blur(src: Float32Array, w: number, h: number, s: number): Float32Array {
  if (s <= 0.3) return src.slice()
  if (s > 1.8) {
    const bx = boxSizes(s, 3)
    let a = src.slice(), b = new Float32Array(src.length)
    for (const r of bx) {
      const rr = Math.max(0, Math.round(r))
      boxH(a, b, w, h, rr); boxV(b, a, w, h, rr)
    }
    return a
  }
  const { k, r } = gaussKernel(s)
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const o = y * w
    for (let x = 0; x < w; x++) {
      let a = 0
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i
        a += src[o + xx] * k[i + r]
      }
      tmp[o + x] = a
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let a = 0
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i
        a += tmp[yy * w + x] * k[i + r]
      }
      out[y * w + x] = a
    }
  return out
}
/** blur of v restricted to mask m (normalised convolution) */
export function blurMasked(v: Float32Array, m: Float32Array, w: number, h: number, s: number) {
  const vm = new Float32Array(w * h)
  for (let i = 0; i < vm.length; i++) vm[i] = v[i] * m[i]
  const a = blur(vm, w, h, s), b = blur(m, w, h, s)
  for (let i = 0; i < a.length; i++) a[i] = b[i] > 1e-3 ? a[i] / b[i] : 0
  return a
}
/** smooth a binary mask: blur then threshold at 0.5 */
export function smoothBin(m: Uint8Array, w: number, h: number, s: number, thr = 0.5) {
  const f = new Float32Array(w * h)
  for (let i = 0; i < f.length; i++) f[i] = m[i]
  const b = blur(f, w, h, s)
  const o = new Uint8Array(w * h)
  for (let i = 0; i < o.length; i++) o[i] = b[i] > thr ? 1 : 0
  return o
}

/** even-odd scanline fill of a polygon given in crop px (pixel centres) */
export function rasterPoly(pts: Pt[], w: number, h: number, out = new Uint8Array(w * h), val = 1) {
  const n = pts.length
  const xs: number[] = []
  let ya = Infinity, yb = -Infinity
  for (const p of pts) { if (p[1] < ya) ya = p[1]; if (p[1] > yb) yb = p[1] }
  for (let y = Math.max(0, Math.floor(ya) - 1); y < Math.min(h, Math.ceil(yb) + 1); y++) {
    const yc = y + 0.5
    xs.length = 0
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n]
      if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) xs.push(x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5))
      for (let x = a; x <= b; x++) out[y * w + x] = val
    }
  }
  return out
}

/** 4-connected components; returns labels (1..n) and areas */
export function components(m: Uint8Array, w: number, h: number) {
  const lab = new Int32Array(w * h)
  const areas: number[] = [0]
  const st: number[] = []
  let n = 0
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || lab[i]) continue
    n++
    let a = 0
    lab[i] = n
    st.push(i)
    while (st.length) {
      const j = st.pop()!
      a++
      const x = j % w
      if (x > 0 && m[j - 1] && !lab[j - 1]) { lab[j - 1] = n; st.push(j - 1) }
      if (x < w - 1 && m[j + 1] && !lab[j + 1]) { lab[j + 1] = n; st.push(j + 1) }
      if (j >= w && m[j - w] && !lab[j - w]) { lab[j - w] = n; st.push(j - w) }
      if (j < w * (h - 1) && m[j + w] && !lab[j + w]) { lab[j + w] = n; st.push(j + w) }
    }
    areas.push(a)
  }
  return { lab, areas, n }
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DY = [0, 1, 1, 1, 0, -1, -1, -1]
/** Moore-neighbour trace of the outer boundary of component `id` */
export function traceComp(lab: Int32Array, id: number, w: number, h: number): Pt[] {
  let start = -1
  for (let i = 0; i < lab.length; i++) if (lab[i] === id) { start = i; break }
  if (start < 0) return []
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id
  const sx = start % w, sy = (start / w) | 0
  const pts: Pt[] = [[sx, sy]]
  let x = sx, y = sy, dir = 7
  const lim = w * h * 4
  for (let step = 0; step < lim; step++) {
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

/** gaussian-smooth a closed contour and resample it every `sp` px */
export function smoothClosed(p: Pt[], sig: number, sp: number): Pt[] {
  const n = p.length
  if (n < 4) return p
  let q = p
  if (sig > 0.3) {
    const { k, r } = gaussKernel(sig)
    q = p.map((_, i) => {
      let x = 0, y = 0
      for (let j = -r; j <= r; j++) { const a = p[(((i + j) % n) + n) % n]; x += a[0] * k[j + r]; y += a[1] * k[j + r] }
      return [x, y] as Pt
    })
  }
  const d = [0]
  for (let i = 1; i <= n; i++) d.push(d[i - 1] + Math.hypot(q[i % n][0] - q[i - 1][0], q[i % n][1] - q[i - 1][1]))
  const L = d[n]
  const m = Math.max(8, Math.round(L / sp))
  const out: Pt[] = []
  let j = 0
  for (let s = 0; s < m; s++) {
    const t = (s / m) * L
    while (j < n - 1 && d[j + 1] < t) j++
    const a = q[j], b = q[(j + 1) % n], u = (t - d[j]) / Math.max(1e-6, d[j + 1] - d[j])
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u])
  }
  return out
}

function rdpOpen(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const st: [number, number][] = [[0, pts.length - 1]]
  while (st.length) {
    const [a, b] = st.pop()!
    const [ax, ay] = pts[a], [bx, by] = pts[b]
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1
    let md = 0, mi = -1
    for (let i = a + 1; i < b; i++) {
      const dd = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len
      if (dd > md) { md = dd; mi = i }
    }
    if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]) }
  }
  return pts.filter((_, i) => keep[i])
}
/** straight-edged polygon approximation of a closed contour */
export function rdpClosed(p: Pt[], eps: number): Pt[] {
  if (p.length < 6) return p
  let far = 0, fd = -1
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i } }
  const a = rdpOpen(p.slice(0, far + 1), eps), b = rdpOpen([...p.slice(far), p[0]], eps)
  const out = [...a.slice(0, -1), ...b.slice(0, -1)]
  return out.length >= 3 ? out : p
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString()
/** closed Catmull-Rom spline through points -> cubic Bezier path */
export function catmullD(p: Pt[]) {
  const n = p.length
  if (n < 3) return ''
  let d = `M${f1(p[0][0])} ${f1(p[0][1])}`
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n]
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`
  }
  return d + 'Z'
}
export function polyD(p: Pt[]) {
  return 'M' + p.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L') + 'Z'
}
export const polyArea = (p: Pt[]) => Math.abs(p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1] }, 0)) / 2

/** 1-D k-means on (sub-sampled) values, centres initialised at quantiles */
export function kmeans1d(vals: Float32Array, k: number, init: number[]) {
  // sub-sample big shapes: the band thresholds don't need every pixel
  const step = Math.max(1, Math.floor(vals.length / 2500))
  const sub = new Float32Array(Math.ceil(vals.length / step))
  for (let i = 0, j = 0; i < vals.length; i += step, j++) sub[j] = vals[i]
  const sorted = sub.sort()
  const q = (t: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(t * (sorted.length - 1))))]
  const c = init.map(q)
  const s = new Float64Array(k), n = new Float64Array(k)
  for (let it = 0; it < 10; it++) {
    s.fill(0); n.fill(0)
    // values are sorted, so cluster boundaries are midpoints between centres
    let j = 0
    for (let i = 0; i < sorted.length; i++) {
      const v = sorted[i]
      while (j < k - 1 && v > (c[j] + c[j + 1]) / 2) j++
      s[j] += v; n[j]++
    }
    for (let m = 0; m < k; m++) if (n[m]) c[m] = s[m] / n[m]
    c.sort((a, b) => a - b)
  }
  return { c, q }
}
