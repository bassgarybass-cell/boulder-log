import type { Pt } from '../types'
import type { ColorFirstAudit, ImageEvidence, RenderStyle, ShapeEvidence } from '../colorfirst/types'

export const GEO_V = 7

/** 0 hi · 1 base · 2 mid · 3 deep */
export type Tone = 0 | 1 | 2 | 3 | 4
export type ToneCount = 3 | 4 | 5

export interface GeoShape {
  kind: 'hold' | 'vol' | 'support'
  /** hold id (route shapes) or 'sup-n' */
  id: string
  /** outline path, image px */
  d: string
  /** tonal regions (drawn in order, clipped to the outline) */
  regions: { t: Tone; d: string }[]
  /** bolt holes [x, y, r] image px */
  bolts: [number, number, number][]
  bb: [number, number, number, number]
  /** support volume that has the route colour (drawn with the route ramp) */
  routeColor?: boolean
  /** Silhouette-derived contact-shadow offset in image pixels. */
  contact?: number
  /** Observed wall-visible openings; even-odd vector clipping preserves them. */
  apertures?: Pt[][]
  wear?: string[]
  form?: import('../redraw/form').FormDecision
  evidence?: ShapeEvidence
  /** Material contour before planar approximation; used only by the optional style. */
  contour?: Pt[]
  /** Automatic volume reconstruction, also useful for geometry QA. Coordinates are image pixels. */
  structure?: { method: 'pocket' | 'apex' | 'planes' | 'fallback' | 'curved' | 'soft'; outline: Pt[]; inner?: Pt[]; floor?: Pt[]; apex?: Pt; confidence: number }
}

export interface GeoRoute {
  v: number
  key: string
  w: number
  h: number
  shapes: GeoShape[]
  /** t-nut dot grid, flat [x0,y0,x1,y1,...] image px */
  dots: number[]
  dotR: number
  lattice: boolean
  ms: number
  wall?: { lines: WallLine[]; volumes: GeoShape[]; ms: number }
  style?: RenderStyle
  cutout?: { image: string; audit: import('../cutout/types').CutoutAudit }
  redraw?: { toneCount?: ToneCount; background: 'paper' | 'charcoal'; audit: import('../redraw/geometry').RedrawAudit }
  colorFirst?: ColorFirstAudit
}
export interface WallLine { a: Pt; b: Pt; kind: 'seam' | 'floor'; confidence: number }

export interface GeoHoldIn {
  id: string
  pts: Pt[]
  vol: boolean
}
export interface GeoSupportIn {
  pts: Pt[]
  routeColor?: boolean
  /** Internal proposal: no inherited confidence in photometric pocket fitting. */
  formRecovered?: boolean
}
export interface GeoInput {
  rgba: Uint8ClampedArray
  w: number
  h: number
  holds: GeoHoldIn[]
  supports: GeoSupportIn[]
  key: string
  context?: GeoSupportIn[]
  style?: RenderStyle
  evidence?: ImageEvidence
}
