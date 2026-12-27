import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boxMean, guidedFilter, distanceTo } from '../../src/lib/cutout/filter'
import { matteShape } from '../../src/lib/cutout/matte'
import type { GeoShape } from '../../src/lib/geo/types'
import type { Pt } from '../../src/lib/types'

const rect = (x0:number,y0:number,x1:number,y1:number):Pt[] => [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]
const shape = (pts:Pt[], kind:GeoShape['kind']='vol'):GeoShape => ({id:'test',kind,contour:pts,d:'',regions:[],bolts:[],bb:[0,0,80,80]})
function scene(draw:(x:number,y:number)=>number[]) {
  const w=80,h=80,rgba=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)rgba.set([...draw(x,y),255],(y*w+x)*4)
  return {w,h,rgba}
}
const pixel=(r:NonNullable<ReturnType<typeof matteShape>>,x:number,y:number)=>Array.from(r.rgba.slice(((y-r.y)*r.w+x-r.x)*4,((y-r.y)*r.w+x-r.x)*4+4))

test('box means use clipped windows and preserve constants at image edges',()=>{
  assert.deepEqual(Array.from(boxMean(Float32Array.from([1,2,3,4]),2,2,1)),[2.5,2.5,2.5,2.5])
  const c=new Float32Array(35).fill(.3),q=guidedFilter(c,c,7,5)
  assert(q.every(v=>Math.abs(v-.3)<1e-6))
})
test('guided filtering keeps a real intensity step sharp',()=>{
  const w=40,h=10,g=Float32Array.from({length:w*h},(_,i)=>i%w<20?0:1)
  const q=guidedFilter(g,g,w,h,3,.0001)
  assert(q[19]<.002);assert(q[20]>.998)
})
test('distance transform carries valid nearest seeds without wrapping rows',()=>{
  const s=new Uint8Array(25);s[4]=1
  const d=distanceTo(s,5,5)
  assert(Math.abs(d.distance[5]-(3+Math.SQRT2))<1e-6)
  assert(d.distance[5]>4);assert(d.nearest.every(i=>i===4))
})
test('boundary refinement excludes grey wall, has antialiased pixels, and keeps bolts',()=>{
  const image=scene((x,y)=>{
    const d=Math.hypot(x-40,y-40),a=Math.max(0,Math.min(1,19.7-d))
    if(Math.hypot(x-40,y-40)<2)return [35,28,12]
    return [210,165,32].map((v,k)=>v*a+[148,148,148][k]*(1-a))
  })
  const contour=Array.from({length:64},(_,i):Pt=>[40+20*Math.cos(i*Math.PI/32),40+20*Math.sin(i*Math.PI/32)])
  const r=matteShape(image,shape(contour))!
  assert.equal(pixel(r,40,40)[3],255);assert(pixel(r,40,40)[0]<50)
  assert.equal(pixel(r,64,40)[3],0)
  assert(r.stats.edgePixels>0);assert(r.stats.retainedFraction>.8)
})
test('attached same-colour small holds and their shading survive a volume cutout',()=>{
  const image=scene((x,y)=>x>=15&&x<65&&y>=15&&y<65
    ? Math.hypot(x-32,y-30)<4?[245,201,53]:[185,145,30] : [140,140,140])
  const r=matteShape(image,shape(rect(15,15,65,65)))!
  assert.equal(pixel(r,32,30)[3],255)
  assert(pixel(r,32,30)[0]>pixel(r,42,40)[0]+40)
})
test('foreign chromatic neighbours do not survive a yellow selection',()=>{
  const image=scene((x,y)=>x>=15&&x<65&&y>=15&&y<65?(x>48?[30,65,220]:[220,175,30]):[140,140,140])
  const r=matteShape(image,shape(rect(15,15,65,65)))!
  assert.equal(pixel(r,55,40)[3],0);assert.equal(pixel(r,30,40)[3],255)
  assert(r.stats.removedForeignPixels>500)
})
test('neutral support rejects coloured holds, selected hold is composited separately',()=>{
  const image=scene((x,y)=>x>=10&&x<70&&y>=10&&y<70?(Math.hypot(x-40,y-40)<8?[20,200,45]:[80,85,89]):[150,150,150])
  const r=matteShape(image,shape(rect(10,10,70,70),'support'))!
  assert.equal(pixel(r,40,40)[3],0);assert.equal(pixel(r,20,20)[3],255)
})
test('tiny holds retain an opaque core and empty selections fail safely',()=>{
  const image=scene((x,y)=>x>=38&&x<=42&&y>=35&&y<=44?[220,175,30]:[140,140,140])
  const r=matteShape(image,shape(rect(38,35,43,45),'hold'))!
  assert.equal(pixel(r,40,40)[3],255)
  assert.equal(matteShape(image,shape([])),null)
})

test('a ring opening is transparent while tiny chalk and dark bolts survive',()=>{
  const image=scene((x,y)=>{
    const r=Math.hypot(x-40,y-40)
    if(r<9||r>26)return [165,165,165]
    if(Math.hypot(x-55,y-40)<2)return [220,220,220]
    if(Math.hypot(x-25,y-40)<2)return [20,20,20]
    return [225,35,30]
  })
  const contour=Array.from({length:80},(_,i):Pt=>[40+26*Math.cos(i*Math.PI/40),40+26*Math.sin(i*Math.PI/40)])
  const r=matteShape(image,shape(contour))!
  assert.equal(pixel(r,40,40)[3],0)
  assert.equal(pixel(r,55,40)[3],255)
  assert.equal(pixel(r,25,40)[3],255)
})

test('a coloured supporting volume retains its own material, excluding the other hold colour',()=>{
  const image=scene((x,y)=>x>=10&&x<70&&y>=10&&y<70?(Math.hypot(x-40,y-40)<8?[20,200,185]:[130,20,160]):[150,150,150])
  const r=matteShape(image,shape(rect(10,10,70,70),'support'))!
  assert.equal(pixel(r,40,40)[3],0);assert.equal(pixel(r,20,20)[3],255)
  assert(pixel(r,20,20)[2]>140)
})

test('warm neutral support faces are not mistaken for openings',()=>{
  const image=scene((x,y)=>x>=10&&x<70&&y>=10&&y<70?(x<40?[210,185,155]:[164,159,150]):[168,161,150])
  const r=matteShape(image,shape(rect(10,10,70,70),'support'))!
  assert.equal(pixel(r,25,40)[3],255);assert.equal(pixel(r,55,40)[3],255)
})
test('wall inside a recessed ring may be darker than the exterior',()=>{
  const image=scene((x,y)=>{const d=Math.hypot(x-40,y-40);return d>26?[200,200,200]:d<9?[155,155,155]:[225,35,30]})
  const contour=Array.from({length:80},(_,i):Pt=>[40+26*Math.cos(i*Math.PI/40),40+26*Math.sin(i*Math.PI/40)])
  assert.equal(pixel(matteShape(image,shape(contour))!,40,40)[3],0)
})

test('a connected opening is not left half-filled because its recess has uneven shadow',()=>{
  const image=scene((x,y)=>{const d=Math.hypot(x-40,y-40);return d>26?[200,200,200]:d<9?(x<35?[125,125,125]:[160,160,160]):[225,35,30]})
  const contour=Array.from({length:80},(_,i):Pt=>[40+26*Math.cos(i*Math.PI/40),40+26*Math.sin(i*Math.PI/40)])
  const r=matteShape(image,shape(contour))!
  assert.equal(pixel(r,40,40)[3],0);assert.equal(pixel(r,34,40)[3],0)
})
