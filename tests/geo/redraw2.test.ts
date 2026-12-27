import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decideForm, estimateLight, type FormVotes } from '../../src/lib/redraw/form'
import { classifySurface, curvedSurface } from '../../src/lib/redraw/surfaces'
import { rejectPatch, type PatchEvidence } from '../../src/lib/redraw/inventory'
import { artOnlySvg, THEMES } from '../../src/lib/geo/svg'
import { rasterPoly, traceComp, components } from '../../src/lib/geo/raster'
import type { Pt, Problem } from '../../src/lib/types'
import type { GeoRoute } from '../../src/lib/geo/types'
import { COLOR_INFO } from '../../src/lib/colors'
const votes:FormVotes={edge:.95,inset:.9,polarity:.8,lightConfidence:.8,depth:0,depthResolved:false}
test('concavity requires independent coherent inset and recess lighting; depth alone never creates a pocket',()=>{
 assert.equal(decideForm(votes).form,'concave')
 for(const v of [{edge:.2},{inset:.2},{polarity:0},{lightConfidence:0},{polarity:-.8,depth:1,depthResolved:true}])assert.notEqual(decideForm({...votes,...v}).form,'concave')
 assert.equal(decideForm({...votes,polarity:-.8}).form,'convex')
 // A contradictory low-resolution depth estimate cannot overturn strong image evidence.
 assert.equal(decideForm({...votes,depth:-1,depthResolved:true}).form,'concave')
})
function trace(p:Pt[],w=240,h=200){const c=components(rasterPoly(p,w,h),w,h);return traceComp(c.lab,1,w,h)}
test('surface classifier separates straight polygons from smooth oval and scooped contours',()=>{
 const square:Pt[]=[[30,30],[190,40],[185,170],[20,150]]
 assert.equal(classifySurface(trace(square)).kind,'faceted')
 const ellipse:Pt[]=Array.from({length:180},(_,i)=>[120+80*Math.cos(i*Math.PI/90),100+50*Math.sin(i*Math.PI/90)])
 assert.equal(classifySurface(trace(ellipse)).kind,'curved')
 const scoop=ellipse.map(([x,y]):Pt=>[x>120?x-35*Math.sin((y-50)/100*Math.PI):x,y])
 assert.equal(classifySurface(trace(scoop)).kind,'curved')
})
test('photo light estimate follows the actual opposing gradient and rotates with it',()=>{
 const w=240,h=200,rgba=new Uint8ClampedArray(w*h*4),p:Pt[]=[[40,40],[180,40],[180,160],[40,160]]
 for(const sign of [-1,1]) {
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const l=130+sign*x*.3;rgba.set([l,l,l,255],(y*w+x)*4)}
  const light=estimateLight({w,h,rgba},[p,p,p,p,p]);assert(light.direction[0]*sign>.9);assert(light.confidence>.8)
 }
})
const patch:PatchEvidence={purity:.8,chroma:60,stability:.95,edge:.9,fill:.65,aspect:2,fallback:false,areaFraction:.003}
test('false patch gate rejects dark carrier contamination, pale fallback and thin lettering but preserves chalked grips',()=>{
 assert(rejectPatch({...patch,purity:.24}))
 assert(rejectPatch({...patch,chroma:7,fallback:true}))
 assert(rejectPatch({...patch,aspect:12,fill:.25}))
 assert.equal(rejectPatch({...patch,purity:.55}),undefined)
 assert.equal(rejectPatch({...patch,purity:.3,areaFraction:.0002}),undefined)
})
test('curved rendering preserves an enclosed wall opening while omitting small chalk islands',()=>{
 const w=240,h=200,rgba=new Uint8ClampedArray(w*h*4)
 const ellipse:Pt[]=Array.from({length:180},(_,i)=>[120+80*Math.cos(i*Math.PI/90),100+70*Math.sin(i*Math.PI/90)])
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const outer=((x-120)/80)**2+((y-100)/70)**2<1,inner=((x-120)/42)**2+((y-100)/35)**2<1
  const chalk=(x-170)**2+(y-90)**2<16
  rgba.set(outer&&!inner&&!chalk?[210,30+Math.floor(y/10),30,255]:[150,150,150,255],(y*w+x)*4)
 }
 const shape=curvedSurface({w,h,rgba},trace(ellipse), 'ring')
 assert.equal(shape.apertures?.length,1);assert(shape.d.match(/M/g)!.length===2);assert(shape.d.includes('C'))
})
test('all redraw colours and both viewing modes enforce one paper theme even with a stored charcoal choice',()=>{
 const shape=curvedSurface({w:30,h:30,rgba:new Uint8ClampedArray(30*30*4).fill(130)},[[3,3],[26,3],[26,26],[3,26]],'test')
 const g={v:7,key:'t',w:30,h:30,shapes:[shape],dots:[],dotR:0,lattice:false,ms:0,style:'redraw',redraw:{background:'paper',audit:{}}} as unknown as GeoRoute
 for(const color of Object.keys(COLOR_INFO))for(const structural of [true,false]) {
  const svg=artOnlySvg({color,holds:[]} as Problem,g,240,320,'charcoal',{structural})
  assert(svg.includes(`fill="${THEMES.paper.bg}"`));assert(!svg.includes(THEMES.charcoal.bg));assert(!svg.includes('<image'))
 }
})

test('tone-count options change measured bands while preserving the same curved silhouette',()=>{
 const w=240,h=200,rgba=new Uint8ClampedArray(w*h*4),p:Pt[]=Array.from({length:180},(_,i)=>[120+80*Math.cos(i*Math.PI/90),100+70*Math.sin(i*Math.PI/90)])
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const L=60+100*(1-y/h);rgba.set([L,L*.4,L*.25,255],(y*w+x)*4)}
 const shapes=([3,4,5] as const).map(n=>curvedSurface({w,h,rgba},trace(p),'band',1,false,n))
 assert.equal(shapes[0].d,shapes[1].d);assert.equal(shapes[0].d,shapes[2].d)
 assert.deepEqual([...new Set(shapes[0].regions.map(r=>r.t))].sort(),[0,1,3])
 assert.deepEqual([...new Set(shapes[1].regions.map(r=>r.t))].sort(),[0,1,2,3])
 assert.deepEqual([...new Set(shapes[2].regions.map(r=>r.t))].sort(),[0,1,2,3,4])
})
