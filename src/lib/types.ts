import type { ColorKey } from './colors'
import type { GeoRoute, GeoSupportIn } from './geo/types'
import type { RenderStyle } from './colorfirst/types'

/** 'route' = plain hold of the route (default). start/top matter; hand/foot are optional extras. */
export type Role = 'route' | 'start' | 'hand' | 'foot' | 'top'
export type Status = 'want' | 'project' | 'sent'

export type Pt = [number, number]

export interface PolyHold {
  id: string
  kind: 'poly'
  role: Role
  /** polygon in corrected-image pixel coords */
  pts: Pt[]
  src?: 'color' | 'sam'
  blobId?: number
  seed?: Pt
  refined?: boolean
  /** a volume (big shape) selected as part of the route */
  vol?: boolean
}
export interface EllipseHold {
  id: string
  kind: 'ellipse'
  role: Role
  cx: number
  cy: number
  rx: number
  ry: number
}
export type Hold = PolyHold | EllipseHold

export interface Problem {
  id: string
  createdAt: number
  updatedAt: number
  /** YYYY-MM-DD local */
  date: string
  name: string
  grade: string
  angle: number
  gym: string
  status: Status
  attempts: number
  notes: string
  video: string
  photo: Blob
  imgW: number
  imgH: number
  holds: Hold[]
  thumb?: Blob
  /** route colour (gym standard: one route = one hold colour) */
  color?: ColorKey
  /** vector route geometry (cache, recomputed when holds change) */
  geo?: GeoRoute
  /** non-route volumes that carry route holds (drawn neutral grey) */
  supports?: GeoSupportIn[]
  /** Other detected volumes, used only as line-work in the original-angle view. */
  context?: GeoSupportIn[]
  /** photo was perspective-corrected (image border = wall edges) */
  rectified?: boolean
  /** manual share background; auto by route colour when unset */
  bg?: 'charcoal' | 'paper'
  renderStyle?: RenderStyle
  redrawTones?: import('./geo/types').ToneCount
}

export const ROLE_COLOR: Record<Role, string> = {
  route: '#ffffff',
  start: '#34d399',
  hand: '#60a5fa',
  foot: '#facc15',
  top: '#f87171',
}
export const ROLE_LABEL: Record<Role, string> = {
  route: '线路点',
  start: '起步',
  hand: '手点',
  foot: '脚点',
  top: '顶',
}
/** tiny tag drawn on the image (hand holds stay unlabeled to keep it clean) */
export const ROLE_TAG: Record<Role, string> = {
  route: '',
  start: '起',
  hand: '手',
  foot: '脚',
  top: '顶',
}
export const STATUS_LABEL: Record<Status, string> = {
  want: '想爬',
  project: '在磨',
  sent: '已完攀',
}
export const STATUS_COLOR: Record<Status, string> = {
  want: '#94a3b8',
  project: '#fbbf24',
  sent: '#34d399',
}
export const GRADES = ['VB', 'V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10', 'V11', 'V12', 'V13']
export const ANGLE_PRESETS = [0, 15, 30, 45, 60]
