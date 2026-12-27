import type { Pt } from '../types'
import type { GeoShape, Tone, ToneCount } from '../geo/types'
import { blurMasked, catmullD, components, lstar, polyArea, rasterPoly, smoothBin, smoothClosed, traceComp } from '../geo/raster'
import { rgb2lab } from '../colors'
import { outline } from '../geo/volumes'
import { quantile } from '../colorfirst/fields'
import { simplifyContour } from './contours'
import type { Photo } from './form'

/** Residuals are relative to object size, not photo resolution. A clipped long
 * shell needs straight support on its visible rim, not just the frame edge. */
export function classifySurface(pts:Pt[],unit=1) {
  const fit=simplifyContour(pts,unit),p=outline(pts),size=Math.sqrt(polyArea(pts))
  const residuals=pts.map(q=>Math.min(...p.map((a,i)=>{
    const b=p[(i+1)%p.length],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/Math.max(1,dx*dx+dy*dy)))
    return Math.hypot(q[0]-a[0]-t*dx,q[1]-a[1]-t*dy)/Math.max(1,size)
  })))
  const residual=quantile(residuals,.75),tolerance=Math.max(.009,unit*.42/Math.max(1,size)),straight=residuals.filter(v=>v<tolerance).length/residuals.length
  const kind=fit.planar&&straight>.62&&residual<Math.max(.02,unit*.8/Math.max(1,size))?'faceted':'curved'
  return {kind,residual,straight,fit} as const
}

interface SurfaceGrid {w:number;h:number;mask:Uint8Array;L:Float32Array;weight:Float32Array;holes:Pt[][];toImage:(p:Pt)=>Pt;size:number}
/** A large neutral region matching the surrounding wall is an aperture, not a
 * shaded face. Small chalk/highlight islands are excluded from this test. */
function grid(img:Photo,pts:Pt[]):SurfaceGrid {
  const x0=Math.max(0,Math.floor(Math.min(...pts.map(p=>p[0])))-3),y0=Math.max(0,Math.floor(Math.min(...pts.map(p=>p[1])))-3)
  const x1=Math.min(img.w,Math.ceil(Math.max(...pts.map(p=>p[0])))+3),y1=Math.min(img.h,Math.ceil(Math.max(...pts.map(p=>p[1])))+3)
  const scale=Math.max(1,Math.max(x1-x0,y1-y0)/200),w=Math.ceil((x1-x0)/scale),h=Math.ceil((y1-y0)/scale)
  const toImage=([x,y]:Pt):Pt=>[x0+x*scale,y0+y*scale]
  const mask=rasterPoly(pts.map(([x,y]):Pt=>[(x-x0)/scale,(y-y0)/scale]),w,h),L=new Float32Array(w*h),C=new Float32Array(w*h),weight=Float32Array.from(mask)
  const outside:number[]=[],inside:number[]=[],chroma:number[]=[]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const [px,py]=toImage([x+.5,y+.5]),j=(Math.min(img.h-1,Math.floor(py))*img.w+Math.min(img.w-1,Math.floor(px)))*4,i=y*w+x
    const rgb=img.rgba.subarray(j,j+3),lab=rgb2lab(rgb[0],rgb[1],rgb[2]);L[i]=lstar(rgb[0],rgb[1],rgb[2]);C[i]=Math.hypot(lab[1],lab[2])
    if(mask[i]){inside.push(L[i]);chroma.push(C[i])}else if(C[i]<16)outside.push(L[i])
  }
  const medianC=quantile(chroma,.7),wall=quantile(outside,.5),holes:Pt[][]=[]
  if(medianC>24&&outside.length>15) {
    const neutral=Uint8Array.from(mask,(m,i)=>m&&C[i]<Math.min(17,medianC*.28)&&Math.abs(L[i]-wall)<20?1:0)
    const cc=components(smoothBin(neutral,w,h,Math.max(1.5,Math.sqrt(inside.length)*.016),.4),w,h)
    for(let k=1;k<=cc.n;k++)if(cc.areas[k]>inside.length*.045&&cc.areas[k]<inside.length*.7) {
      const raw=traceComp(cc.lab,k,w,h)
      if(raw.length<8)continue
      const p=smoothClosed(raw,Math.max(1.5,Math.sqrt(cc.areas[k])*.045),Math.max(2,Math.sqrt(cc.areas[k])*.065)),area=polyArea(p)
      if(area<inside.length*.04)continue
      holes.push(p.map(toImage))
      for(let i=0;i<mask.length;i++)if(cc.lab[i]===k){mask[i]=0;weight[i]=0}
    }
  }
  // Suppress chalk, specular highlights, bolt holes and foreign material in
  // diffuse-tone sampling. Masked convolution interpolates, never copies pixels.
  const low=quantile(inside,.07),high=quantile(inside,.88)
  for(let i=0;i<mask.length;i++)if(mask[i]&&(L[i]<low||L[i]>high||(medianC>24&&C[i]<medianC*.30)))weight[i]=0
  return {w,h,mask,L,weight,holes,toImage,size:Math.sqrt(inside.length)}
}

/** Three broad, smoothly bounded flat tones. Boundaries come from diffuse
 * photo shading after outlier removal, not scaled copies of the silhouette. */
export function curvedSurface(img:Photo,pts:Pt[],id:string,unit=1,faceted=false,toneCount:ToneCount=3):GeoShape {
  const fit=simplifyContour(pts,unit,!faceted),g=grid(img,pts)
  const lum=blurMasked(g.L,g.weight,g.w,g.h,Math.max(1.4,g.size*.055)),values=Array.from(lum).filter((_,i)=>g.mask[i])
  const regions:GeoShape['regions']=[{t:1,d:fit.d}]
  const bands:[number,Tone,boolean][]=toneCount===3?[[.32,3,false],[.76,0,true]]:toneCount===4?[[.40,2,false],[.14,3,false],[.78,0,true]]:[[.40,2,false],[.14,3,false],[.62,4,true],[.84,0,true]]
  if(quantile(values,.85)-quantile(values,.15)>3)for(const [q,t,hi] of bands) {
    const threshold=quantile(values,q),band=smoothBin(Uint8Array.from(g.mask,(m,i)=>m&&(hi?lum[i]>threshold:lum[i]<threshold)?1:0),g.w,g.h,Math.max(1,g.size*.018))
    const cc=components(band,g.w,g.h)
    for(let k=1;k<=cc.n;k++)if(cc.areas[k]>values.length*.065) {
      const p=traceComp(cc.lab,k,g.w,g.h)
      const d=catmullD(smoothClosed(p,Math.max(1,g.size*.015),Math.max(1.5,g.size*.025)).map(g.toImage))
      regions.push({t,d})
    }
  }
  const holes=g.holes.map(p=>catmullD(p)),d=fit.d+holes.join('')
  const p=fit.points,bb:[number,number,number,number]=[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))]
  return {id,kind:'vol',d,regions,bb,bolts:[],contour:pts,apertures:g.holes,
    contact:Math.max(.5,Math.sqrt(polyArea(pts))*.008),structure:{method:'curved',outline:p,confidence:g.holes.length?.8:.55}}
}
