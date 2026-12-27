import { holdDist, nameColor, rgb2lab, type ColorKey } from '../colors'
import type { Detection } from '../colorClient'
import { rasterPoly } from '../geo/raster'
import { bounds, fillHoles, overlap, sampleMask, suppress } from './masks'
import type { MaskProposal, Segment } from './types'
import { boundedSupport, edgeComplexity } from './quality'

const median=(v:number[])=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)]??0
export const isNeutral=(color:ColorKey)=>['black','grey','white'].includes(color)

/** Native-pixel edge evidence rejects soft illumination patches and wall panels.
 * Search across the low-resolution mask's boundary uncertainty, not at its
 * stair-stepped contour alone. No fixture coordinates or learned thresholds. */
export function boundarySupport(p:MaskProposal,rgba:Uint8ClampedArray,w:number,h:number) {
  let good=0,total=0
  const radius=Math.ceil(Math.max(w/p.w,h/p.h))
  const pixel=(x:number,y:number)=>4*(Math.max(0,Math.min(h-1,y))*w+Math.max(0,Math.min(w-1,x)))
  for(let y=p.box[1];y<p.box[3];y++)for(let x=p.box[0];x<p.box[2];x++) {
    if(!p.mask[y*p.w+x])continue
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      if(x+dx<0||x+dx>=p.w||y+dy<0||y+dy>=p.h||p.mask[(y+dy)*p.w+x+dx])continue
      const xx=Math.floor((x+.5)*w/p.w),yy=Math.floor((y+.5)*h/p.h)
      let contrast=0
      for(let t=-radius;t<=radius;t++) {
        const a=pixel(xx+dx*t,yy+dy*t),b=pixel(xx+dx*(t+2),yy+dy*(t+2))
        contrast=Math.max(contrast,Math.hypot(rgba[a]-rgba[b],rgba[a+1]-rgba[b+1],rgba[a+2]-rgba[b+2]))
      }
      total++;if(contrast>25)good++
    }
  }
  return good/Math.max(1,total)
}

export function assignSegments(proposals:MaskProposal[],det:Detection,rgba:Uint8ClampedArray,w:number,h:number) {
  const segments:Segment[]=[]
  for(const p of proposals) {
    const samples:number[][]=[],votes=new Map<number,number>()
    for(let y=p.box[1]+1;y<p.box[3]-1;y++)for(let x=p.box[0]+1;x<p.box[2]-1;x++) {
      const i=y*p.w+x
      if(!p.mask[i]||!p.mask[i-1]||!p.mask[i+1]||!p.mask[i-p.w]||!p.mask[i+p.w])continue
      const fx=Math.min(w-1,Math.floor((x+.5)*w/p.w)),fy=Math.min(h-1,Math.floor((y+.5)*h/p.h)),j=(fy*w+fx)*4
      const lab=rgb2lab(rgba[j],rgba[j+1],rgba[j+2])
      if(lab[0]>2&&lab[0]<98)samples.push(lab)
      const id=det.labels[Math.min(det.h-1,Math.floor(fy*det.h/h))*det.w+Math.min(det.w-1,Math.floor(fx*det.w/w))]
      if(id)votes.set(id,(votes.get(id)??0)+1)
    }
    // Tiny masks may have no eroded interior: sample their centre pixels instead.
    if(!samples.length)for(let i=0;i<p.mask.length;i++)if(p.mask[i]) {
      const j=(Math.min(h-1,Math.floor((Math.floor(i/p.w)+.5)*h/p.h))*w+Math.min(w-1,Math.floor((i%p.w+.5)*w/p.w)))*4
      samples.push(rgb2lab(rgba[j],rgba[j+1],rgba[j+2]))
    }
    if(!samples.length)continue
    const chromatic=samples.filter(v=>Math.hypot(v[1],v[2])>18)
    // Ignore chalk/shadow outliers when coloured material occupies most interior.
    const robust=chromatic.length>samples.length*.45?chromatic:samples
    const lab=[0,1,2].map(c=>median(robust.map(v=>v[c]))) as [number,number,number]
    let color=nameColor(...lab)
    const owners=det.blobs.filter(b=>votes.has(b.id)).sort((a,b)=>(votes.get(b.id)??0)-(votes.get(a.id)??0))
    if(owners[0]&&holdDist(lab,owners[0].lab)<28)color=owners[0].name
    const chroma=Math.hypot(lab[1],lab[2])
    // A yellow cast on grey material is not a yellow hold: compare against the
    // existing route's robust colour prototypes before establishing hierarchy.
    const prototypes=det.blobs.filter(b=>b.name===color).map(b=>Math.hypot(b.lab[1],b.lab[2]))
    if(!isNeutral(color)&&chroma<24&&(!prototypes.length||chroma<median(prototypes)*.48))color='grey'
    const edgeSupport=boundarySupport(p,rgba,w,h)
    const complexity=edgeComplexity(p)
    const compatible=chromatic.filter(v=>(v[1]*lab[1]+v[2]*lab[2])/Math.max(1,Math.hypot(v[1],v[2])*chroma)>.86).length
    const purity=isNeutral(color)?1:compatible/Math.max(1,samples.length)
    // Material-purity rejects neutral wall growth and incompatible colour spill.
    // Highly irregular texture masks lose to coherent masks before hierarchy.
    const weakMaterial=chroma<24&&owners.some(b=>b.name===color&&b.area/(p.area*w*h/(p.w*p.h))>.4)
    if(!isNeutral(color)&&(!weakMaterial&&purity<.38||compatible<chromatic.length*.65))continue
    if(complexity>3.2)continue
    if((isNeutral(color)||chroma<24)&&!boundedSupport(p,edgeSupport))continue
    const ratio=p.area/(p.w*p.h)
    // A tiny neutral proposal needs independent detector evidence (bolts are not holds).
    if(isNeutral(color)&&ratio<.001&&!owners.length)continue
    if(!isNeutral(color)&&!owners.length&&ratio<.00018)continue
    segments.push({...p,id:segments.length+1,color,lab,confidence:p.score*p.stability,edgeSupport,purity,complexity,children:[],blobIds:owners.map(b=>b.id)})
  }
  // Among overlapping alternatives prefer pure, coherent material (strategy 1).
  const ranked=segments.map(s=>({...s,score:s.score*Math.max(.65,s.purity??1)/Math.max(1,(s.complexity??1)/1.5)}))
  const kept=new Set(suppress(ranked).map(s=>s.id))
  for(let i=segments.length-1;i>=0;i--)if(!kept.has(segments[i].id))segments.splice(i,1)
  // IDs must remain unique when fallbacks are appended.
  segments.forEach((s,i)=>s.id=i+1)
  // Uncovered detector blobs are explicitly labelled fallback, never SAM success.
  const shape=proposals[0],mw=shape?.w??Math.round(256*w/Math.max(w,h)),mh=shape?.h??Math.round(256*h/Math.max(w,h))
  for(const b of det.blobs) {
    if(segments.some(s=>s.color===b.name&&sampleMask(s,b.seed[0],b.seed[1],w,h)&&s.area*w*h/(s.w*s.h)>b.area*.4))continue
    const mask=rasterPoly(b.pts.map(([x,y])=>[x*mw/w,y*mh/h]),mw,mh),bb=bounds(mask,mw,mh)
    if(bb.area<1)continue
    segments.push({id:segments.length+1,w:mw,h:mh,mask,...bb,point:[b.seed[0]/w,b.seed[1]/h],score:0,stability:0,
      source:'colour-fallback',color:b.name,lab:b.lab,confidence:0,children:[],blobIds:[b.id],
      edgeSupport:boundarySupport({mask,w:mw,h:mh,...bb} as MaskProposal,rgba,w,h)})
  }
  // Fill enclosed hold holes for containment only, never for exported alpha.
  const filled=new Map(segments.map(s=>[s.id,{...s,mask:fillHoles(s.mask,s.w,s.h)}]))
  for(const child of segments) {
    const parents=segments.filter(p=>p.id!==child.id&&p.area>child.area*1.7&&p.area>p.w*p.h*.002&&
      overlap(filled.get(p.id)!,child)/Math.max(1,child.area)>.78).sort((a,b)=>a.area-b.area)
    if(parents[0]) {child.parent=parents[0].id;parents[0].children.push(child.id)}
  }
  // Ownership veto for graphics, roof fixtures and isolated wall patches. Keep
  // genuinely new nested masks only when their family has detector evidence.
  const meaningful=(s:Segment):boolean=>s.children.some(id=>{
    const c=segments.find(q=>q.id===id)!
    return !isNeutral(c.color)&&c.blobIds.length>0||meaningful(c)
  })
  const valid=new Set(segments.filter(s=>{
    if(!isNeutral(s.color)||s.area/(s.w*s.h)<=.05)return true
    const mounted=segments.filter(c=>c.parent===s.id&&!isNeutral(c.color)).reduce((a,c)=>a+c.area,0)
    // A large neutral sheet with only a few tiny specks, or other whole neutral
    // objects cut out of it, is wall context rather than a mounted support.
    return meaningful(s)&&mounted/s.area>.003&&(s.complexity??1)<1.8
  }).map(s=>s.id))
  const admitted=new Set(segments.filter(s=>valid.has(s.id)&&s.blobIds.length).map(s=>s.id))
  for(let pass=0;pass<segments.length;pass++) {
    let changed=false
    for(const s of segments)if(valid.has(s.id)&&!admitted.has(s.id)&&
      (s.children.some(id=>admitted.has(id))||s.parent&&admitted.has(s.parent))) {admitted.add(s.id);changed=true}
    if(!changed)break
  }
  const result=segments.filter(s=>admitted.has(s.id))
  for(const s of result){s.children=s.children.filter(id=>admitted.has(id));if(s.parent&&!admitted.has(s.parent))delete s.parent}
  return result
}

export function routeSegments(segments:Segment[],color:ColorKey) {
  const selected=segments.filter(s=>s.color===color)
  const supports=new Set<number>()
  for(const s of selected) {
    let parent=s.parent
    while(parent) {
      const p=segments.find(q=>q.id===parent)!
      if(p.color!==color&&p.area>s.area*2.5&&(p.source!=='colour-fallback'||!isNeutral(p.color)&&(p.edgeSupport??0)>.7))supports.add(p.id)
      parent=p.parent
    }
  }
  // A proposal may span disconnected texture fragments. The union is rendered
  // once; duplicates/overlaps never receive repeated cleanup or doubled opacity.
  return {selected,supports:segments.filter(s=>supports.has(s.id))}
}
