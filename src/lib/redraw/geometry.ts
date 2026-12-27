import type { ColorKey } from '../colors'
import type { Hold, Pt } from '../types'
import type { Segment } from '../cutout/types'
import type { PreparedCutout } from '../cutout/pipeline'
import { routeSegments, isNeutral } from '../cutout/assign'
import { overlap, sampleMask } from '../cutout/masks'
import { volumeGeometry } from '../geo/volumes'
import { GEO_V, type GeoRoute, type GeoShape, type ToneCount } from '../geo/types'
import { polyArea, rasterPoly } from '../geo/raster'
import { holdBBox } from '../render'
import { maskContours, simplifyContour } from './contours'
import { smallHold } from './holds'
import { edgeWear } from './wear'

import { classifySurface, curvedSurface } from './surfaces'
import { insetEvidence, type Light, type FormDecision } from './form'
import type { DepthField } from '../colorfirst/types'
import type { InventoryAudit } from './inventory'

export const REDRAW_V=2
export interface DetailMask {parent:number;pts:Pt[];score:number;stability:number;source:'local-sam'}
export interface PreparedRedraw extends PreparedCutout {details:DetailMask[];detailMs:number;detailPrompts:number;detailCrops:number;depth?:DepthField;depthMs?:number;depthWarning?:string;light?:Light;inventory?:InventoryAudit}
export interface RedrawAudit {
  selected:number[];supports:number[];fallback:number[];detailMasks:number;detailPrompts:number;detailCrops:number
  objects:{id:string;segment:number;source:string;method:string;faces:number;bb:number[];form?:FormDecision;surface?:{kind:string;straight:number;residual:number};apertures?:number}[]
  background:'paper'|'charcoal';timing:{preparationMs:number;geometryMs:number;firstRouteMs:number;detailMs:number}
  light?:Light;inventory?:InventoryAudit;depthMs?:number
  warnings:string[]
}

/** Drop alternate faces and combined masks only when real instance children explain them. */
export function instanceSegments(segments:Segment[]):Segment[] {
  const same=(a:Segment,b:Segment)=>a.color===b.color||isNeutral(a.color)&&isNeutral(b.color)
  const composite=new Set(segments.filter(s=>{
    if(s.area/(s.w*s.h)>.006)return false
    const children=segments.filter(c=>c.id!==s.id&&same(c,s)&&c.area<s.area*.85&&c.area>s.area*.18&&overlap(s,c)/c.area>.75)
    return children.some((a,i)=>children.slice(i+1).some(b=>overlap(a,b)/Math.min(a.area,b.area)<.18&&(a.area+b.area)>s.area*.82))
  }).map(s=>s.id))
  return segments.filter(s=>{
    if(composite.has(s.id))return false
    const children=segments.filter(c=>c.parent===s.id&&same(c,s)&&c.area>s.area*.18)
    if(children.length>=2&&children.reduce((n,c)=>n+c.area,0)>s.area*.82)return false
    // A smaller nested alternative is a face, not an additional physical object.
    const parent=segments.find(p=>p.id===s.parent&&same(p,s))
    if(parent&&s.area>parent.area*.18) {
      const siblings=segments.filter(c=>c.parent===parent.id&&same(c,parent)&&c.area>parent.area*.18)
      if(siblings.length<2||siblings.reduce((n,c)=>n+c.area,0)<=parent.area*.82)return false
    }
    return !segments.some(p=>p.id!==s.id&&!composite.has(p.id)&&same(p,s)&&p.area>=s.area&&p.area<s.area*1.7&&
      (p.area>s.area||p.id<s.id)&&overlap(p,s)/s.area>.82)
  })
}
/** A saved selection may span multiple objects. Match its area, not just the
 * seed/box centre, so real child volumes and mounted grips stay selected. */
export function userSegments(segments:Segment[],holds:Hold[],w:number,h:number) {
  if(!segments.length)return []
  const mw=segments[0].w,mh=segments[0].h,selected=new Uint8Array(mw*mh)
  for(const hold of holds) {
    const pts:Pt[]=hold.kind==='poly'?hold.pts:Array.from({length:48},(_,i)=>{
      const a=i*Math.PI/24;return [hold.cx+Math.cos(a)*hold.rx,hold.cy+Math.sin(a)*hold.ry]
    })
    rasterPoly(pts.map(([x,y]):Pt=>[x*mw/w,y*mh/h]),mw,mh,selected)
  }
  return segments.filter(s=>{
    let hit=0
    for(let i=0;i<s.mask.length;i++)if(s.mask[i]&&selected[i])hit++
    return hit/Math.max(1,s.area)>.35
  })
}
export function redrawGeometry(prep:PreparedRedraw,color:ColorKey,key:string,holds?:Hold[],toneCount:ToneCount=3):{geo:GeoRoute;audit:RedrawAudit} {
  const start=performance.now(),{w,h}=prep,group=routeSegments(prep.segments,color)
  const selected=instanceSegments(holds?userSegments(group.selected,holds,w,h):group.selected)
  const supportSet=new Set<number>()
  for(const s of selected){let p=s.parent;while(p){const parent=prep.segments.find(v=>v.id===p);if(!parent)break;if(parent.color!==color)supportSet.add(p);p=parent.parent}}
  const supports=instanceSegments(group.supports.filter(s=>supportSet.has(s.id)))
  const objects:RedrawAudit['objects']=[],shapes:GeoShape[]=[]
  const all=instanceSegments([...supports,...selected]).sort((a,b)=>b.area/(b.w*b.h)-a.area/(a.w*a.h))
  const contours=new Map(all.map(s=>[s.id,maskContours(s,w,h)]))
  const details=prep.details.filter(d=>all.some(s=>s.id===d.parent&&s.color===color))
  const skip=new Set<number>()
  for(const s of selected)if(s.area/(s.w*s.h)<.003&&details.some(d=>{
    const b=holdBBox({kind:'poly',pts:d.pts} as Hold)
    return sampleMask(s,(b.x0+b.x1)/2,(b.y0+b.y1)/2,w,h)
  }))skip.add(s.id)
  for(const s of all) {
    if(skip.has(s.id))continue
    const support=s.color!==color
    const detectorVolume=prep.det.blobs.some(b=>s.blobIds.includes(b.id)&&b.volume&&s.area*w*h/(s.w*s.h)>b.area*.3)
    const isVolume=s.area/(s.w*s.h)>.003||support||detectorVolume
    for(const [n,pts] of (contours.get(s.id)??[]).entries()) {
      const id=`segment-${s.id}-${n}`,unit=Math.max(w/s.w,h/s.h)
      if(polyArea(pts)<2)continue
      const surface=classifySurface(pts,unit),fit=simplifyContour(pts,unit,!isVolume)
      if(!fit.points.length)continue
      let made:GeoShape[]
      let form:FormDecision|undefined
      if(isVolume&&surface.kind==='faceted') {
        const occluders=all.filter(c=>c.id!==s.id&&c.area<s.area*.16&&overlap(s,c)/c.area>.7).flatMap(c=>contours.get(c.id)??[])
        occluders.push(...details.filter(d=>d.parent===s.id).map(d=>d.pts))
        made=volumeGeometry(prep,pts,id,support?'support':'vol',!support,occluders,false,true,true,(outer,inner)=>{
          form=insetEvidence(prep,outer,inner,prep.light??{direction:[-.707,-.707],confidence:.15,samples:0},prep.depth,occluders)
          return form.form==='concave'
        },toneCount).shapes
        // A clipped shell can look polygonal at SAM resolution. Without fold
        // evidence, retain a smooth actual rim rather than an invented slab.
        if(!form&&made.every(v=>v.structure?.method==='fallback')) {
          const box=s.box,clipped=box[0]<=1||box[1]<=1||box[2]>=s.w-1||box[3]>=s.h-1
          const body=curvedSurface(prep,pts,id,unit,fit.planar&&!clipped,toneCount)
          body.kind=support?'support':'vol';made=[body]
        }
      } else {
        const body=isVolume||s.area/(s.w*s.h)>.0015?curvedSurface(prep,pts,id,unit,false,toneCount):smallHold(pts,id,unit,prep,toneCount)
        if(!isVolume)body.kind='hold'
        if(isVolume)body.kind=support?'support':'vol'
        made=[body]
      }
      for(const shape of made){shape.routeColor=!support;shape.form=form;if(!support)shape.wear=edgeWear(prep,shape);shapes.push(shape);objects.push({id:shape.id,segment:s.id,source:s.source,method:shape.structure?.method??'silhouette',faces:shape.regions.length,bb:shape.bb,form,surface:{kind:surface.kind,straight:surface.straight,residual:surface.residual},apertures:shape.apertures?.length})}
    }
  }
  for(const [i,d] of details.entries()) {
    const shape=smallHold(d.pts,`detail-${d.parent}-${i}`,1,prep,toneCount)
    shape.routeColor=true;shapes.push(shape)
    objects.push({id:shape.id,segment:d.parent,source:d.source,method:'silhouette',faces:shape.regions.length,bb:shape.bb})
  }
  // Associate authored markers only. Every untagged output remains untagged.
  for(const hold of holds??[])if(hold.role==='start'||hold.role==='top') {
    const bb=holdBBox(hold),cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2
    const nearest=shapes.filter(s=>s.routeColor).sort((a,b)=>Math.hypot((a.bb[0]+a.bb[2])/2-cx,(a.bb[1]+a.bb[3])/2-cy)-Math.hypot((b.bb[0]+b.bb[2])/2-cx,(b.bb[1]+b.bb[3])/2-cy))[0]
    if(nearest)nearest.id=hold.id
  }
  const background='paper' as const
  const geometryMs=performance.now()-start
  const audit:RedrawAudit={selected:selected.map(s=>s.id),supports:supports.map(s=>s.id),fallback:all.filter(s=>s.source==='colour-fallback').map(s=>s.id),
    detailMasks:details.length,detailPrompts:prep.detailPrompts,detailCrops:prep.detailCrops,objects,background,light:prep.light,inventory:prep.inventory,depthMs:prep.depthMs,
    timing:{preparationMs:prep.timing.preparationMs+prep.detailMs+(prep.depthMs??0),geometryMs,firstRouteMs:prep.timing.preparationMs+prep.detailMs+(prep.depthMs??0)+geometryMs,detailMs:prep.detailMs},
    warnings:[...(prep.depthWarning?[prep.depthWarning]:[]),'Containment is not proof of physical support; unresolved topology remains flat.',...(all.some(s=>s.source==='colour-fallback')?['Some selections use colour fallback masks.']:[])]}
  return {geo:{v:GEO_V,key,w,h,shapes,dots:[],dotR:0,lattice:false,ms:geometryMs,style:'redraw',wall:prep.lines,redraw:{background,audit,toneCount}},audit}
}
