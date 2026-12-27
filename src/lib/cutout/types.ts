export const CUTOUT_V = 3

export interface CutoutStats {
  sourcePixels: number
  opaquePixels: number
  edgePixels: number
  removedForeignPixels: number
  retainedFraction: number
}
export interface CutoutLayer {
  id: string
  kind: 'hold' | 'vol' | 'support'
  routeColor?: boolean
  x: number
  y: number
  w: number
  h: number
  /** Self-contained PNG with straight alpha; no external URL or photo dependency. */
  png: string
  stats: CutoutStats
}
export interface CutoutRender {
  v: number
  layers: CutoutLayer[]
  timings: { geometryMs: number; matteMs: number; encodeMs: number }
  refinement?: CropRefinement
  warnings: string[]
}

export interface CropRefinement {
  ms: number
  objects: { id: string; accepted: boolean; iou: number; colourAgreement: number; boundaryRatio: number; score: number; contour: [number, number][] }[]
  error?: string
}
