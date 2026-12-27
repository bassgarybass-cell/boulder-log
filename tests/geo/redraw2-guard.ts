import assert from 'node:assert/strict'
import type { GeoRoute } from '../../src/lib/geo/types'
import { polyArea, rasterPoly } from '../../src/lib/geo/raster'

/** Independent baseline invariants; no fixture coordinates enter production. */
export function yellowGuard(geo:GeoRoute,previous:GeoRoute) {
 const volumes=geo.shapes.filter(s=>s.kind==='vol'),old=previous.shapes.filter(s=>s.kind==='vol')
 assert.equal(volumes.length,2,'two separate yellow volumes')
 const volumeChecks=volumes.map(s=>{
  assert.equal(s.structure?.method,'pocket');assert.equal(s.structure.outline.length,6);assert.equal(s.structure.inner?.length,6);assert.equal(s.structure.floor?.length,6)
  assert(!/[CQ]/.test(s.d),'straight outer edges');assert.equal(s.regions.length,13,'six outer + six inner + one floor')
  assert.equal(s.form?.form,'concave');assert(s.form.confidence>.30)
  const baseline=old.find(o=>o.id===s.id)!;assert(baseline)
  const drift=Math.max(...s.structure.outline.map((p,i)=>Math.hypot(p[0]-baseline.structure!.outline[i][0],p[1]-baseline.structure!.outline[i][1])))
  assert(drift<2,'preserve TLS rims')
  return {id:s.id,outerEdges:6,innerEdges:6,faces:s.regions.length,maxVertexDrift:drift,confidence:s.form.confidence}
 })
 const support=geo.shapes.find(s=>s.kind==='support')!,prevSupport=previous.shapes.find(s=>s.kind==='support')!
 assert.equal(support.structure?.method,'apex');assert.equal(support.regions.length,5)
 const joint=support.structure.apex!;assert(Math.hypot(joint[0]-prevSupport.structure!.apex![0],joint[1]-prevSupport.structure!.apex![1])<2)
 for(const region of support.regions) {
  const points=[...region.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]])
  assert.equal(points.length,3);assert(points.some(p=>Math.hypot(p[0]-joint[0],p[1]-joint[1])<.15))
 }
 const grips=geo.shapes.filter(s=>s.id.startsWith('detail-'));assert.equal(grips.length,4)
 assert.equal(new Set(grips.map(s=>s.id.split('-')[1])).size,2)
 const gripChecks=grips.map(s=>{
  const baseline=previous.shapes.find(v=>v.id===s.id)!;assert(baseline)
  assert(s.contour!.length>=8);assert(s.d.includes('C'));assert(s.contact!>0);assert(s.regions.length>=2)
  const a=rasterPoly(s.contour!,geo.w,geo.h),b=rasterPoly(baseline.contour!,geo.w,geo.h)
  let union=0,hit=0;for(let i=0;i<a.length;i++){if(a[i]||b[i])union++;if(a[i]&&b[i])hit++}
  const iou=hit/union;assert(iou>.97);assert(Math.abs(polyArea(s.contour!)/polyArea(baseline.contour!)-1)<.03)
  return {id:s.id,maskIoU:iou,contourPoints:s.contour!.length,contact:s.contact,tones:[...new Set(s.regions.map(r=>r.t))]}
 })
 return {passed:true,volumes:volumeChecks,greyBase:{faces:5,sharedApex:joint},grips:gripChecks}
}
