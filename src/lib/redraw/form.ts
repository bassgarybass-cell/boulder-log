import type { Pt } from '../types'
import type { DepthField } from '../colorfirst/types'
import { sample as depthSample, quantile, clamp } from '../colorfirst/fields'
import { lstar, polyArea } from '../geo/raster'

export interface Photo {rgba:Uint8ClampedArray;w:number;h:number}
export interface Light {direction:Pt;confidence:number;samples:number}
export interface FormVotes {edge:number;inset:number;polarity:number;lightConfidence:number;depth:number;depthResolved:boolean}
export interface FormDecision {form:'concave'|'convex'|'uncertain';confidence:number;score:number;votes:FormVotes;reason:string}
export const centre=(p:Pt[]):Pt=>[p.reduce((n,v)=>n+v[0],0)/p.length,p.reduce((n,v)=>n+v[1],0)/p.length]
export const mix=(a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
export function luminance(img:Photo,x:number,y:number) {
  const ix=clamp(Math.round(x),0,img.w-1),iy=clamp(Math.round(y),0,img.h-1),i=(iy*img.w+ix)*4
  return lstar(img.rgba[i],img.rgba[i+1],img.rgba[i+2])
}
/** Broad opposing samples on small isolated grips. A low-consensus estimate is
 * deliberately weak: it cannot certify a cavity by itself. */
export function estimateLight(img:Photo,contours:Pt[][]):Light {
  const votes:Pt[]=[]
  for(const p of contours) {
    const c=centre(p),rx=(Math.max(...p.map(v=>v[0]))-Math.min(...p.map(v=>v[0])))*.22
    const ry=(Math.max(...p.map(v=>v[1]))-Math.min(...p.map(v=>v[1])))*.22
    if(Math.min(rx,ry)<3)continue
    const dx=luminance(img,c[0]+rx,c[1])-luminance(img,c[0]-rx,c[1])
    const dy=luminance(img,c[0],c[1]+ry)-luminance(img,c[0],c[1]-ry),n=Math.hypot(dx,dy)
    if(n>3&&n<45)votes.push([dx/n,dy/n])
  }
  const x=votes.reduce((n,p)=>n+p[0],0),y=votes.reduce((n,p)=>n+p[1],0),len=Math.hypot(x,y)
  return len>1?{direction:[x/len,y/len],confidence:Math.min(1,votes.length/5)*len/votes.length,samples:votes.length}:
    {direction:[-Math.SQRT1_2,-Math.SQRT1_2],confidence:.15,samples:votes.length}
}
/** Depth has only 10% of the vote. Neither a closed colour edge nor depth alone
 * establishes concavity. Require a coherent inset and independent polarity. */
export function decideForm(v:FormVotes):FormDecision {
  const lighting=v.polarity*v.lightConfidence
  const score=.55*lighting+.35*v.edge*v.inset+.10*(v.depthResolved?v.depth:0)
  const concave=v.edge>=.55&&v.inset>=.55&&lighting>.08&&score>.30
  const convex=lighting<-.12&&(!v.depthResolved||v.depth<.65)
  return {form:concave?'concave':convex?'convex':'uncertain',confidence:clamp(concave?score:convex?-lighting:.15,0,1),score,votes:v,
    reason:concave?'closed inset with recess-side lighting':convex?'lighting supports an outward surface':'insufficient or conflicting inset evidence; mild relief only'}
}
/** Evaluate a proposed inner contour in image coordinates, independently of
 * the pocket fitter. Tiny bevels cannot count as the six sides of a recess. */
export function insetEvidence(img:Photo,outer:Pt[],inner:Pt[],light:Light,depth?:DepthField,occluders:Pt[][]=[]):FormDecision {
  const c=centre(inner),size=Math.sqrt(polyArea(outer)),edges:number[]=[],lit:number[]=[],shade:number[]=[],rimDepth:number[]=[],coreDepth:number[]=[]
  const excluded=(p:Pt)=>occluders.some(poly=>{
    let yes=false
    for(let i=0,j=poly.length-1;i<poly.length;j=i++)if((poly[i][1]>p[1])!==(poly[j][1]>p[1])&&p[0]<(poly[j][0]-poly[i][0])*(p[1]-poly[i][1])/(poly[j][1]-poly[i][1])+poly[i][0])yes=!yes
    return yes
  })
  for(let k=0;k<inner.length;k++) {
    const a=inner[k],b=inner[(k+1)%inner.length],responses:number[]=[]
    for(let i=1;i<10;i++) {
      const p=mix(a,b,i/10),dx=p[0]-c[0],dy=p[1]-c[1],n=Math.max(1,Math.hypot(dx,dy)),r=Math.max(2,size*.018)
      const outside:Pt=[p[0]+dx/n*r,p[1]+dy/n*r],inside:Pt=[p[0]-dx/n*r,p[1]-dy/n*r]
      if(excluded(p)||excluded(inside)||excluded(outside))continue
      responses.push(Math.abs(luminance(img,...outside)-luminance(img,...inside)))
      const peak=quantile([0,.25,.5,.75,1].map(t=>luminance(img,p[0]-dx/n*r*t,p[1]-dy/n*r*t)),.75)
      const L=peak-luminance(img,...outside),dot=(dx*light.direction[0]+dy*light.direction[1])/n
      if(dot>.25)shade.push(L);else if(dot<-.25)lit.push(L)
      if(depth) {
        rimDepth.push(depthSample(depth,outside[0]*depth.w/img.w,outside[1]*depth.h/img.h))
        const core=mix(p,c,.45);coreDepth.push(depthSample(depth,core[0]*depth.w/img.w,core[1]*depth.h/img.h))
      }
    }
    edges.push(quantile(responses,.5))
  }
  const lengths=outer.map((p,i)=>Math.hypot(p[0]-outer[(i+1)%outer.length][0],p[1]-outer[(i+1)%outer.length][1]))
  const meaningful=lengths.filter(l=>l>size*.22).length/outer.length
  const ratios=inner.map((p,i)=>Math.hypot(p[0]-inner[(i+1)%inner.length][0],p[1]-inner[(i+1)%inner.length][1])/Math.max(1,lengths[i]??size))
  const inset=outer.length===inner.length?meaningful*clamp(1-(quantile(ratios,.9)-quantile(ratios,.1)),0,1):1
  const depthRange=Math.max(.02,quantile([...rimDepth,...coreDepth],.9)-quantile([...rimDepth,...coreDepth],.1))
  return decideForm({edge:edges.filter(v=>v>2).length/edges.length,inset,
    polarity:clamp((quantile(lit,.5)-quantile(shade,.5))/12,-1,1),lightConfidence:light.confidence,
    depth:clamp((quantile(rimDepth,.5)-quantile(coreDepth,.5))/depthRange,-1,1),depthResolved:!!depth&&coreDepth.length>16})
}
