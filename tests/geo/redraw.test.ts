import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Pt, Problem } from '../../src/lib/types'
import { rasterPoly, polyArea } from '../../src/lib/geo/raster'
import { maskContours, simplifyContour } from '../../src/lib/redraw/contours'
import { userSegments } from '../../src/lib/redraw/geometry'
import type { Segment } from '../../src/lib/cutout/types'
import { bounds } from '../../src/lib/cutout/masks'
import { smallHold } from '../../src/lib/redraw/holds'
import { volumeGeometry } from '../../src/lib/geo/volumes'
import { artOnlySvg } from '../../src/lib/geo/svg'
import { GEO_V, type GeoRoute } from '../../src/lib/geo/types'

const oval:Pt[]=Array.from({length:120},(_,i)=>{const a=i*Math.PI/60;return [82+61*Math.cos(a),74+29*Math.sin(a)]})
function trace(p:Pt[]) {return maskContours({mask:rasterPoly(p,180,150),w:180,h:150})[0]}
test('TLS recovers straight polygon rims from raster stairs without inflating the shape',()=>{
 const p:Pt[]=[[22,18],[152,39],[136,124],[36,116]]
 const fit=simplifyContour(trace(p))
 assert(fit.planar);assert.equal(fit.points.length,4)
 for(const v of p)assert(Math.min(...fit.points.map(q=>Math.hypot(v[0]-q[0],v[1]-q[1])))<2)
 assert(Math.abs(polyArea(fit.points)/polyArea(p)-1)<.025)
 assert(!fit.d.includes('C'))
})
test('rounded and concave silhouettes keep curvature and their non-circular proportions',()=>{
 for(const p of [oval,oval.map(([x,y])=>[x>82?x-25*Math.sin((y-45)/58*Math.PI):x,y] as Pt)]){
  const raw=trace(p),fit=simplifyContour(raw,1,true)
  assert(!fit.planar);assert(fit.d.includes('C'));assert(fit.points.length<raw.length/2)
  assert(Math.abs(polyArea(fit.points)/polyArea(raw)-1)<.06)
  const xs=fit.points.map(v=>v[0]),ys=fit.points.map(v=>v[1]);assert((Math.max(...xs)-Math.min(...xs))/(Math.max(...ys)-Math.min(...ys))>1.5)
 }
})
test('small grips retain their mask silhouette and use a consistent lit crown and contact shadow',()=>{
 const p:Pt[]=[[20,25],[66,18],[112,30],[123,45],[80,61],[58,47],[22,50]]
 const hold=smallHold(trace(p),'real-outline')
 assert(hold.d.includes('C'));assert(hold.contact!>0)
 assert((hold.bb[2]-hold.bb[0])/(hold.bb[3]-hold.bb[1])>2)
 assert.deepEqual(hold.regions.map(r=>r.t),[2,1,0])
 // Translation preserves the exact shape and lighting geometry.
 const moved=smallHold(trace(p).map(([x,y])=>[x+37,y+19]),'moved')
 assert(Math.abs(moved.contact!-hold.contact!)<1e-9)
 assert(Math.abs(moved.bb[0]-hold.bb[0]-37)<.001)
 const g:GeoRoute={v:GEO_V,key:'test',w:180,h:150,shapes:[hold],dots:[],dotR:0,lattice:false,ms:0,style:'redraw',redraw:{background:'charcoal',audit:{} as any}}
 const p0={color:'yellow',holds:[],rectified:true} as unknown as Problem
 for(const structural of [false,true]) {
  const svg=artOnlySvg(p0,g,720,900,'charcoal',{frame:true,structural,markers:true})
  assert(!svg.includes('<image'));assert(!svg.includes('>起<'));assert(!svg.includes('>顶<'))
  assert(!svg.includes('width="180" height="150" fill="none"'))
  assert(svg.includes('fill-opacity=".36"'))
 }
})
test('unsupported shadow boundaries never trigger the old arbitrary planar split in redraw',()=>{
 const w=180,h=150,pts:Pt[]=[[20,20],[158,25],[150,126],[24,120]],rgba=new Uint8ClampedArray(w*h*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const v=100+60/(1+Math.exp((x+y-150)/8));rgba.set([v,v,v,255],(y*w+x)*4)
 }
 const {shapes}=volumeGeometry({rgba,w,h},pts,'shadow','support',false,[],false,true,true)
 assert.equal(shapes.length,1);assert.equal(shapes[0].regions.length,1);assert.equal(shapes[0].structure?.method,'fallback')
})

test('one saved selection spanning two volumes selects both children, not just the centre mask',()=>{
 const w=180,h=150,make=(id:number,x:number):Segment=>{
  const mask=rasterPoly([[x,40],[x+45,40],[x+45,100],[x,100]],w,h)
  return {id,mask,w,h,...bounds(mask,w,h),point:[.5,.5],color:'yellow',lab:[70,0,60],score:1,stability:1,source:'grid',confidence:1,children:[],blobIds:[]}
 }
 const segments=[make(1,15),make(2,95),make(3,5)]
 const holds=[{kind:'poly' as const,id:'union',role:'route' as const,pts:[[12,35],[145,35],[145,105],[12,105]] as Pt[]}]
 assert.deepEqual(userSegments(segments.slice(0,2),holds,w,h).map(s=>s.id),[1,2])
 const left=[{kind:'ellipse' as const,id:'left',role:'route' as const,cx:37,cy:70,rx:28,ry:35}]
 assert.deepEqual(userSegments(segments.slice(0,2),left,w,h).map(s=>s.id),[1])
 assert.deepEqual(userSegments(segments,[],w,h),[])
})
