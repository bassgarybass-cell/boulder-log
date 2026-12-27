import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estimateForeground } from '../../src/lib/cutout/foreground'
import { cropPrompt, cropAgreement, contourRoughness } from '../../src/lib/cutout/crop'
import { rasterPoly } from '../../src/lib/geo/raster'

test('multilevel foreground estimation removes known wall spill from mixed edges', () => {
  const w=48,h=12,rgba=new Uint8ClampedArray(w*h*4),alpha=new Float32Array(w*h)
  let contaminated=0,recovered=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,a=Math.max(0,Math.min(1,(x-10)/22));alpha[i]=a
    for(let c=0;c<3;c++)rgba[i*4+c]=Math.round(255*(a*[.8,.15,.08][c]+(1-a)*.7))
    rgba[i*4+3]=255
  }
  const f=estimateForeground(rgba,alpha,w,h)
  for(let i=0;i<alpha.length;i++)if(alpha[i]>.1&&alpha[i]<.9)for(let c=0;c<3;c++){
    contaminated+=Math.abs(rgba[i*4+c]/255-[.8,.15,.08][c]);recovered+=Math.abs(f[i*3+c]-[.8,.15,.08][c])
  }
  assert(recovered<contaminated*.25,`${recovered} vs ${contaminated}`)
})
test('foreground solver stays finite without a foreground or background seed', () => {
  for(const a of [0,1])assert(estimateForeground(new Uint8ClampedArray(16).fill(128),new Float32Array(4).fill(a),2,2).every(Number.isFinite))
})
test('crop prompt stays in image and puts its positive seed inside a concave proposal', () => {
  const p=cropPrompt([[0,0],[30,0],[30,8],[8,8],[8,30],[0,30]],50,50)
  assert(p.x>=0&&p.y>=0&&p.x+p.w<=50&&p.y+p.h<=50)
  assert(p.prior[Math.floor(p.seed[1]*96)*96+Math.floor(p.seed[0]*96)])
})
test('colour agreement rejects a SAM crop that includes an adjacent incompatible hold', () => {
  const prior=rasterPoly([[0,0],[4,0],[4,8],[0,8]],8,8),candidate=new Uint8Array(64).fill(1),rgba=new Uint8ClampedArray(256)
  for(let i=0;i<64;i++){rgba[i*4]=prior[i]?240:10;rgba[i*4+2]=prior[i]?10:240}
  const result=cropAgreement(prior,candidate,rgba)
  assert.equal(result.iou,.5);assert(result.colourAgreement<.8)
})
test('colour agreement rejects neutral wall growth around a saturated hold', () => {
  const prior=rasterPoly([[0,0],[4,0],[4,8],[0,8]],8,8),rgba=new Uint8ClampedArray(256)
  for(let i=0;i<64;i++){rgba[i*4]=prior[i]?240:150;rgba[i*4+1]=prior[i]?180:150;rgba[i*4+2]=prior[i]?10:150}
  assert(cropAgreement(prior,new Uint8Array(64).fill(1),rgba).colourAgreement<.9)
})

test('boundary complexity detects ragged crop masks independent of scale', () => {
  const ring=(rough:boolean)=>Array.from({length:64},(_,i):[number,number]=>{const r=10*(rough&&i%2?1.2:1),a=i*Math.PI/32;return [r*Math.cos(a),r*Math.sin(a)]})
  const smooth=ring(false),jagged=ring(true)
  assert(contourRoughness(jagged)/contourRoughness(smooth)>1.15)
  assert(Math.abs(contourRoughness(smooth.map(([x,y])=>[x*4,y*4]))-contourRoughness(smooth))<1e-6)
})
