import type { Pt } from '../types'
import type { GeoShape, ToneCount } from '../geo/types'
import { catmullD, polyArea } from '../geo/raster'
import { shapeGeo } from '../geo/compute'
import { simplifyContour } from './contours'

/** Sculpted flat bands follow the actual silhouette under one top-left light.
 * Round 4 supplies broad measured bands and detected bolt holes when available;
 * low-evidence masks retain the silhouette-derived form instead of a generic disc. */
export function smallHold(pts:Pt[],id:string,unit=1,img?:{rgba:Uint8ClampedArray;w:number;h:number},toneCount?:ToneCount):GeoShape {
  const fit=simplifyContour(pts,unit,true),p=fit.points
  const bb:[number,number,number,number]=[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))]
  const cx=(bb[0]+bb[2])/2,cy=(bb[1]+bb[3])/2,rx=bb[2]-bb[0],ry=bb[3]-bb[1]
  const inset=(k:number,offset:number)=>catmullD(p.map(([x,y])=>[cx+(x-cx)*k-rx*offset,cy+(y-cy)*k-ry*offset] as Pt))
  const measured=img?shapeGeo(img,{id,kind:'hold',pts:p,allow2Bolts:false,toneCount}):null
  return {id,kind:'hold',d:fit.d,contour:pts,bb,bolts:measured?.bolts??[],regions:measured&&measured.regions.length>=2?measured.regions:[
    {t:toneCount===3?3:2,d:fit.d},{t:1,d:inset(.89,.045)},...(toneCount===5?[{t:4 as const,d:inset(.75,.065)}]:[]),{t:0,d:inset(.62,.095)},
  ],contact:Math.max(.6,Math.sqrt(polyArea(p))*.045)}
}
