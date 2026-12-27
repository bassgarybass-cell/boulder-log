import test from 'node:test'
import assert from 'node:assert/strict'
import { guidedAlpha, estimateForeground, cleanPixels } from '../src/lib/cutout/cleanup'
import { bounds, fillHoles, suppress, connectedObject } from '../src/lib/cutout/masks'
import { routeSegments } from '../src/lib/cutout/assign'
import type { MaskProposal, Segment } from '../src/lib/cutout/types'

const proposal=(id:number,x:number,y:number,size:number):MaskProposal=>{
  const w=32,h=32,mask=new Uint8Array(w*h)
  for(let j=y;j<y+size;j++)for(let i=x;i<x+size;i++)mask[j*w+i]=1
  return {id,w,h,mask,...bounds(mask,w,h),point:[.5,.5],score:.95,stability:.98,source:'grid'}
}
test('NMS suppresses duplicate masks but retains a tiny hold inside its volume',()=>{
  const volume=proposal(1,2,2,24),duplicate={...volume,id:2,score:.8},hold=proposal(3,10,10,3)
  assert.deepEqual(suppress([duplicate,hold,volume]).map(p=>p.id).sort(),[1,3])
})
test('containment hole fill does not close an opening to background',()=>{
  const p=proposal(1,3,3,20);p.mask[10*32+10]=0
  assert.equal(fillHoles(p.mask,32,32)[10*32+10],1)
  for(let x=0;x<11;x++)p.mask[10*32+x]=0
  assert.equal(fillHoles(p.mask,32,32)[10*32+10],0)
})
test('a neutral support is included only for a route it carries',()=>{
  const base={lab:[40,0,0],confidence:.9,blobIds:[]} as const
  const v={...proposal(1,2,2,24),...base,lab:[40,0,0],color:'grey',children:[2]} as Segment
  const h={...proposal(2,10,10,3),...base,lab:[60,10,60],color:'yellow',children:[],parent:1} as Segment
  assert.deepEqual(routeSegments([v,h],'yellow').supports.map(p=>p.id),[1])
  assert.deepEqual(routeSegments([v,h],'blue').supports,[])
})
test('guided alpha is finite, bounded, soft at edges, and opaque in the interior',()=>{
  const w=48,h=48,mask=new Float32Array(w*h),rgba=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,inside=x>12&&x<36&&y>12&&y<36;mask[i]=inside?1:0
    rgba.set(inside?[210,160,30,255]:[130,135,140,255],i*4)
  }
  const a=guidedAlpha(rgba,mask,w,h)
  assert(a.every(v=>Number.isFinite(v)&&v>=0&&v<=1));assert.equal(a[24*w+24],1);assert.equal(a[0],0)
  assert(a.some(v=>v>0&&v<1))
})
test('foreground estimation removes known grey-wall contamination from yellow edge pixels',()=>{
  const w=64,h=32,rgba=new Uint8ClampedArray(w*h*4),alpha=new Float32Array(w*h)
  const F=[.85,.65,.1],B=[.45,.50,.55]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,a=Math.max(0,Math.min(1,(x-20)/12));alpha[i]=a
    for(let c=0;c<3;c++)rgba[i*4+c]=Math.round(255*(a*F[c]+(1-a)*B[c]))
    rgba[i*4+3]=255
  }
  const f=estimateForeground(rgba,alpha,w,h)
  let before=0,after=0
  for(let i=0;i<alpha.length;i++)if(alpha[i]>.2&&alpha[i]<.8)for(let c=0;c<3;c++) {
    before+=Math.abs(rgba[i*4+c]/255-F[c]);after+=Math.abs(f[i*3+c]-F[c])
  }
  assert(after<before*.3,`foreground error ${after} vs contaminated ${before}`)
})
test('neutral materials bypass chalk recolouring; opaque texture remains',()=>{
  const rgba=new Uint8ClampedArray([190,190,190,255,120,120,120,255]),a=new Float32Array([1,1])
  const out=cleanPixels(rgba,a,2,1,[1,.8,0],new Uint8Array([1,1]))
  assert.equal(out[0],out[1]);assert.equal(out[1],out[2]);assert(out[0]>out[4]);assert.equal(out[3],255)
})

test('a point proposal cannot leak a disconnected neighbouring coloured object',()=>{
  const a=proposal(1,2,2,4),b=proposal(2,20,20,8)
  const union=Uint8Array.from(a.mask,(v,i)=>v||b.mask[i]?1:0)
  const result=connectedObject(union,32,32,3,3)
  assert.deepEqual(result,a.mask)
})
