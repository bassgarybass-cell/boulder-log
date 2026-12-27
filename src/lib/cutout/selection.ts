import type { Hold } from '../types'
import { holdBBox } from '../render'
import { sampleMask } from './masks'
import type { Segment } from './types'

function selectedByUser(s:Segment,holds:Hold[],w:number,h:number) {
  return holds.some(hold=>{
    if(hold.kind==='poly'&&hold.seed&&sampleMask(s,...hold.seed,w,h))return true
    const bb=holdBBox(hold),cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2
    return sampleMask(s,cx,cy,w,h)&&s.area*w*h/(s.w*s.h)<(bb.x1-bb.x0)*(bb.y1-bb.y0)*3
  })
}

/** Colour selections may gain newly discovered small holds absent from the
 * palette. An omitted known blob stays omitted; explicitly drawn/manual subsets
 * stay manual. An empty selection never silently becomes a full route. */
export function selectCutoutSegments(segments:Segment[],holds:Hold[]|undefined,w:number,h:number) {
  if(!holds)return segments
  const automatic=holds.length>0&&holds.every(h=>h.kind==='poly'&&h.src==='color')
  return segments.filter(s=>selectedByUser(s,holds,w,h)||automatic&&s.materialOwner===false)
}
