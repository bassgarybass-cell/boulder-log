/** Shared by the editor and the batch audit: colour selection and guarded SAM refinement. */
import type { ColorBlob } from './colorDetect'
import type { PolyHold, Pt } from './types'
import { holdBBox } from './render'
import { polyArea } from './geo/raster'

export const blobToHold = (b: ColorBlob, suffix = ''): PolyHold => ({
  id: `b${b.id}${suffix}`, kind: 'poly', role: 'route', pts: b.pts, src: 'color',
  blobId: b.id, seed: b.seed, ...(b.volume ? { vol: true } : {}),
})

export function refinedPolygon(h: PolyHold, normalized: Pt[] | null, w: number, hgt: number): Pt[] {
  if (!normalized || normalized.length < 3) return h.pts
  const p = normalized.map(([x, y]): Pt => [x * w, y * hgt])
  const ratio = polyArea(p) / Math.max(1, polyArea(h.pts))
  const bb = holdBBox(h), pb = holdBBox({ ...h, pts: p })
  const pad = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * .35
  const inside = pb.x0 > bb.x0 - pad && pb.y0 > bb.y0 - pad && pb.x1 < bb.x1 + pad && pb.y1 < bb.y1 + pad
  const coversWidth = !h.vol || pb.x1 - pb.x0 > (bb.x1 - bb.x0) * .85
  return ratio > (h.vol ? .85 : .58) && ratio < 2.2 && inside && coversWidth ? p : h.pts
}
