import type { ColorKey } from '../colors'
import type { Pt } from '../types'

export const CUTOUT_V = 2
export interface MaskProposal {
  id: number
  w: number
  h: number
  mask: Uint8Array
  area: number
  box: [number, number, number, number]
  point: Pt
  score: number
  stability: number
  source: 'grid' | 'colour-prompt' | 'support-prompt' | 'colour-fallback'
}
export interface Segment extends MaskProposal {
  color: ColorKey
  lab: [number, number, number]
  confidence: number
  edgeSupport?: number
  purity?: number
  complexity?: number
  children: number[]
  parent?: number
  blobIds: number[]
}
export interface AmgResult {
  proposals: MaskProposal[]
  gridPrompts: number
  extraPrompts: number
  supportPrompts: number
  decoderMs: number
  rawCandidates: number
}
export interface CutoutAudit {
  version: number
  gridPrompts: number
  extraPrompts: number
  supportPrompts: number
  rawCandidates: number
  segments: number
  selected: number[]
  supports: number[]
  fallback: number[]
  hierarchy: { id: number; color: ColorKey; parent?: number; children: number[]; source: string; score: number; stability: number; box: number[]; purity?: number; complexity?: number; edgeSupport?: number }[]
  timing: { embeddingMs: number; amgMs: number; assignmentMs: number; cleanupMs: number; totalMs: number }
  layers: { holds: number[]; volumes: number[]; filledPixels: number; darkFraction: number; background: 'charcoal' | 'paper' }
  warnings: string[]
}
