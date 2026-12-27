import { rgb2lab, COLOR_INFO, type ColorKey } from '../colors'
import { rasterPoly, components, traceComp, rdpClosed } from '../geo/raster'
import type { Pt } from '../types'
import type { Segment } from './types'
import { isNeutral } from './assign'
import { boxMean, cleanPixels, guidedAlpha } from './cleanup'
import { fillHoles } from './masks'

export interface LayerInput {
  w:number; h:number; rgba:Uint8ClampedArray; selected:Segment[]; supports:Segment[]
  segments:Segment[]; excluded:Pt[][]; color:ColorKey; linesOnly:boolean
}
export interface LayerOutput {
  holds:Uint8ClampedArray; volumes:Uint8ClampedArray; alpha:Uint8ClampedArray
  holdIds:number[]; volumeIds:number[]; filledPixels:number; darkFraction:number
}

/** Four-neighbour harmonic colour continuation, only on explicitly occluded
 * volume pixels. No learned texture, source edges and actual openings survive. */
export function fillOcclusions(rgba:Uint8ClampedArray,mask:Float32Array,holes:Uint8Array,w:number,h:number) {
  const out=rgba.slice(),known=Uint8Array.from(mask,(v,i)=>v>.5&&!holes[i]?1:0)
  const pending:number[]=[]
  for(let i=0;i<holes.length;i++)if(holes[i]&&mask[i]>.5)pending.push(i)
  const neighbours=(i:number)=>[i%w>0?i-1:-1,i%w+1<w?i+1:-1,i>=w?i-w:-1,i+w<w*h?i+w:-1].filter(j=>j>=0&&mask[j]>.5)
  // Propagate a valid local surface estimate from the boundary inward first.
  let rest=pending.slice()
  for(let pass=0;rest.length&&pass<w+h;pass++) {
    const next:number[]=[],updates:number[]=[]
    for(const i of rest) {
      const ns=neighbours(i).filter(j=>known[j])
      if(!ns.length){next.push(i);continue}
      for(let c=0;c<3;c++)out[i*4+c]=ns.reduce((a,j)=>a+out[j*4+c],0)/ns.length
      updates.push(i)
    }
    if(!updates.length)break
    for(const i of updates)known[i]=1
    rest=next
  }
  const values=Float32Array.from(out)
  for(let pass=0;pass<40;pass++)for(const i of pending) {
    const ns=neighbours(i).filter(j=>known[j])
    if(ns.length)for(let c=0;c<3;c++)values[i*4+c]=ns.reduce((a,j)=>a+values[j*4+c],0)/ns.length
  }
  for(const i of pending)for(let c=0;c<3;c++)out[i*4+c]=values[i*4+c]
  return out
}

/** Simplify only long, already straight volume rims within one mask pixel.
 * Curves fail the long-line test; interior openings are restored verbatim. */
export function straightVolumeMask(s:Segment) {
  if((s.edgeSupport??0)<.65)return s.mask
  const cc=components(s.mask,s.w,s.h)
  let largest=1
  for(let id=2;id<=cc.n;id++)if(cc.areas[id]>cc.areas[largest])largest=id
  const contour=traceComp(cc.lab,largest,s.w,s.h),poly=rdpClosed(contour,.8)
  const diag=Math.hypot(s.box[2]-s.box[0],s.box[3]-s.box[1])
  let long=0,total=0
  for(let i=0;i<poly.length;i++) {
    const a=poly[i],b=poly[(i+1)%poly.length],d=Math.hypot(a[0]-b[0],a[1]-b[1])
    total+=d;if(d>Math.max(7,diag*.22))long+=d
  }
  if(long/Math.max(1,total)<.6)return s.mask
  const out=rasterPoly(poly,s.w,s.h),filled=fillHoles(s.mask,s.w,s.h)
  let difference=0
  for(let i=0;i<out.length;i++) {if(filled[i]&&!s.mask[i])out[i]=0;if(out[i]!==s.mask[i])difference++}
  return difference/Math.max(1,s.area)<.08?out:s.mask
}

const sample=(mask:Uint8Array,s:Segment,x:number,y:number,w:number,h:number)=>{
  const xx=Math.max(0,Math.min(s.w-1,(x+.5)*s.w/w-.5)),yy=Math.max(0,Math.min(s.h-1,(y+.5)*s.h/h-.5))
  const ix=Math.floor(xx),iy=Math.floor(yy),fx=xx-ix,fy=yy-iy
  const a=iy*s.w+ix,b=iy*s.w+Math.min(s.w-1,ix+1),c=Math.min(s.h-1,iy+1)*s.w+ix,d=Math.min(s.h-1,iy+1)*s.w+Math.min(s.w-1,ix+1)
  return (mask[a]*(1-fx)+mask[b]*fx)*(1-fy)+(mask[c]*(1-fx)+mask[d]*fx)*fy
}

/** Source-over once per layer. Overlapping proposal families never accumulate
 * translucent wall haze: alpha takes the strongest evidence at each pixel. */
function unionPixel(dest:Uint8ClampedArray,index:number,src:Uint8ClampedArray,i:number) {
  if(src[i+3]>dest[index+3])dest.set(src.subarray(i,i+4),index)
}

export function buildLayers(input:LayerInput):LayerOutput {
  const {w,h,rgba,selected,supports,segments,color}=input,n=w*h
  const out:LayerOutput={holds:new Uint8ClampedArray(n*4),volumes:new Uint8ClampedArray(n*4),alpha:new Uint8ClampedArray(n*4),holdIds:[],volumeIds:[],filledPixels:0,darkFraction:0}
  const excluded=new Uint8Array(n)
  for(const p of input.excluded)rasterPoly(p,w,h,excluded)
  const volumeIds=new Set([...supports,...selected.filter(s=>s.children.length>0||s.area/(s.w*s.h)>.006)].map(s=>s.id))
  const objects=[...(input.linesOnly?[]:supports),...selected].sort((a,b)=>b.area-a.area)
  for(const object of objects) {
    const volume=volumeIds.has(object.id),s=volume?{...object,mask:straightVolumeMask(object)}:object,chromatic=!isNeutral(s.color),support=s.color!==color
    const pad=5+Math.ceil(Math.max(w/s.w,h/s.h)*2)
    const x0=Math.max(0,Math.floor(s.box[0]*w/s.w)-pad),y0=Math.max(0,Math.floor(s.box[1]*h/s.h)-pad)
    const x1=Math.min(w,Math.ceil(s.box[2]*w/s.w)+pad),y1=Math.min(h,Math.ceil(s.box[3]*h/s.h)+pad),cw=x1-x0,ch=y1-y0
    const source=new Uint8ClampedArray(cw*ch*4),raw=new Float32Array(cw*ch),mask=new Float32Array(cw*ch)
    const foreign=new Uint8Array(cw*ch),same=new Float32Array(cw*ch),neutral=new Uint8Array(cw*ch)
    const filled=volume?fillHoles(s.mask,s.w,s.h):s.mask
    const descendants=segments.filter(q=>q.parent===s.id&&q.area<s.area*.12&&(q.color!==s.color||q.area/(q.w*q.h)<.001&&!selected.some(v=>v.id===q.id)))
    const hue=Math.atan2(s.lab[2],s.lab[1]),C0=Math.hypot(s.lab[1],s.lab[2])
    for(let y=0;y<ch;y++)for(let x=0;x<cw;x++) {
      const i=y*cw+x,j=(y+y0)*w+x+x0
      source.set(rgba.subarray(j*4,j*4+4),i*4)
      neutral[i]=support||!chromatic?1:0
      const coverage=sample(s.mask,s,x+x0,y+y0,w,h)
      const envelope=sample(filled,s,x+x0,y+y0,w,h)
      const child=volume&&envelope>.5&&descendants.some(q=>sample(q.mask,q,x+x0,y+y0,w,h)>.5)
      raw[i]=child?Math.max(coverage,envelope):coverage
      if(raw[i]<.015)continue
      const lab=rgb2lab(source[i*4],source[i*4+1],source[i*4+2]),C=Math.hypot(lab[1],lab[2])
      const match=chromatic&&Math.cos(Math.atan2(lab[2],lab[1])-hue)>.88&&C>Math.max(10,C0*.35)
      same[i]=match?1:0
      const alien=chromatic?C>18&&!match:C>38
      if(volume&&(alien||child)) {mask[i]=raw[i];foreign[i]=1;continue}

      if(chromatic) {
        // Native colour cues resolve the SAM edge; neutral chalk is retained
        // only inside the proposal. Small worn rim patches are handled below.
        mask[i]=match?(coverage>.12?1:coverage):coverage>.6&&C<18?coverage:0
      } else mask[i]=alien?0:coverage
    }
    {
      let blocked=0,area=0
      for(let i=0;i<raw.length;i++)if(raw[i]>.5){area++;if(excluded[(Math.floor(i/cw)+y0)*w+i%cw+x0])blocked++}
      // Remove incidental badge/text spill without deleting an entire confirmed
      // hold just because the inherited graphics detector swallowed its region.
      if(s.source==='colour-fallback'||blocked/Math.max(1,area)<.35)
        for(let i=0;i<mask.length;i++)if(excluded[(Math.floor(i/cw)+y0)*w+i%cw+x0])mask[i]=0
    }
    if(chromatic) {
      const near=boxMean(same,cw,ch,Math.max(2,Math.round(Math.max(w/s.w,h/s.h))))
      for(let i=0;i<mask.length;i++)if(!mask[i]&&raw[i]>.5&&near[i]>.32&&!excluded[(Math.floor(i/cw)+y0)*w+i%cw+x0]) {
        const lab=rgb2lab(source[i*4],source[i*4+1],source[i*4+2])
        if(Math.hypot(lab[1],lab[2])<18&&lab[0]>s.lab[0]-12)mask[i]=raw[i]
      }
    }
    // Small enclosed matte dropouts are often chalk/bolt patches, not openings.
    // Restore their original pixels only for compatible or neutral material;
    // large ring openings and all exterior-connected gaps remain transparent.
    const binary=Uint8Array.from(mask,v=>v>.5?1:0),solid=fillHoles(binary,cw,ch)
    const gaps=components(Uint8Array.from(solid,(v,i)=>v&&!binary[i]?1:0),cw,ch)
    const area=binary.reduce((a,v)=>a+v,0)
    for(let i=0;i<mask.length;i++)if(gaps.lab[i]&&gaps.areas[gaps.lab[i]]<area*.035) {
      const lab=rgb2lab(source[i*4],source[i*4+1],source[i*4+2]),C=Math.hypot(lab[1],lab[2])
      if(C<18||chromatic&&Math.cos(Math.atan2(lab[2],lab[1])-hue)>.88)mask[i]=1
    }
    const cleanSource=volume?fillOcclusions(source,mask,foreign,cw,ch):source
    out.filledPixels+=foreign.reduce((sum,v)=>sum+v,0)
    const a=guidedAlpha(cleanSource,mask,cw,ch,2)
    const hex=COLOR_INFO[support?s.color:color].hex,routeRgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    const pixels=cleanPixels(cleanSource,a,cw,ch,routeRgb,neutral),target=volume?out.volumes:out.holds
    ;(volume?out.volumeIds:out.holdIds).push(s.id)
    for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)unionPixel(target,((y+y0)*w+x+x0)*4,pixels,(y*cw+x)*4)
  }
  let dark=0,opaque=0
  for(let i=0;i<n;i++) {
    const ha=out.holds[i*4+3]/255,va=out.volumes[i*4+3]/255,a=ha+va*(1-ha)
    out.alpha.set([255,255,255,Math.round(a*255)],i*4)
    if(a>.9) {
      const source=ha>.9?out.holds:out.volumes
      const lum=(.2126*source[i*4]+.7152*source[i*4+1]+.0722*source[i*4+2])/255
      opaque++;if(lum<.30&&Math.max(source[i*4],source[i*4+1],source[i*4+2])<128)dark++
    }
  }
  out.darkFraction=dark/Math.max(1,opaque)
  return out
}
