import type { GeoInput, GeoShape } from '../geo/types'
import type { Pt } from '../types'
import { components, rasterPoly } from '../geo/raster'
import { distanceTo, guidedFilter } from './filter'
import { estimateForeground } from './foreground'
import type { CutoutLayer } from './types'

export interface RawCutout extends Omit<CutoutLayer, 'png'> { rgba: Uint8ClampedArray }
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))

/** Refine an existing colour-owned material contour, never a reconstructed
 * convex face. All distances are source pixels, bounded by image resolution.
 * No fixture names, coordinates, external models, or manual trimaps.
 */
export function matteShape(input: Pick<GeoInput, 'rgba' | 'w' | 'h'>, shape: GeoShape): RawCutout | null {
  const contour = shape.contour ?? shape.structure?.outline
  if (!contour || contour.length < 3 || contour.some(p => p.some(v => !Number.isFinite(v)))) return null
  const band = Math.max(2, Math.min(5, Math.max(input.w, input.h) / 480))
  const pad = Math.ceil(band * 3)
  const x0 = Math.max(0, Math.floor(Math.min(...contour.map(p => p[0]))) - pad)
  const y0 = Math.max(0, Math.floor(Math.min(...contour.map(p => p[1]))) - pad)
  const x1 = Math.min(input.w, Math.ceil(Math.max(...contour.map(p => p[0]))) + pad)
  const y1 = Math.min(input.h, Math.ceil(Math.max(...contour.map(p => p[1]))) + pad)
  const w = x1 - x0, h = y1 - y0, n = w * h
  if (w < 2 || h < 2) return null
  const mask = rasterPoly(contour.map(([x, y]): Pt => [x - x0, y - y0]), w, h)
  const rgba = new Uint8ClampedArray(n * 4), lum = new Float32Array(n)
  const ca = new Float32Array(n), cb = new Float32Array(n), saturation = new Float32Array(n)
  const hist = new Float32Array(36)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = ((y0 + y) * input.w + x0 + x) * 4
    const r = input.rgba[j] / 255, g = input.rgba[j + 1] / 255, b = input.rgba[j + 2] / 255
    rgba.set(input.rgba.subarray(j, j + 4), i * 4)
    lum[i] = .2126 * r + .7152 * g + .0722 * b
    ca[i] = r - (g + b) / 2; cb[i] = (g - b) * .8660254
    saturation[i] = Math.hypot(ca[i], cb[i]) / Math.max(.12, r, g, b)
    const angle = (Math.atan2(cb[i], ca[i]) + Math.PI * 2) % (Math.PI * 2)
    if (mask[i]) hist[Math.min(35, Math.floor(angle * 36 / (Math.PI * 2)))] += saturation[i]
  }
  const sourcePixels = mask.reduce((sum, v) => sum + v, 0)
  if (!sourcePixels) return null
  const histPeak = hist.indexOf(Math.max(...hist)), angle = (histPeak + .5) * Math.PI * 2 / 36
  const dirA = Math.cos(angle), dirB = Math.sin(angle)
  // A supporting volume may itself be coloured (e.g. teal holds on purple
  // volumes). Infer its own material; "support" does not mean grey pixels.
  const chromatic = saturation.reduce((sum, v, i) => sum + (mask[i] && v > .20 ? 1 : 0), 0) > sourcePixels * .35
  const foreign = new Uint8Array(n)
  let removedForeignPixels = 0
  for (let i = 0; i < n; i++) {
    const alignment = (ca[i] * dirA + cb[i] * dirB) / Math.max(.001, Math.hypot(ca[i], cb[i]))
    // Neutral supports cannot carry a chunk of another colour into the card.
    // Same-colour mounted holds remain source pixels; they are never erased.
    foreign[i] = saturation[i] > (chromatic ? .24 : .30) && (!chromatic || alignment < .72) ? 1 : 0
    if (mask[i] && foreign[i]) { mask[i] = 0; removedForeignPixels++ }
  }
  // Polygon contours have no topology for enclosed openings. Recover sizeable
  // neutral islands only when their pixels agree with the actual exterior wall.
  // Tiny chalk flecks/bolts are deliberately preserved. This remains ambiguous
  // for a dual-texture hold whose neutral material looks exactly like the wall.
  const strongMaterial = saturation.reduce((sum, v, i) => sum + (mask[i] && v > .45 ? 1 : 0), 0) > sourcePixels * .35
  if (chromatic && strongMaterial) {
    const fromMask = distanceTo(mask, w, h)
    const exterior = distanceTo(Uint8Array.from(mask, (v, i) => !v && fromMask.distance[i] >= band ? 1 : 0), w, h)
    const holes = new Uint8Array(n), agrees = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      if (!mask[i] || saturation[i] > .17 || lum[i] < .25) continue
      holes[i] = 1
      const j = exterior.nearest[i]
      if (j < 0 || saturation[j] > .20) continue
      // The wall seen through a recess can be shaded. Bright chalk is usually
      // lighter than that wall; do not treat a highlight as a missing surface.
      if (lum[i] <= lum[j] + .025 && lum[i] >= lum[j] - .25) agrees[i] = 1
    }
    const cc = components(holes, w, h)
    const minHole = Math.max(24, sourcePixels * .012)
    const boxes = Array.from({ length: cc.n + 1 }, () => [w, h, 0, 0])
    const votes = new Uint32Array(cc.n + 1)
    for (let i = 0; i < n; i++) if (cc.lab[i]) {
      votes[cc.lab[i]] += agrees[i]
      const b = boxes[cc.lab[i]], x = i % w, y = Math.floor(i / w)
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y)
    }
    for (let i = 0; i < n; i++) if (cc.lab[i] && cc.areas[cc.lab[i]] >= minHole) {
      const b = boxes[cc.lab[i]]
      if (votes[cc.lab[i]] / cc.areas[cc.lab[i]] > .45
        && cc.areas[cc.lab[i]] / ((b[2] - b[0] + 1) * (b[3] - b[1] + 1)) > .38) mask[i] = 0
    }
  }
  const inside = distanceTo(Uint8Array.from(mask, v => v ? 0 : 1), w, h)
  const outside = distanceTo(mask, w, h)
  // Thin holds must retain a core even when narrower than the ordinary trimap.
  const maxInside = inside.distance.reduce((a, b) => Math.max(a, b), 0)
  const coreWidth = Math.min(band, Math.max(1, maxInside * .45))
  const fgSeeds = Uint8Array.from(mask, (v, i) => v && inside.distance[i] >= coreWidth ? 1 : 0)
  const bgSeeds = Uint8Array.from(mask, (v, i) => !v && outside.distance[i] >= band ? 1 : 0)
  const fg = distanceTo(fgSeeds, w, h), bg = distanceTo(bgSeeds, w, h)
  const alpha = new Float32Array(n), guide = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (fgSeeds[i]) { alpha[i] = 1; guide[i] = 1; continue }
    if (outside.distance[i] > band || foreign[i]) continue
    const f = fg.nearest[i], b = bg.nearest[i]
    if (f < 0 || b < 0) { alpha[i] = mask[i]; guide[i] = mask[i]; continue }
    let dot = 0, norm = 0
    for (let k = 0; k < 3; k++) {
      const d = (rgba[f * 4 + k] - rgba[b * 4 + k]) / 255
      dot += (rgba[i * 4 + k] - rgba[b * 4 + k]) / 255 * d; norm += d * d
    }
    const spatial = clamp(.5 + (mask[i] ? inside.distance[i] - .5 : .5 - outside.distance[i]) / 1.5)
    // A locally indistinguishable wall must not grow the mask just because of
    // noise. In that case retain the prior silhouette with subpixel coverage.
    const confidence = clamp((norm - .004) / .04)
    const optical = clamp(dot / Math.max(.0001, norm))
    guide[i] = optical
    alpha[i] = spatial * (1 - confidence) + optical * confidence
  }
  const refined = guidedFilter(guide, alpha, w, h, 2, .004)
  const smoothLum = guidedFilter(lum, lum, w, h, 2, .0015)
  const coreRGB = [0, 0, 0], coreL: number[] = []
  let count = 0
  for (let i = 0; i < n; i++) if (fgSeeds[i] && (!chromatic || saturation[i] > .25)) {
    for (let k = 0; k < 3; k++) coreRGB[k] += rgba[i * 4 + k] / 255
    coreL.push(lum[i]); count++
  }
  const mean = coreRGB.map(v => v / Math.max(1, count))
  const meanL = .2126 * mean[0] + .7152 * mean[1] + .0722 * mean[2]
  coreL.sort((a, b) => a - b)
  const median = coreL[coreL.length >> 1] ?? .5
  const finalAlpha = Float32Array.from(refined, (v, i) => {
    const a = fgSeeds[i] ? 1 : outside.distance[i] > band || foreign[i] ? 0 : clamp((v - .035) / .93)
    return a < .02 ? 0 : a > .98 ? 1 : a
  })
  const foreground = estimateForeground(rgba, finalAlpha, w, h)
  let opaquePixels = 0, edgePixels = 0, area = 0
  for (let i = 0; i < n; i++) {
    const a = finalAlpha[i]
    area += a
    if (a === 1) opaquePixels++
    else if (a > 0) edgePixels++
    // Conservative cleanup: a little edge-aware texture suppression, highlight
    // compression, and chroma recovery on chalk. Real shading/bolts remain.
    const deltaL = clamp((smoothLum[i] - lum[i]) * .35 + (median - lum[i]) * .035, -.025, .025)
    const chalk = chromatic && strongMaterial ? clamp((.28 - saturation[i]) / .28) * .22 : 0
    for (let k = 0; k < 3; k++) {
      const value = rgba[i * 4 + k] / 255
      let clean = value + deltaL + chalk * (mean[k] - meanL)
      // Multilevel foreground estimation removes background spill at mixed
      // edges. Keep solid source material exact apart from the mild cleanup.
      if (a > 0 && a < 1) clean += (foreground[i * 3 + k] - value) * (1 - a)
      rgba[i * 4 + k] = a ? Math.round(clamp(clean) * 255) : 0
    }
    rgba[i * 4 + 3] = Math.round(a * 255)
  }
  return { id: shape.id, kind: shape.kind, routeColor: shape.routeColor, x: x0, y: y0, w, h, rgba,
    stats: { sourcePixels, opaquePixels, edgePixels, removedForeignPixels, retainedFraction: area / sourcePixels } }
}
