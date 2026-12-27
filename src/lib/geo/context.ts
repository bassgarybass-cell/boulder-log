import type { Detection } from '../colorClient'
import type { GeoSupportIn } from './types'
/** Significant non-route objects are context, never extra route holds. */
export function contextFromDetection(det: Detection | null, w: number, h: number): GeoSupportIn[] {
  return det ? det.blobs.filter(b => b.volume || b.area > w * h * .004).map(b => ({ pts: b.pts })) : []
}
