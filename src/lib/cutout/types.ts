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
  source: 'grid' | 'colour-prompt' | 'colour-fallback' | 'dark-contrast'
}
export interface Segment extends MaskProposal {
  color: ColorKey
  lab: [number, number, number]
  confidence: number
  edgeSupport?: number
  darkFraction?: number
  independent?: boolean
  materialOwner?:boolean
  volumeEvidence?:boolean
  supportMask?:Uint8Array
  children: number[]
  parent?: number
  blobIds: number[]
}
export interface AmgResult {
  proposals: MaskProposal[]
  gridPrompts: number
  extraPrompts: number
  decoderMs: number
  rawCandidates: number
}
export interface CutoutAudit {
  version: number
  gridPrompts: number
  extraPrompts: number
  rawCandidates: number
  segments: number
  selected: number[]
  supports: number[]
  fallback: number[]
  hierarchy: { id: number; color: ColorKey; parent?: number; children: number[]; source: string; score: number; stability: number; box: number[] }[]
  timing: { embeddingMs: number; ownershipMs:number; amgMs: number; assignmentMs: number; cleanupMs: number; totalMs: number }
  rejected: { id: number; source: string; color?: ColorKey; reason: string; box: number[] }[]
  refinements: { id: number; action: string; pixels?: number }[]
  warnings: string[]
}
