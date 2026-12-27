import type { Pt } from '../types'
import { rasterPoly } from '../geo/raster'
import { distanceTo } from './filter'

/** Scale-invariant boundary complexity; a crop mask must not add a ragged rim. */
export function contourRoughness(points: Pt[]) {
  let perimeter = 0, twiceArea = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    perimeter += Math.hypot(a[0] - b[0], a[1] - b[1])
    twiceArea += a[0] * b[1] - b[0] * a[1]
  }
  return perimeter / Math.sqrt(Math.max(1e-6, Math.abs(twiceArea / 2)))
}

/** Geometry is inferred uniformly from each proposal, never fixture coordinates. */
export function cropPrompt(contour: Pt[], width: number, height: number) {
  const xs = contour.map(p => p[0]), ys = contour.map(p => p[1])
  const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys)
  const pad = Math.max(5, Math.max(right - left, bottom - top) * .3)
  const x = Math.max(0, Math.floor(left - pad)), y = Math.max(0, Math.floor(top - pad))
  const w = Math.min(width, Math.ceil(right + pad)) - x, h = Math.min(height, Math.ceil(bottom + pad)) - y
  const local = contour.map(([a, b]): Pt => [(a - x) / w, (b - y) / h])
  const prior = rasterPoly(local.map(([a, b]): Pt => [a * 96, b * 96]), 96, 96)
  const distance = distanceTo(Uint8Array.from(prior, v => v ? 0 : 1), 96, 96).distance
  let seed = 0
  for (let i = 1; i < distance.length; i++) if (distance[i] > distance[seed]) seed = i
  return { x, y, w, h, prior, seed: [((seed % 96) + .5) / 96, (Math.floor(seed / 96) + .5) / 96] as Pt,
    box: [[(left - x) / w, (top - y) / h], [(right - x) / w, (bottom - y) / h]] as Pt[] }
}

/** Bidirectional overlap plus dominant-material colour agreement. */
export function cropAgreement(prior: Uint8Array, candidate: Uint8Array, rgba: Uint8ClampedArray) {
  let union = 0, overlap = 0, colour = 0, compatible = 0, count = 0, candidateCount = 0, priorMaterial = 0
  let ra = 0, rb = 0
  for (let i = 0; i < prior.length; i++) if (prior[i]) {
    const r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255
    ra += r - (g + b) / 2; rb += (g - b) * .8660254; count++
  }
  const length = Math.hypot(ra, rb), chromatic = length / Math.max(1, count) > .1
  for (let i = 0; i < prior.length; i++) {
    if (prior[i] || candidate[i]) union++
    if (prior[i] && candidate[i]) overlap++
    const r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255
    const a = r - (g + b) / 2, bb = (g - b) * .8660254, strength = Math.hypot(a, bb)
    const material = strength > .12 && (!chromatic || (a * ra + bb * rb) / Math.max(.001, strength * length) > .72)
    if (prior[i] && material) priorMaterial++
    if (!candidate[i]) continue
    candidateCount++
    if (strength > .12) { colour++; if (material) compatible++ }
  }
  // Neutral wall growth is also contamination, even without a foreign hue.
  const purityRatio = chromatic ? (compatible / Math.max(1, candidateCount)) / Math.max(.01, priorMaterial / Math.max(1, count)) : 1
  return { iou: overlap / Math.max(1, union), colourAgreement: Math.min(1, purityRatio, colour ? compatible / colour : 1) }
}
