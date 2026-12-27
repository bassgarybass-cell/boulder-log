import test from 'node:test'
import assert from 'node:assert/strict'
import { boxMean, guidedAlpha, estimateForegroundML, cleanForeground, subtractHolds, removeWallOpenings } from '../../src/lib/cutout/matte'
import { cutoutSvg } from '../../src/lib/cutout/render'
import type { CutoutResult } from '../../src/lib/cutout/types'

test('RGB guidance keeps an equal-luminance colour edge sharper than a box blur',()=>{
 const w=64,h=40,n=w*h,rgb=new Float32Array(n*3),mask=new Float32Array(n)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,c=x<32?[.9,.12,.1]:[.10,.35,.18]
  rgb.set(c,i*3);mask[i]=x<32?1:0
 }
 const q=guidedAlpha(rgb,mask,w,h,4),b=boxMean(mask,w,h,4)
 let qe=0,be=0
 for(let i=0;i<n;i++){qe+=Math.abs(q[i]-mask[i]);be+=Math.abs(b[i]-mask[i]);assert(Number.isFinite(q[i])&&q[i]>=0&&q[i]<=1)}
 assert(qe<be*.3)
})
test('multi-level foreground estimation removes a pale-wall fringe from a red object',()=>{
 const w=64,h=64,a=new Float32Array(w*h),im=new Float32Array(w*h*3),fg=[.8,.12,.08],bg=[.82,.84,.85]
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;a[i]=Math.max(0,Math.min(1,(22-Math.hypot(x-32,y-32))/3))
  for(let c=0;c<3;c++)im[i*3+c]=a[i]*fg[c]+(1-a[i])*bg[c]
 }
 const f=estimateForegroundML(im,a,w,h)
 let before=0,after=0,n=0
 for(let i=0;i<a.length;i++)if(a[i]>.15&&a[i]<.85){
  for(let c=0;c<3;c++){before+=Math.abs(im[i*3+c]-fg[c]);after+=Math.abs(f[i*3+c]-fg[c]);n++}
 }
 assert(n>40);assert(after<before*.15,`${after} vs ${before}`)
})
test('neutral supports cannot receive route-colour chalk restoration',()=>{
 const a=new Float32Array([1,1,.5]),f=new Float32Array([.4,.4,.4,.8,.8,.8,.6,.6,.6])
 for(const kind of ['hold','volume'] as const){
  const clean=cleanForeground(f,a,kind,true,[1,.1,0])
  for(let i=0;i<a.length;i++)assert(Math.abs(clean[i*3]-clean[i*3+1])<1e-6&&Math.abs(clean[i*3]-clean[i*3+2])<1e-6)
 }
})
test('hold and support coverage have disjoint ownership; subtraction is non-mutating',()=>{
 const v=new Float32Array([1,.9,.7,1]),h=new Float32Array([0,.6,1,0]),out=subtractHolds(v,h)
 assert.deepEqual([...out],[1,0,0,1]);assert.equal(v[1],Math.fround(.9))
 for(let i=0;i<h.length;i++)assert.equal(out[i]*h[i],0)
})
test('cutout renderer uses photo images with matte effects, never redrawn hold paths',()=>{
 const result:CutoutResult={v:1,layers:[{id:'x',kind:'hold',x:1,y:2,w:10,h:20,png:'data:image/png;base64,AA==',source:'sam-crop',score:.9,coverage:.9,purity:1,area:80,mounted:[],neutral:false}],timings:{loadMs:0,encodeMs:0,decodeMs:0,matteMs:0,totalMs:0},warnings:[]}
 const svg=cutoutSvg(result,'test')
 assert(svg.includes('<image'));assert(svg.includes('SourceAlpha'));assert(!svg.includes('<path'))
})

test('ring openings matching the wall become transparent while small chalk marks survive',()=>{
 const w=100,h=100,rgb=new Float32Array(w*h*3),seed=new Uint8Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,d=Math.hypot(x-50,y-50),inside=d<35,hole=d<15,chalk=Math.hypot(x-50,y-24)<3
  seed[i]=inside?1:0;rgb.set(!inside||hole?[.7,.71,.72]:chalk?[.7,.71,.72]:[.9,.1,.1],i*3)
 }
 const out=removeWallOpenings(rgb,Float32Array.from(seed),seed,w,h)
 assert.equal(out[50*w+50],0);assert.equal(out[24*w+50],1);assert.equal(out[50*w+75],1)
})
