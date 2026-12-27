import type { Pt } from '../types'
import type { GeoInput, GeoRoute, GeoShape, Tone, WallLine } from '../geo/types'
import type { ColorFirstAudit, DepthField } from './types'
import { blur, blurMasked, catmullD, components, lstar, polyArea, polyD, rasterPoly, rdpClosed, smoothBin, smoothClosed, traceComp } from '../geo/raster'
import { volumeGeometry } from '../geo/volumes'
import { clamp, depthCrease, learnedSegments, lineAgreement, localSurface, normalizedDepth, objectMask, quantile } from './fields'

function pip(p: Pt[], x: number, y: number) {
  let inside = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > y) !== (p[j][1] > y) &&
      x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside
  }
  return inside
}

export function freshAudit(input: GeoInput): ColorFirstAudit {
  return { evidenceId: input.evidence?.id, backend: input.evidence?.backend,
    warnings: input.evidence?.warnings.slice() ?? ['Depth unavailable; original geometry retained'],
    recoveredPixels: 0, splits: 0, recoveredSupports: 0, rejected: [], structureSource: 'none' }
}
/** Depth corroborates only bounded, connected extensions of selected chromatic
 * material. It never assigns another object's colour from depth alone. */
function recoverEdges(input: GeoInput, depth: DepthField, audit: ColorFirstAudit) {
  return input.holds.map(hold => {
    if (!hold.vol) return hold // tiny holds retain the proven material/SAM cleanup
    const pts = hold.pts, mask = rasterPoly(pts.map(([x,y]):Pt=>[x*depth.w/input.w,y*depth.h/input.h]),depth.w,depth.h)
    const rgb: number[][] = [], depths: number[] = []
    const at = (x:number,y:number) => (Math.min(input.h-1,Math.floor((y+.5)*input.h/depth.h))*input.w+
      Math.min(input.w-1,Math.floor((x+.5)*input.w/depth.w)))*4
    for(let i=0;i<mask.length;i++)if(mask[i]){
      const p=at(i%depth.w,Math.floor(i/depth.w)),r=input.rgba[p],g=input.rgba[p+1],b=input.rgba[p+2],sum=r+g+b
      if(Math.max(r,g,b)-Math.min(r,g,b)<30||sum<60)continue
      rgb.push([r/sum,g/sum,b/sum]);depths.push(depth.data[i])
    }
    if(rgb.length<30)return hold
    const med=[0,1,2].map(k=>quantile(rgb.map(v=>v[k]),.5)),dm=quantile(depths,.5)
    const tolerance=Math.max(.025,quantile(depths,.9)-quantile(depths,.1)),grown=mask.slice()
    let added=0
    for(let pass=0;pass<2;pass++){
      const old=grown.slice()
      for(let y=1;y<depth.h-1;y++)for(let x=1;x<depth.w-1;x++){
        const i=y*depth.w+x
        if(old[i]||!(old[i-1]||old[i+1]||old[i-depth.w]||old[i+depth.w]))continue
        const p=at(x,y),r=input.rgba[p],g=input.rgba[p+1],b=input.rgba[p+2],sum=r+g+b
        if(sum<45||Math.max(r,g,b)-Math.min(r,g,b)<25)continue
        if(Math.hypot(r/sum-med[0],g/sum-med[1],b/sum-med[2])>.065)continue
        if(Math.abs(depth.data[i]-dm)>tolerance)continue
        grown[i]=1;added++
      }
    }
    const area=mask.reduce((a,b)=>a+b,0)
    if(added<3||added>area*.12)return hold
    const cc=components(grown,depth.w,depth.h)
    let id=1
    for(let i=2;i<=cc.n;i++)if(cc.areas[i]>cc.areas[id])id=i
    // Keep original high-resolution silhouette unless recovery is material.
    if(cc.areas[id]<area*.98||added<area*.025)return hold
    const contour=traceComp(cc.lab,id,depth.w,depth.h).map(([x,y]):Pt=>[(x+.5)*input.w/depth.w,(y+.5)*input.h/depth.h])
    audit.recoveredPixels+=Math.round(added*input.w*input.h/(depth.w*depth.h))
    return {...hold,pts:contour}
  })
}
/** Conservative neutral supports: depth residual AND neutral material AND a
 * mounted route hold. Disconnected wall/floor relief cannot become a support. */
function recoverSupports(input: GeoInput, depth: DepthField, audit: ColorFirstAudit) {
  const {w,h}=depth, baseline=blur(depth.data,w,h,14), mask=new Uint8Array(w*h)
  const eligible=input.holds.filter(v=>!v.vol).filter(v=>{
    const c=v.pts.reduce((a,p)=>[a[0]+p[0]/v.pts.length,a[1]+p[1]/v.pts.length] as Pt,[0,0])
    if([...input.supports,...input.holds.filter(h=>h.vol)].some(s=>pip(s.pts,...c)))return false
    const deltas=v.pts.filter((_,i)=>i%Math.max(1,Math.floor(v.pts.length/12))===0).map(p=>{
      const x=clamp(Math.round(c[0]*.7+p[0]*.3),0,input.w-1),y=clamp(Math.round(c[1]*.7+p[1]*.3),0,input.h-1),i=(y*input.w+x)*4
      return Math.max(input.rgba[i],input.rgba[i+1],input.rgba[i+2])-Math.min(input.rgba[i],input.rgba[i+1],input.rgba[i+2])
    })
    return quantile(deltas,.5)>28
  })
  if(!eligible.length)return input.supports
  const luminance=new Float32Array(w*h),chroma=new Float32Array(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=(Math.min(input.h-1,Math.floor((y+.5)*input.h/h))*input.w+Math.min(input.w-1,Math.floor((x+.5)*input.w/w)))*4
    const r=input.rgba[p],g=input.rgba[p+1],b=input.rgba[p+2]
    luminance[y*w+x]=lstar(r,g,b);chroma[y*w+x]=Math.max(r,g,b)-Math.min(r,g,b)
  }
  const wallLight=blur(luminance,w,h,24)
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const i=y*w+x
    // Local material contrast confines a shallow neutral support even when the
    // depth model joins it to a nearby wall silhouette. Depth still must agree.
    if(chroma[i]<38&&luminance[i]<78&&wallLight[i]-luminance[i]>3.5&&depth.data[i]-baseline[i]>.003)mask[i]=1
  }
  const holdMask=objectMask(eligible.map(h=>h.pts),w,h,input.w,input.h)
  for(let i=0;i<mask.length;i++)if(holdMask[i])mask[i]=1
  const cc=components(smoothBin(mask,w,h,1.4),w,h),out=[...input.supports]
  for(let id=1;id<=cc.n;id++){
    if(cc.areas[id]<w*h*.0007||cc.areas[id]>w*h*.035)continue
    const raw=traceComp(cc.lab,id,w,h),pts=raw.map(([x,y]):Pt=>[(x+.5)*input.w/w,(y+.5)*input.h/h])
    if(raw.some(([x,y])=>x<3||y<3||x>w-4||y>h-4))continue
    if(Math.max(...raw.map(p=>p[0]))-Math.min(...raw.map(p=>p[0]))>w*.4||
      Math.max(...raw.map(p=>p[1]))-Math.min(...raw.map(p=>p[1]))>h*.4)continue
    const mounted=eligible.filter(v=>{
      const c=v.pts.reduce((a,p)=>[a[0]+p[0]/v.pts.length,a[1]+p[1]/v.pts.length] as Pt,[0,0])
      return pip(pts,...c)
    })
    if(!mounted.length||polyArea(pts)<Math.max(...mounted.map(h=>polyArea(h.pts)))*1.8)continue
    const centre=pts.reduce((a,p)=>[a[0]+p[0]/pts.length,a[1]+p[1]/pts.length] as Pt,[0,0])
    // A centroid-only check misses a large wall patch which envelops a smaller
    // known support. Recovery is deliberately restricted to uncovered bodies.
    if([...out,...input.holds.filter(h=>h.vol)].some(v=>pip(v.pts,...centre)||
      v.pts.some(p=>pip(pts,...p))||pts.some(p=>pip(v.pts,...p))))continue
    let neutral=0,total=0
    for(let i=0;i<cc.lab.length;i+=3)if(cc.lab[i]===id){
      const x=Math.floor((i%w+.5)*input.w/w),y=Math.floor((Math.floor(i/w)+.5)*input.h/h),p=(y*input.w+x)*4
      const r=input.rgba[p],g=input.rgba[p+1],b=input.rgba[p+2]
      if(Math.max(r,g,b)-Math.min(r,g,b)<35)neutral++
      total++
    }
    if(total<20||neutral/total<.72)continue
    const surface=localSurface(depth,pts,input.w,input.h)
    if(!surface.resolved||surface.relief<Math.max(.006,surface.noise*1.5))continue
    out.push({pts:rdpClosed(smoothClosed(pts,1.5,2),Math.max(input.w,input.h)*.0015),formRecovered:true})
    audit.recoveredSupports++
    if(audit.recoveredSupports>=4)break
  }
  return out
}
/** Only cut a touching volume at a narrow material neck which also contains a
 * depth valley. A smooth single dome and a pair of painted patches cannot split. */
export function depthNeckSplit(pts: Pt[], depth: DepthField, iw: number, ih: number): Pt[][] {
  const p=pts.map(([x,y]):Pt=>[x*depth.w/iw,y*depth.h/ih]),mask=rasterPoly(p,depth.w,depth.h)
  const x0=Math.max(0,Math.floor(Math.min(...p.map(v=>v[0])))),x1=Math.min(depth.w-1,Math.ceil(Math.max(...p.map(v=>v[0]))))
  const y0=Math.max(0,Math.floor(Math.min(...p.map(v=>v[1])))),y1=Math.min(depth.h-1,Math.ceil(Math.max(...p.map(v=>v[1]))))
  const axis=x1-x0>y1-y0?0:1,start=axis?y0:x0,end=axis?y1:x1,counts:number[]=[],values:number[]=[]
  if(end-start<24)return [pts]
  for(let t=start;t<=end;t++){
    let count=0;const v:number[]=[]
    for(let u=axis?x0:y0;u<= (axis?x1:y1);u++){
      const x=axis?u:t,y=axis?t:u,i=y*depth.w+x
      if(mask[i]){count++;v.push(depth.data[i])}
    }
    counts.push(count);values.push(quantile(v,.7))
  }
  let cut=-1,best=0
  for(let k=Math.ceil(counts.length*.25);k<counts.length*.75;k++){
    const left=Math.max(...counts.slice(0,k)),right=Math.max(...counts.slice(k+1))
    const valley=Math.min(quantile(values.slice(0,k),.85),quantile(values.slice(k+1),.85))-values[k]
    const score=(1-counts[k]/Math.max(1,Math.min(left,right)))*valley
    if(counts[k]<Math.min(left,right)*.55&&counts[k]>=2&&valley>.025&&score>best){best=score;cut=k+start}
  }
  if(cut<0)return [pts]
  const result:Pt[][]=[]
  for(let side=0;side<2;side++){
    const part=mask.slice()
    for(let i=0;i<part.length;i++)if(side?(axis?Math.floor(i/depth.w):i%depth.w)<=cut:(axis?Math.floor(i/depth.w):i%depth.w)>cut)part[i]=0
    const cc=components(part,depth.w,depth.h)
    let id=1
    for(let k=2;k<=cc.n;k++)if(cc.areas[k]>cc.areas[id])id=k
    if(!cc.n||cc.areas[id]<mask.reduce((a,b)=>a+b,0)*.22)return [pts]
    result.push(traceComp(cc.lab,id,depth.w,depth.h).map(([x,y]):Pt=>[(x+.5)*iw/depth.w,(y+.5)*ih/depth.h]))
  }
  return result
}
export function prepareColorFirst(input: GeoInput, audit: ColorFirstAudit): GeoInput {
  if(!input.evidence)return input
  const depth=normalizedDepth(input.evidence.depth)
  // Preserve already validated instance boundaries before attempting low-resolution
  // depth recovery. In particular, a neck between two fitted pockets is solved.
  const locked = new Set(input.holds.filter(h=>h.vol).filter(h=>{
    if(h.pts.some(([x,y])=>x<input.w*.008||y<input.h*.008||x>input.w*.992||y>input.h*.992))return false
    const geometry=volumeGeometry(input,h.pts,h.id,'vol',false,input.holds.filter(v=>!v.vol).map(v=>v.pts))
    return geometry.shapes.length>0&&geometry.shapes.every(s=>s.structure?.method==='pocket'||
      s.structure?.method==='apex'&&s.structure.confidence>=5)
  }).map(h=>h.id))
  const recovered=recoverEdges({...input,holds:input.holds.filter(h=>!locked.has(h.id))},depth,audit)
  const grown=input.holds.map(h=>locked.has(h.id)?h:recovered.find(v=>v.id===h.id)!)
  const holds=grown.flatMap(h=>{
    if(!h.vol||locked.has(h.id))return [h]
    const parts=depthNeckSplit(h.pts,depth,input.w,input.h)
    audit.splits+=parts.length-1
    return parts.map((pts,i)=>({...h,pts,id:i?`${h.id}:depth${i}`:h.id}))
  })
  return {...input,holds,supports:recoverSupports({...input,holds},depth,audit)}
}
function curveEvidence(contour:Pt[],iw:number,ih:number) {
  const size=Math.sqrt(polyArea(contour))
  const p=rdpClosed(smoothClosed(contour,Math.max(.5,size*.006),Math.max(1,size*.008)),Math.max(1,size*.014))
  let total=0,long=0
  for(let i=0;i<p.length;i++){
    const q=p[(i+1)%p.length],length=Math.hypot(q[0]-p[i][0],q[1]-p[i][1])
    total+=length;if(length>size*.42)long+=length
  }
  const clipped=contour.some(([x,y])=>x<iw*.008||y<ih*.008||x>iw*.992||y>ih*.992)
  return p.length>=9&&long/Math.max(1,total)<(clipped?.82:.62)
}
/** Bounded mask-normalized differentiation prevents the wall discontinuity from
 * creating a dark outline. Fixed lighting/thresholds cannot amplify flat noise. */
function depthBands(shape:GeoShape, contour:Pt[], depth:DepthField, input:GeoInput, surface:ReturnType<typeof localSurface>) {
  const [x0,y0,x1,y1]=shape.bb,pad=3,scale=Math.max(1,Math.max(x1-x0,y1-y0)/100)
  const w=Math.max(6,Math.ceil((x1-x0)/scale)+2*pad),h=Math.max(6,Math.ceil((y1-y0)/scale)+2*pad)
  const toImage=([x,y]:Pt):Pt=>[x0+(x-pad)*scale,y0+(y-pad)*scale]
  const mask=rasterPoly(contour.map(([x,y]):Pt=>[(x-x0)/scale+pad,(y-y0)/scale+pad]),w,h)
  const values=new Float32Array(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=toImage([x+.5,y+.5])
    values[y*w+x]=surface.at(p[0]*depth.w/input.w,p[1]*depth.h/input.h)
  }
  const size=Math.sqrt(mask.reduce((a,b)=>a+b,0)),sm=blurMasked(values,Float32Array.from(mask),w,h,Math.max(1.2,size*.045))
  const light=new Float32Array(w*h),gain=size*.5/Math.max(.04,surface.range,surface.noise*6)
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x
    if(!mask[i])continue
    const gx=clamp((sm[i+1]-sm[i-1])*.5*gain,-1.8,1.8),gy=clamp((sm[i+w]-sm[i-w])*.5*gain,-1.8,1.8)
    light[i]=(.5*gx+.6*gy+.8)/Math.sqrt(1+gx*gx+gy*gy)/1.118
  }
  const result:GeoShape['regions']=[]
  const bands:[Tone,(v:number)=>boolean][]=[[2,v=>v<.57],[3,v=>v<.3],[0,v=>v>.86]]
  for(const [t,predicate] of bands){
    const b=Uint8Array.from(mask,(m,i)=>m&&predicate(light[i])?1:0)
    const cc=components(smoothBin(b,w,h,Math.max(1,size*.025)),w,h)
    for(let id=1;id<=cc.n;id++){
      if(cc.areas[id]<Math.max(8,size*size*.045))continue
      const raw=traceComp(cc.lab,id,w,h).map(([x,y]):Pt=>[x+.5,y+.5])
      const smooth=smoothClosed(raw,Math.max(.8,size*.018),Math.max(1.3,size*.028))
      result.push({t,d:catmullD(smooth.map(toImage))})
    }
  }
  return result
}
function colorShape(shape:GeoShape,input:GeoInput,depth:DepthField,occupied:Uint8Array):GeoShape {
  const contour=shape.contour??shape.structure?.outline
  if(!contour||contour.length<3)return shape
  const surface=localSurface(depth,contour,input.w,input.h,occupied)
  const field=input.evidence?.lines,s=shape.structure
  const clipped=contour.some(([x,y])=>x<input.w*.008||y<input.h*.008||x>input.w*.992||y>input.h*.992)
  const curvy=curveEvidence(contour,input.w,input.h)
  const edges=s?.apex?s.outline.map(p=>[p,s.apex!] as [Pt,Pt]):s?.outline.map((p,i)=>[p,s.outline[(i+1)%s.outline.length]] as [Pt,Pt])??[]
  const agreement=edges.length?edges.reduce((sum,[a,b])=>sum+lineAgreement(field,a,b,input.w,input.h),0)/edges.length:0
  const evidence={source:'photo-fallback' as const,confirmation:surface.corroborated?'corroborated' as const:'unresolved' as const,
    relief:surface.relief,noise:surface.noise,lineAgreement:agreement,depthRange:surface.range}
  const newlyRecovered=shape.kind==='support'&&input.supports[Number(shape.id.split('-')[1]?.split(':')[0])]?.formRecovered
  // A new low-resolution support contour does not inherit the confidence of
  // a previously selected pocket/apex. Shade its measured form conservatively.
  const pocket=!newlyRecovered&&s?.method==='pocket'&&(!clipped||!curvy)
  const apex=!newlyRecovered&&s?.method==='apex'&&(!clipped||!curvy)&&(agreement>.3||s.confidence>=5)
  if(pocket||apex)return {...shape,evidence:{...evidence,source:pocket?'round4-pocket':'round4-apex'}}
  if(s?.method==='planes'&&!curvy&&agreement>.65)return {...shape,evidence:{...evidence,source:'round4-lines'}}
  if(!surface.resolved||surface.range<Math.max(.006,surface.noise*1.3)){
    if(shape.kind==='hold'||s?.method==='curved')return {...shape,evidence}
    // Uncertain flat volumes have no invented diagonal/fan. Preserve silhouette.
    return {...shape,regions:[],evidence:{...evidence,source:'flat-uncertain'}}
  }
  const organic=clipped&&curvy||shape.kind==='hold'||s?.method==='curved'
  const size=Math.sqrt(polyArea(contour))
  // Existing planar outlines are already line-fitted. Keep them when they
  // agree in area; only replace a convex bridge that fills a material gap.
  const straight=s?.outline&&polyArea(s.outline)<polyArea(contour)*1.12?s.outline:
    rdpClosed(smoothClosed(contour,.8,1.5),Math.max(1.5,size*.022))
  const rim=organic?smoothClosed(contour,Math.max(.9,size*.015),Math.max(1.5,size*.022)):straight
  return {...shape,d:organic?catmullD(rim):polyD(rim),
    regions:depthBands(shape,contour,depth,input,surface),
    structure:s?{...s,method:'soft',outline:rim}:undefined,
    evidence:{...evidence,source:'depth-soft'}}
}
function structureLines(input:GeoInput,depth:DepthField,occupied:Uint8Array):WallLine[] {
  const field=input.evidence?.lines
  if(!field)return []
  const candidates=learnedSegments(field).map(l=>({...l,
    a:[l.a[0]*input.w/field.w,l.a[1]*input.h/field.h] as Pt,
    b:[l.b[0]*input.w/field.w,l.b[1]*input.h/field.h] as Pt}))
  const result:WallLine[]=[]
  for(const line of candidates.sort((a,b)=>Math.hypot(...[b.b[0]-b.a[0],b.b[1]-b.a[1]])-Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1]))){
    const length=Math.hypot(line.b[0]-line.a[0],line.b[1]-line.a[1])
    if(length<Math.min(input.w,input.h)*.2)continue
    let blocked=0,paint=0
    for(let i=0;i<30;i++){
      const x=line.a[0]+(line.b[0]-line.a[0])*i/29,y=line.a[1]+(line.b[1]-line.a[1])*i/29
      const ix=clamp(Math.round(x*depth.w/input.w),0,depth.w-1),iy=clamp(Math.round(y*depth.h/input.h),0,depth.h-1)
      if(occupied[iy*depth.w+ix])blocked++
      const p=(clamp(Math.round(y),0,input.h-1)*input.w+clamp(Math.round(x),0,input.w-1))*4
      const rgb=[input.rgba[p],input.rgba[p+1],input.rgba[p+2]]
      if(Math.max(...rgb)-Math.min(...rgb)>55)paint++
    }
    if(blocked>6||paint>9||depthCrease(depth,line.a,line.b,input.w,input.h)<.0015)continue
    const cy=(line.a[1]+line.b[1])/2
    if(cy<input.h*.07||cy>input.h*.94)continue
    const floor=cy>input.h*.7&&Math.abs(line.a[1]-line.b[1])<length*.2
    if(result.some(l=>Math.hypot((l.a[0]+l.b[0]-line.a[0]-line.b[0])/2,(l.a[1]+l.b[1]-line.a[1]-line.b[1])/2)<input.w*.04))continue
    result.push({a:line.a,b:line.b,confidence:line.confidence,kind:floor?'floor':'seam'})
    if(result.length>=3)break
  }
  return result
}
export function applyColorFirst(g:GeoRoute,input:GeoInput,audit:ColorFirstAudit):GeoRoute {
  if(!input.evidence)return {...g,style:'colorfirst',colorFirst:audit}
  const depth=normalizedDepth(input.evidence.depth)
  const occupied=objectMask([...input.holds.map(h=>h.pts),...input.supports.map(s=>s.pts),...(input.context??[]).map(s=>s.pts)],depth.w,depth.h,input.w,input.h)
  const shapes=g.shapes.map(s=>colorShape(s,input,depth,occupied))
  const lines=structureLines(input,depth,occupied)
  audit.structureSource=input.evidence.lines?'deeplsd-depth':'none'
  return {...g,shapes,style:'colorfirst',colorFirst:audit,
    wall:g.wall?{...g.wall,lines,volumes:g.wall.volumes.map(s=>colorShape(s,input,depth,occupied))}:undefined}
}
