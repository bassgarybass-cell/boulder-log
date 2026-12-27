import type { Pt } from '../types'

export const COLORFIRST_V = 1
export type RenderStyle = 'round4' | 'colorfirst' | 'cutout' | 'redraw'
/** Relative inverse depth, larger = closer. Not metric or calibrated normals. */
export interface DepthField { w: number; h: number; data: Float32Array }
export interface LineField { w: number; h: number; distance: Float32Array; angle: Float32Array }
export interface ImageEvidence {
  id: string
  v: number
  depth: DepthField
  lines?: LineField
  timings: { loadMs: number; depthMs: number; linesMs: number; totalMs: number }
  backend: 'webgpu' | 'wasm'
  warnings: string[]
}
export interface ShapeEvidence {
  source: 'round4-pocket' | 'round4-apex' | 'round4-lines' | 'depth-soft' | 'photo-fallback' | 'flat-uncertain'
  confirmation: 'corroborated' | 'unresolved'
  relief: number
  noise: number
  lineAgreement: number
  /** Uncalibrated slope spread; useful diagnostics, never an accuracy score. */
  depthRange: number
}
export interface ColorFirstAudit {
  evidenceId?: string
  backend?: string
  warnings: string[]
  recoveredPixels: number
  splits: number
  recoveredSupports: number
  rejected: { id: string; reason: string }[]
  structureSource: 'deeplsd-depth' | 'none'
}
export interface Segment { a: Pt; b: Pt; confidence: number }
