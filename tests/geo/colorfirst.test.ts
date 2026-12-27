import test from 'node:test'
import assert from 'node:assert/strict'
import type { Pt } from '../../src/lib/types'
import type { GeoInput, GeoRoute, GeoShape } from '../../src/lib/geo/types'
import type { DepthField, ImageEvidence } from '../../src/lib/colorfirst/types'
import { applyColorFirst, depthNeckSplit, freshAudit, prepareColorFirst } from '../../src/lib/colorfirst/geometry'
import { depthCrease, learnedSegments, localSurface, normalizedDepth } from '../../src/lib/colorfirst/fields'
import { polyD } from '../../src/lib/geo/raster'

const size=128
const field=(fn:(x:number,y:number)=>number):DepthField=>({w:size,h:size,data:Float32Array.from({length:size*size},(_,i)=>fn(i%size,Math.floor(i/size)))})
const circle=(cx:number,cy:number,r:number):Pt[]=>Array.from({length:100},(_,i)=>[cx+Math.cos(i*Math.PI/50)*r,cy+Math.sin(i*Math.PI/50)*r])
const evidence=(depth:DepthField):ImageEvidence=>({id:'synthetic',v:1,depth,backend:'wasm',warnings:[],timings:{loadMs:0,depthMs:0,linesMs:0,totalMs:0}})
const input=(depth:DepthField):GeoInput=>({rgba:new Uint8ClampedArray(size*size*4).fill(140),w:size,h:size,key:'synthetic',holds:[],supports:[],style:'colorfirst',evidence:evidence(depth)})
function route(pts:Pt[],kind:GeoShape['kind']='vol'):GeoRoute{
  return {v:7,key:'synthetic',w:size,h:size,shapes:[{id:'object',kind,d:polyD(pts),contour:pts,regions:[],bolts:[],bb:[24,24,104,104],
    structure:kind==='vol'?{method:'curved',outline:pts,confidence:.8}:undefined}],dots:[],dotR:1,lattice:false,ms:0}
}

test('a tilted flat wall is unresolved, not relief or a fold',()=>{
  const d=field((x,y)=>2+x*.002+y*.004),pts=circle(64,64,25)
  const s=localSurface(d,pts,size,size)
  assert(s.resolved)
  assert(Math.abs(s.relief)<1e-5)
  assert.equal(s.corroborated,false)
  assert(depthCrease(d,[10,64],[118,64],size,size)<1e-6)
})
test('a local dome corroborates material despite wall tilt; tiny holds remain unresolved',()=>{
  const d=field((x,y)=>2+x*.002+y*.004+.18*Math.max(0,1-((x-64)**2+(y-64)**2)/25**2))
  const s=localSurface(d,circle(64,64,25),size,size)
  assert(s.corroborated)
  assert(s.relief>.05)
  const tiny=localSurface(d,circle(20,20,1.5),size,size)
  assert.equal(tiny.resolved,false)
  const inp=input(d),g=route(circle(20,20,1.5),'hold')
  assert.equal(applyColorFirst(g,inp,freshAudit(inp)).shapes.length,1,'absence of depth cannot delete a hold')
})
test('depth shading is vector-only and independent of photographic cast shadow',()=>{
  const d=field((x,y)=>.3+.5*Math.max(0,1-((x-64)**2+(y-64)**2)/40**2))
  const a=input(d),b=input(d),g=route(circle(64,64,40))
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(x>y)for(let c=0;c<3;c++)b.rgba[(y*size+x)*4+c]=40
  const ga=applyColorFirst(g,a,freshAudit(a)),gb=applyColorFirst(g,b,freshAudit(b))
  assert.deepEqual(ga.shapes,gb.shapes)
  assert.equal(ga.shapes[0].evidence?.source,'depth-soft')
  assert(ga.shapes[0].d.includes('C'))
  assert(ga.shapes[0].regions.some(r=>r.t===0))
  assert(ga.shapes[0].regions.some(r=>r.t===2))
  assert(ga.shapes[0].regions.every(r=>r.d.includes('C')&&!/NaN|Infinity/.test(r.d)))
})
test('tiny flat prediction noise cannot generate dramatic depth regions',()=>{
  const d=field((x,y)=>1+1e-7*Math.sin(x+y)),inp=input(d)
  const output=applyColorFirst(route(circle(64,64,40)),inp,freshAudit(inp))
  assert.notEqual(output.shapes[0].evidence?.source,'depth-soft')
  assert.equal(output.shapes[0].regions.length,0)
})
test('smooth depth never splits a single dome or a broad painted connection',()=>{
  const d=field((x,y)=>1+.2*Math.max(0,1-((x-64)**2+(y-64)**2)/45**2))
  assert.equal(depthNeckSplit(circle(64,64,45),d,size,size).length,1)
  assert.equal(depthNeckSplit([[10,30],[118,30],[118,98],[10,98]],field(x=>1+.15*Math.cos(x*.12)),size,size).length,1)
})
test('material neck plus two depth bumps can separate touching objects',()=>{
  const p:Pt[]=[[10,35],[45,35],[50,60],[78,60],[83,35],[118,35],[118,93],[83,93],[78,68],[50,68],[45,93],[10,93]]
  const d=field((x,y)=>1+.2*Math.max(Math.exp(-((x-29)**2+(y-64)**2)/400),Math.exp(-((x-99)**2+(y-64)**2)/400)))
  assert.equal(depthNeckSplit(p,d,size,size).length,2)
})
test('DeepLSD field proposals retain a real line and depth distinguishes fold from paint',()=>{
  const distance=new Float32Array(size*size).fill(5),angle=new Float32Array(size*size)
  for(let x=10;x<118;x++)for(let y=63;y<=65;y++)distance[y*size+x]=Math.abs(y-64)
  const segments=learnedSegments({w:size,h:size,distance,angle})
  assert(segments.some(l=>Math.abs(l.a[1]-64)<2&&Math.abs(l.b[1]-64)<2))
  const fold=normalizedDepth(field((x,y)=>1+x*.001+Math.abs(y-64)*.006))
  assert(depthCrease(fold,[10,64],[118,64],size,size)>.003)
  const plane=normalizedDepth(field((x,y)=>1+x*.001+y*.006))
  assert(depthCrease(plane,[10,64],[118,64],size,size)<1e-5)
})
test('missing inference is explicit and preserves existing selected geometry',()=>{
  const g=route(circle(64,64,40)),inp=input(field(()=>1))
  delete inp.evidence
  const out=applyColorFirst(g,inp,freshAudit(inp))
  assert.deepEqual(out.shapes,g.shapes)
  assert(out.colorFirst?.warnings.length)
})
test('neutral support recovery requires colour contrast, relief and an uncovered chromatic hold',()=>{
  const make=(relief:boolean)=>{
    const inp=input(field((x,y)=>1+(relief&&x>=50&&x<=70&&y>=40&&y<=64?.15:0)))
    inp.holds=[{id:'red',vol:false,pts:circle(60,55,4)}]
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const inside=x>=50&&x<=70&&y>=40&&y<=64,p=(y*size+x)*4
      const rgb=(x-60)**2+(y-55)**2<16?[220,35,25]:inside?[110,112,114]:[215,215,215]
      inp.rgba.set([...rgb,255],p)
    }
    return inp
  }
  const positive=make(true),audit=freshAudit(positive)
  assert.equal(prepareColorFirst(positive,audit).supports.length,1)
  const flat=make(false)
  assert.equal(prepareColorFirst(flat,freshAudit(flat)).supports.length,0,'paint alone is insufficient')
  positive.supports=[{pts:[[48,38],[72,38],[72,66],[48,66]]}]
  const existing=freshAudit(positive)
  assert.equal(prepareColorFirst(positive,existing).supports.length,1)
  assert.equal(existing.recoveredSupports,0,'never engulf a known support with a new wall patch')
  const overlap=make(true)
  overlap.supports=[{pts:[[48,38],[54,38],[54,45],[48,45]]}]
  const partial=freshAudit(overlap)
  prepareColorFirst(overlap,partial)
  assert.equal(partial.recoveredSupports,0,'reject partial overlap even with an uncovered hold and centre')
})
