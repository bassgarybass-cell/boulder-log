import type { Pt } from '../types'
import type { MaskProposal } from '../cutout/types'
import { components, traceComp, polyArea, rdpClosed, smoothClosed, polyD, catmullD } from '../geo/raster'
import { outline, curvedOutline } from '../geo/volumes'

export interface Silhouette { points: Pt[]; d: string; planar: boolean; areaRatio: number }

/** Trace actual connected masks. No convex union, image-colour tightening or hole fill. */
export function maskContours(s: Pick<MaskProposal,'mask'|'w'|'h'>, w=s.w, h=s.h): Pt[][] {
  const cc=components(s.mask,s.w,s.h),result:Pt[][]=[]
  for(let id=1;id<=cc.n;id++)if(cc.areas[id]>=Math.max(2,Math.max(...cc.areas)*.015)) {
    const raw=traceComp(cc.lab,id,s.w,s.h)
    if(raw.length>=3)result.push(raw.map(([x,y])=>[(x+.5)*w/s.w,(y+.5)*h/s.h]))
  }
  return result
}

/** TLS for supported straight rims, bounded smooth curves for organic silhouettes. */
export function simplifyContour(raw: Pt[], unit=1, organic=false): Silhouette {
  if(raw.length<3||polyArea(raw)<1)return {points:[],d:'',planar:false,areaRatio:0}
  const area=polyArea(raw),size=Math.sqrt(area)
  const polygon=outline(raw),ratio=polyArea(polygon)/area
  const planar=!organic&&!curvedOutline(raw)&&polygon.length>=3&&polygon.length<=9&&ratio>.89&&ratio<1.13
  if(planar)return {points:polygon,d:polyD(polygon),planar:true,areaRatio:ratio}
  const points=smoothClosed(raw,Math.max(.9,size/unit*.04),Math.max(unit*1.25,size*.06))
  // Preserve concavities and elongated grips. No ellipse/circle substitution.
  const sm=rdpClosed(points,Math.max(unit*.55,size*.006))
  const good=sm.length>=5&&polyArea(sm)/area>.83&&polyArea(sm)/area<1.12?sm:points
  return {points:good,d:catmullD(good),planar:false,areaRatio:polyArea(good)/area}
}
