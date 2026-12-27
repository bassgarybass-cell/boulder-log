export const CUTOUT_V = 1
export interface MaskPrompt {
  /** Coordinates normalized to the crop. SAM labels: 0 negative, 1 positive, 2/3 box corners. */
  points: [number, number][]
  labels: number[]
}
export interface MaskResult {
  masks: { data: Float32Array; score: number }[]
  w: number
  h: number
  validW: number
  validH: number
  encodeMs: number
  decodeMs: number
  error?: string
}
export interface CutoutLayer {
  id: string
  kind: 'hold' | 'volume'
  x: number
  y: number
  w: number
  h: number
  png: string
  source: 'sam-crop' | 'material-fallback'
  score: number
  coverage: number
  purity: number
  area: number
  mounted: string[]
  neutral: boolean
}
export interface CutoutResult {
  v: number
  layers: CutoutLayer[]
  timings: { loadMs: number; encodeMs: number; decodeMs: number; matteMs: number; totalMs: number }
  warnings: string[]
}
