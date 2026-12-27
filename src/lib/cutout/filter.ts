/** Original TypeScript implementation of He et al.'s scalar guided filter.
 * ECCV 2010, https://people.csail.mit.edu/kaiming/eccv10/ . O(N) box sums;
 * no research-code dependency or neural weights. Boundary windows are clipped.
 */
export function boxMean(src: Float32Array, w: number, h: number, radius: number) {
  const stride = w + 1, integral = new Float64Array(stride * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row
    }
  }
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1)
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1)
    out[y * w + x] = (integral[y1 * stride + x1] - integral[y0 * stride + x1]
      - integral[y1 * stride + x0] + integral[y0 * stride + x0]) / ((x1 - x0) * (y1 - y0))
  }
  return out
}

export function guidedFilter(guide: Float32Array, input: Float32Array, w: number, h: number, radius = 2, epsilon = .002) {
  const mi = boxMean(guide, w, h, radius), mp = boxMean(input, w, h, radius)
  const ii = boxMean(Float32Array.from(guide, v => v * v), w, h, radius)
  const ip = boxMean(Float32Array.from(guide, (v, i) => v * input[i]), w, h, radius)
  const a = new Float32Array(input.length), b = new Float32Array(input.length)
  for (let i = 0; i < a.length; i++) {
    a[i] = (ip[i] - mi[i] * mp[i]) / (Math.max(0, ii[i] - mi[i] * mi[i]) + epsilon)
    b[i] = mp[i] - a[i] * mi[i]
  }
  const ma = boxMean(a, w, h, radius), mb = boxMean(b, w, h, radius)
  return Float32Array.from(input, (_, i) => ma[i] * guide[i] + mb[i])
}

/** Chamfer distance and nearest seed, bounded to an object crop. */
export function distanceTo(seeds: Uint8Array, w: number, h: number) {
  const distance = Float32Array.from(seeds, v => v ? 0 : 1e6)
  const nearest = Int32Array.from(seeds, (v, i) => v ? i : -1)
  const visit = (i: number, j: number, cost: number) => {
    const d = distance[j] + cost
    if (d < distance[i]) { distance[i] = d; nearest[i] = nearest[j] }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (x) visit(i, i - 1, 1)
    if (y) {
      visit(i, i - w, 1)
      if (x) visit(i, i - w - 1, Math.SQRT2)
      if (x < w - 1) visit(i, i - w + 1, Math.SQRT2)
    }
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x
    if (x < w - 1) visit(i, i + 1, 1)
    if (y < h - 1) {
      visit(i, i + w, 1)
      if (x) visit(i, i + w - 1, Math.SQRT2)
      if (x < w - 1) visit(i, i + w + 1, Math.SQRT2)
    }
  }
  return { distance, nearest }
}
