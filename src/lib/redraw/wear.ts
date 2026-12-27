import type { GeoShape } from '../geo/types'
import type { Pt } from '../types'
import type { Photo } from './form'
import { rgb2lab } from '../colors'
import { blurMasked, catmullD, components, polyArea, rasterPoly, smoothClosed, traceComp } from '../geo/raster'
import { quantile } from '../colorfirst/fields'

/** Optional pale edge marks: small, coherent, desaturated and locally brighter
 * than the material, attached to an already established rim. No text recovery. */
export function edgeWear(img:Photo,shape:GeoShape):string[] {
 const st=shape.structure
 if(st?.method!=='pocket')return []
 const [x0,y0,x1,y1]=shape.bb,scale=Math.max(1,Math.max(x1-x0,y1-y0)/300),w=Math.ceil((x1-x0)/scale)+1,h=Math.ceil((y1-y0)/scale)+1
 const local=(p:Pt):Pt=>[(p[0]-x0)/scale,(p[1]-y0)/scale],toImage=([x,y]:Pt):Pt=>[x0+x*scale,y0+y*scale]
 const mask=rasterPoly(st.outline.map(local),w,h),L=new Float32Array(w*h),C=new Float32Array(w*h),chroma:number[]=[]
 for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
  const [px,py]=toImage([x,y]),j=(Math.min(img.h-1,Math.max(0,Math.round(py)))*img.w+Math.min(img.w-1,Math.max(0,Math.round(px))))*4,i=y*w+x
  const lab=rgb2lab(img.rgba[j],img.rgba[j+1],img.rgba[j+2]);L[i]=lab[0];C[i]=Math.hypot(lab[1],lab[2]);if(mask[i])chroma.push(C[i])
 }
 const median=quantile(chroma,.5);if(median<30)return []
 const size=Math.sqrt(polyArea(st.outline))/scale,base=blurMasked(L,Float32Array.from(mask),w,h,Math.max(2,size*.04))
 const candidate=Uint8Array.from(mask,(m,i)=>m&&C[i]<median*.5&&L[i]>base[i]+3?1:0),cc=components(candidate,w,h),marks:string[]=[]
 const lines=[st.outline,st.inner!,st.floor??[]].flatMap(p=>p.map((a,i)=>[local(a),local(p[(i+1)%p.length])]))
 for(let k=1;k<=cc.n;k++)if(cc.areas[k]>size*size*.0004&&cc.areas[k]<size*size*.008) {
  const raw=traceComp(cc.lab,k,w,h);if(raw.length<7)continue
  const cx=raw.reduce((n,p)=>n+p[0],0)/raw.length,cy=raw.reduce((n,p)=>n+p[1],0)/raw.length
  const distance=Math.min(...lines.map(([a,b])=>{
   const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((cx-a[0])*dx+(cy-a[1])*dy)/Math.max(1,dx*dx+dy*dy)))
   return Math.hypot(cx-a[0]-dx*t,cy-a[1]-dy*t)
  }))
  if(distance>size*.08)continue
  marks.push(catmullD(smoothClosed(raw,1.2,2).map(toImage)))
 }
 return marks.slice(0,4)
}
