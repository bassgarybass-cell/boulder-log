import { nameColor, rgb2lab, type ColorKey } from '../colors'
import { components } from '../geo/raster'
import { boxMean } from './cleanup'
import { bounds } from './masks'
import type { MaskProposal, Segment } from './types'

export const neutralColor=(c:ColorKey)=>['black','grey','white'].includes(c)

/** Conservative exterior/planarity veto, applied to SAM and detector fallbacks.
 * Border contact is measured on the mask, not just its bounding rectangle. */
export function wallRegionRejection(p:MaskProposal,lab:number[],color:ColorKey):string|undefined {
  const ratio=p.area/(p.w*p.h),[x0,y0,x1,y1]=p.box
  let border=0
  for(let x=0;x<p.w;x++)border+=p.mask[x]+p.mask[(p.h-1)*p.w+x]
  for(let y=1;y<p.h-1;y++)border+=p.mask[y*p.w]+p.mask[y*p.w+p.w-1]
  const span=Math.max((x1-x0)/p.w,(y1-y0)/p.h)
  if(ratio>.16)return 'huge-region'
  if((neutralColor(color)||Math.hypot(lab[1],lab[2])<30)&&ratio>.002&&border>0&&span>.05)return 'border-connected-wall-region'
  if(neutralColor(color)&&(ratio>.05||span>.86))return 'broad-neutral-panel'
  // Glass strips above a wall: bright, weakly chromatic, elongated, no dark body.
  const aspect=(x1-x0)/Math.max(1,y1-y0)
  if(lab[0]>68&&Math.hypot(lab[1],lab[2])<35&&aspect>1.8&&y1<p.h*.15)return 'bright-exterior-strip'
}

/** Specular grey pixels belong to black when the same object has a substantial
 * dark body. Detector ownership can corroborate it; highlights are retained. */
export function shinyBlack(lab:number[],darkFraction:number,blackOwnerFraction:number) {
  return Math.hypot(lab[1],lab[2])<16&&(darkFraction>.28||blackOwnerFraction>.35)&&lab[0]<72
}

/** Remove foreign chromatic material from one SAM object. The foreign objects
 * keep their own independent proposals; filled holes are used only for mounting. */
export function splitColour(p:MaskProposal,color:ColorKey,lab:number[],rgba:Uint8ClampedArray,w:number,h:number) {
  const mask=p.mask.slice(),foreign=new Map<ColorKey,Uint8Array>(),angle=Math.atan2(lab[2],lab[1])
  let removed=0
  for(let y=p.box[1];y<p.box[3];y++)for(let x=p.box[0];x<p.box[2];x++) {
    const i=y*p.w+x;if(!mask[i])continue
    const j=(Math.min(h-1,Math.floor((y+.5)*h/p.h))*w+Math.min(w-1,Math.floor((x+.5)*w/p.w)))*4
    const l=rgb2lab(rgba[j],rgba[j+1],rgba[j+2]),c=Math.hypot(l[1],l[2])
    if(c<24||!neutralColor(color)&&Math.cos(Math.atan2(l[2],l[1])-angle)>.78)continue
    const other=nameColor(...l)
    if(neutralColor(other)||other===color)continue
    mask[i]=0;removed++
    if(!foreign.has(other))foreign.set(other,new Uint8Array(mask.length))
    foreign.get(other)![i]=1
  }
  return {mask,removed,foreign}
}

/** Small neutral objects need local contrast and a minimum physical pixel area.
 * Ordinary 1–3 px bolt holes never meet the size/thickness tests at 768 px. */
export function smallDarkHolds(rgba:Uint8ClampedArray,w:number,h:number):MaskProposal[] {
  const light=Float32Array.from({length:w*h},(_,i)=>(rgba[i*4]+rgba[i*4+1]+rgba[i*4+2])/765)
  const local=boxMean(light,w,h,Math.max(6,Math.round(Math.max(w,h)/64)))
  const binary=Uint8Array.from(light,(v,i)=>{
    const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2]
    return v<.31&&local[i]-v>.12&&Math.max(r,g,b)-Math.min(r,g,b)<42?1:0
  })
  const cc=components(binary,w,h),out:MaskProposal[]=[]
  const minimum=Math.max(12,w*h*.000025)
  for(let id=1;id<=cc.n;id++) {
    const area=cc.areas[id];if(area<minimum||area>w*h*.003)continue
    const mask=Uint8Array.from(cc.lab,v=>v===id?1:0),bb=bounds(mask,w,h),[x0,y0,x1,y1]=bb.box
    const bw=x1-x0,bh=y1-y0
    if(Math.min(bw,bh)<4||Math.max(bw,bh)/Math.min(bw,bh)>3||area/(bw*bh)<.25)continue
    // A genuine hold has a thick interior, unlike a panel seam / thin shadow.
    let core=0,seed=-1,best=-1
    for(let y=y0+1;y<y1-1;y++)for(let x=x0+1;x<x1-1;x++) {
      const i=y*w+x
      if(mask[i]&&mask[i-1]&&mask[i+1]&&mask[i-w]&&mask[i+w]) {
        core++;const contrast=local[i]-light[i]
        if(contrast>best){best=contrast;seed=i}
      }
    }
    if(core<Math.max(3,area*.13)||seed<0)continue
    out.push({id:0,w,h,mask,...bb,point:[(seed%w+.5)/w,(Math.floor(seed/w)+.5)/h],score:0,stability:0,source:'dark-contrast'})
  }
  return out
}

/** A support must surround/touch an independently selected hold, and have more
 * area than that hold. Containment uses filled silhouettes, never alpha holes. */
export function touchesRoute(s:Segment,child:Segment,minimum=.12) {
  const radius=4
  let near=0,total=0
  for(let y=child.box[1];y<child.box[3];y++)for(let x=child.box[0];x<child.box[2];x++)if(child.mask[y*child.w+x]) {
    total++;let found=false
    for(let dy=-radius;dy<=radius&&!found;dy++)for(let dx=-radius;dx<=radius;dx++) {
      const xx=x+dx,yy=y+dy
      if(xx>=0&&yy>=0&&xx<s.w&&yy<s.h&&s.mask[yy*s.w+xx]){found=true;break}
    }
    if(found)near++
  }
  return near/Math.max(1,total)>minimum
}

/** Conservative wall envelope from already detected material, with no fixture
 * geometry. Used only to veto new unowned dark objects above/outside the wall;
 * established/clipped colour detections are never cropped by this envelope. */
export function wallEnvelope(points:[number,number][]) {
  const sorted=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  const half=(input:[number,number][])=>{
    const out:[number,number][]=[]
    for(const p of input){while(out.length>1&&cross(out[out.length-2],out[out.length-1],p)<=0)out.pop();out.push(p)}
    return out
  }
  return [...half(sorted).slice(0,-1),...half(sorted.reverse()).slice(0,-1)]
}
export function withinWall(p:[number,number],hull:[number,number][],margin=0) {
  if(hull.length<3)return true // insufficient wall evidence is not a veto
  return hull.every((a,i)=>{
    const b=hull[(i+1)%hull.length],dx=b[0]-a[0],dy=b[1]-a[1]
    return dx*(p[1]-a[1])-dy*(p[0]-a[0])>=-margin*Math.hypot(dx,dy)
  })
}
