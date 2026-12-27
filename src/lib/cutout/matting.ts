import { components } from '../geo/raster'
import { guidedAlpha } from './cleanup'

const clamp=(v:number)=>Math.max(0,Math.min(1,v))
/** Two-pass chamfer distance with nearest-seed propagation. Linear space/time. */
function nearest(seeds:Uint8Array,w:number,h:number) {
  const dist=Float32Array.from(seeds,v=>v?0:1e6),index=Int32Array.from(seeds,(v,i)=>v?i:-1)
  const update=(i:number,j:number,cost:number)=>{if(dist[j]+cost<dist[i]){dist[i]=dist[j]+cost;index[i]=index[j]}}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x
    if(x)update(i,i-1,1)
    if(y){update(i,i-w,1);if(x)update(i,i-w-1,Math.SQRT2);if(x+1<w)update(i,i-w+1,Math.SQRT2)}
  }
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--) {
    const i=y*w+x
    if(x+1<w)update(i,i+1,1)
    if(y+1<h){update(i,i+w,1);if(x)update(i,i+w-1,Math.SQRT2);if(x+1<w)update(i,i+w+1,Math.SQRT2)}
  }
  return {dist,index}
}

/** Trimap with component-sized erosion, local F/B colour projection, then local
 * foreground unmixing. Every component gets its own core, including tiny holds.
 * No global colour pyramid can transfer a neighbouring hold's colour to an edge. */
export function refineMatte(rgba:Uint8ClampedArray,rough:Float32Array,w:number,h:number,r=4,preferredCore?:Uint8Array) {
  const binary=Uint8Array.from(rough,v=>v>=.5?1:0),outside=Uint8Array.from(binary,v=>v?0:1)
  const insideDistance=nearest(outside,w,h).dist,outsideDistance=nearest(binary,w,h).dist
  const cc=components(binary,w,h),maximum=new Float32Array(cc.n+1)
  for(let i=0;i<binary.length;i++)if(binary[i])maximum[cc.lab[i]]=Math.max(maximum[cc.lab[i]],insideDistance[i])
  const fg=Uint8Array.from(binary,(v,i)=>v&&insideDistance[i]>=Math.min(r,Math.max(1,maximum[cc.lab[i]]*.6))?1:0)
  if(preferredCore) {
    const available=new Uint8Array(cc.n+1)
    for(let i=0;i<fg.length;i++)if(fg[i]&&preferredCore[i])available[cc.lab[i]]=1
    for(let i=0;i<fg.length;i++)if(fg[i]&&available[cc.lab[i]]&&!preferredCore[i])fg[i]=0
  }
  const bg=Uint8Array.from(binary,(v,i)=>!v&&outsideDistance[i]>=r?1:0)
  const nf=nearest(fg,w,h),nb=nearest(bg,w,h)
  const guided=guidedAlpha(rgba,rough,w,h,Math.max(2,Math.round(r/2)))
  const alpha=new Float32Array(binary.length),foreground=new Float32Array(binary.length*3)
  for(let i=0;i<binary.length;i++) {
    if(!binary[i]&&outsideDistance[i]>r)continue
    const f=nf.index[i],b=nb.index[i]
    if(f<0||b<0) {alpha[i]=binary[i];for(let c=0;c<3;c++)foreground[i*3+c]=rgba[i*4+c]/255;continue}
    const unknown=insideDistance[i]<r||!binary[i]
    let a=1,den=0,num=0
    for(let c=0;c<3;c++) {
      const F=rgba[f*4+c]/255,B=rgba[b*4+c]/255,I=rgba[i*4+c]/255
      den+=(F-B)**2;num+=(I-B)*(F-B)
    }
    if(unknown) {
      const projection=clamp((num/Math.max(.0001,den)-.025)/.95)
      // In low contrast areas trust the guided silhouette, not noisy division.
      const confidence=clamp((den-.003)/.025)
      a=clamp(guided[i]*(1-confidence)+projection*confidence)
      if(preferredCore) {
        let residual=0,minF=1,maxF=0,minI=1,maxI=0
        for(let c=0;c<3;c++) {
          const F=rgba[f*4+c]/255,B=rgba[b*4+c]/255,I=rgba[i*4+c]/255
          residual+=(I-(a*F+(1-a)*B))**2
          minF=Math.min(minF,F);maxF=Math.max(maxF,F);minI=Math.min(minI,I);maxI=Math.max(maxI,I)
        }
        // A neutral cast shadow lies off a chromatic foreground/background
        // mixing line. Do not turn it into an opaque dark outline.
        if(maxF-minF>.15&&residual>.008&&(maxI-minI)<(maxF-minF)*.55)a*=clamp(((maxI-minI)/(maxF-minF)-.1)/.45)
      }
      if(a<.015)a=0
      if(a>.985)a=1
    }
    alpha[i]=a
    for(let c=0;c<3;c++) {
      const F=rgba[f*4+c]/255,B=rgba[b*4+c]/255,I=rgba[i*4+c]/255
      const estimate=(I-(1-a)*B)/Math.max(.03,a)
      // Local confidence colours bound the inverse solution near transparent
      // edges. Opaque interior texture is copied without colour reconstruction.
      foreground[i*3+c]=unknown?clamp(F+Math.max(-.10,Math.min(.10,estimate-F))*a):I
    }
  }
  const smooth=guidedAlpha(rgba,alpha,w,h,1)
  for(let i=0;i<alpha.length;i++)alpha[i]=fg[i]&&insideDistance[i]>=r?1:clamp((smooth[i]-.025)/.95)
  // Remove newly exposed edge speckles. The threshold is capped by each rough
  // component's area, so an isolated tiny hold is never judged as a big object's
  // debris. This is an alpha operation, not a new foreground detector.
  const fragments=components(Uint8Array.from(alpha,v=>v>.05?1:0),w,h),originalArea=new Float32Array(fragments.n+1)
  for(let i=0;i<alpha.length;i++)if(fragments.lab[i]&&cc.lab[i])originalArea[fragments.lab[i]]=Math.max(originalArea[fragments.lab[i]],cc.areas[cc.lab[i]])
  for(let i=0;i<alpha.length;i++) {
    const id=fragments.lab[i],minimum=Math.min(r*r,Math.max(3,originalArea[id]*.15))
    if(!id||fragments.areas[id]<minimum)alpha[i]=0
  }
  return {alpha,foreground}
}
