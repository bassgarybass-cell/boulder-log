import { holdDist, nameColor, rgb2lab, type ColorKey } from '../colors'
import type { Detection } from '../colorClient'
import { rasterPoly } from '../geo/raster'
import { bounds, fillHoles, overlap, sampleMask, suppress } from './masks'
import type { CutoutAudit, MaskProposal, Segment } from './types'
import { shinyBlack, splitColour, touchesRoute, wallEnvelope, withinWall, wallRegionRejection } from './rules'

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

export function assignSegments(proposals:MaskProposal[],det:Detection,rgba:Uint8ClampedArray,w:number,h:number,audit:Pick<CutoutAudit,'rejected'|'refinements'>={rejected:[],refinements:[]}) {
  const segments:Segment[]=[],exterior:MaskProposal[]=[]
  const envelope=wallEnvelope(det.blobs.filter(b=>!isNeutral(b.name)&&Math.hypot(b.lab[1],b.lab[2])>25&&b.lab[0]<80).flatMap(b=>b.pts))
  let candidate=0
  for(const raw of suppress(proposals)) {
    const p={...raw,id:++candidate}
    const reject=(reason:string,color?:Segment['color'])=>audit.rejected.push({id:p.id,source:p.source,color,reason,box:p.box})
    const samples:number[][]=[],votes=new Map<number,number>()
    for(let y=p.box[1]+1;y<p.box[3]-1;y++)for(let x=p.box[0]+1;x<p.box[2]-1;x++) {
      const i=y*p.w+x
      if(!p.mask[i]||!p.mask[i-1]||!p.mask[i+1]||!p.mask[i-p.w]||!p.mask[i+p.w])continue
      const fx=Math.min(w-1,Math.floor((x+.5)*w/p.w)),fy=Math.min(h-1,Math.floor((y+.5)*h/p.h)),j=(fy*w+fx)*4
      const lab=rgb2lab(rgba[j],rgba[j+1],rgba[j+2])
      if(lab[0]<97)samples.push(lab)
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
    const darkFraction=samples.filter(l=>l[0]<28&&Math.hypot(l[1],l[2])<16).length/samples.length
    const blackVotes=owners.filter(b=>b.name==='black').reduce((n,b)=>n+(votes.get(b.id)??0),0)/samples.length
    if(isNeutral(color)&&shinyBlack(lab,darkFraction,blackVotes)) {
      if(color!=='black')audit.refinements.push({id:p.id,action:'shiny-black-merge'})
      color='black'
    }
    const chroma=Math.hypot(lab[1],lab[2])
    // A yellow cast on grey material is not a yellow hold: compare against the
    // existing route's robust colour prototypes before establishing hierarchy.
    const prototypes=det.blobs.filter(b=>b.name===color).map(b=>Math.hypot(b.lab[1],b.lab[2]))
    if(!isNeutral(color)&&chroma<24&&chroma<median(prototypes)*.48)color='grey'
    const edgeSupport=boundarySupport(p,rgba,w,h)
    const wallReason=wallRegionRejection(p,lab,color)
    if(wallReason){
      reject(wallReason,color)
      if(wallReason==='border-connected-wall-region'&&!det.blobs.some(b=>!isNeutral(b.name)&&Math.hypot(b.lab[1],b.lab[2])>35&&b.lab[0]<85&&sampleMask(p,...b.seed,w,h)))exterior.push(p)
      continue
    }
    if((isNeutral(color)||chroma<24)&&edgeSupport<.48){reject('weak-material-boundary',color);continue}
    const ratio=p.area/(p.w*p.h),bw=(p.box[2]-p.box[0])/p.w,bh=(p.box[3]-p.box[1])/p.h
    // Broad border-touching neutral sheets are wall/background, not supports.
    if(isNeutral(color)&&(ratio>.05||bw>.86||bh>.86)){reject('broad-neutral-panel',color);continue}
    // A tiny neutral proposal needs independent detector evidence (bolts are not holds).
    if(color==='black'&&ratio>.025&&!owners.some(b=>b.name==='black')){reject('large-dark-region-without-material-owner',color);continue}
    const materialOwner=owners.some(b=>b.name===color)
    const volumeEvidence=owners.some(b=>b.name===color&&b.volume)
    const independent=color==='black'&&p.score>.85&&p.source!=='dark-contrast'&&darkFraction>.58&&edgeSupport>.60&&ratio>.00018&&ratio<.003&&Math.max(bw,bh)/Math.max(.001,Math.min(bw,bh))<2.8&&p.area/((p.box[2]-p.box[0])*(p.box[3]-p.box[1]))>.30
    if(independent&&!materialOwner&&!withinWall([(p.box[0]+p.box[2])/2*w/p.w,(p.box[1]+p.box[3])/2*h/p.h],envelope,Math.max(w,h)*.015)){reject('outside-detected-wall-envelope',color);continue}
    if(isNeutral(color)&&ratio<.001&&!owners.length&&!independent){reject('tiny-neutral-without-hold-evidence',color);continue}
    if(!isNeutral(color)&&!owners.length&&ratio<.00018){reject('tiny-colour-without-owner',color);continue}
    if(p.source==='dark-contrast'&&segments.some(s=>s.color===color&&overlap(p,s)/p.area>.65)){reject('covered-dark-candidate',color);continue}
    const split=splitColour(p,color,lab,rgba,w,h),bb=bounds(split.mask,p.w,p.h)
    if(bb.area<3){reject('foreign-colour-only',color);continue}
    if(split.removed)audit.refinements.push({id:p.id,action:'foreign-colour-split',pixels:split.removed})
    segments.push({...p,mask:split.mask,...bb,color,lab,darkFraction,independent,materialOwner,volumeEvidence,supportMask:p.mask,confidence:p.score*p.stability,edgeSupport,children:[],blobIds:owners.map(b=>b.id)})
  }
  // Uncovered detector blobs are explicitly labelled fallback, never SAM success.
  const shape=proposals[0],mw=shape?.w??Math.round(256*w/Math.max(w,h)),mh=shape?.h??Math.round(256*h/Math.max(w,h))
  for(const b of det.blobs) {
    if(segments.some(s=>s.color===b.name&&sampleMask(s,b.seed[0],b.seed[1],w,h)&&s.area*w*h/(s.w*s.h)>b.area*.4))continue
    const mask=rasterPoly(b.pts.map(([x,y])=>[x*mw/w,y*mh/h]),mw,mh),bb=bounds(mask,mw,mh)
    if(bb.area<1)continue
    const fallback={id:++candidate,w:mw,h:mh,mask,...bb,point:[b.seed[0]/w,b.seed[1]/h] as [number,number],score:0,stability:0,source:'colour-fallback' as const}
    const reason=wallRegionRejection(fallback,b.lab,b.name)
    if(reason){audit.rejected.push({id:fallback.id,source:fallback.source,color:b.name,reason,box:bb.box});continue}
    segments.push({id:fallback.id,w:mw,h:mh,mask,...bb,point:[b.seed[0]/w,b.seed[1]/h],score:0,stability:0,
      source:'colour-fallback',color:b.name,lab:b.lab,materialOwner:true,volumeEvidence:b.volume,confidence:0,children:[],blobIds:[b.id]})
  }
  // Fill enclosed hold holes for containment only, never for exported alpha.
  const filled=new Map(segments.map(s=>{
    const mask=fillHoles(s.supportMask??s.mask,s.w,s.h)
    return [s.id,{...s,mask,...bounds(mask,s.w,s.h)}] as const
  }))
  for(const child of segments) {
    const parents=segments.filter(p=>p.id!==child.id&&p.area>child.area*1.7&&p.area>p.w*p.h*.002&&
      overlap(filled.get(p.id)!,child)/Math.max(1,child.area)>.78).sort((a,b)=>a.area-b.area)
    if(parents[0]) {child.parent=parents[0].id;parents[0].children.push(child.id)}
  }
  // Ownership veto for graphics, roof fixtures and isolated wall patches. Keep
  // genuinely new nested masks only when their family has detector evidence.
  const outsideWall=new Set(segments.filter(s=>exterior.some(p=>p.area>s.area*1.5&&overlap(p,s)/s.area>.8)).map(s=>s.id))
  const admitted=new Set(segments.filter(s=>!outsideWall.has(s.id)&&(s.blobIds.length||s.independent)).map(s=>s.id))
  for(let pass=0;pass<segments.length;pass++) {
    let changed=false
    for(const s of segments)if(!admitted.has(s.id)&&!outsideWall.has(s.id)&&
      (s.children.some(id=>admitted.has(id))||s.parent&&admitted.has(s.parent))) {admitted.add(s.id);changed=true}
    if(!changed)break
  }
  for(const s of segments)if(!admitted.has(s.id))audit.rejected.push({id:s.id,source:s.source,color:s.color,reason:outsideWall.has(s.id)?'inside-exterior-background':'no-hold-or-mounted-route-evidence',box:s.box})
  const result=segments.filter(s=>admitted.has(s.id))
  for(const s of result){s.children=s.children.filter(id=>admitted.has(id));if(s.parent&&!admitted.has(s.parent))delete s.parent}
  return result
}

export function routeSegments(segments:Segment[],color:ColorKey) {
  const selected=segments.filter(s=>s.color===color)
  const supports=new Set<number>()
  for(const s of selected) {
    // A hold at the silhouette edge may touch rather than be enclosed.
    for(const p of segments)if(s.materialOwner&&(s.area>s.w*s.h*.00015||['grey','white'].includes(p.color))&&p.id!==s.id&&p.color!==color&&p.area>s.area*2&&(p.volumeEvidence&&p.area>p.w*p.h*.002||['grey','white'].includes(p.color)&&p.area>p.w*p.h*.006)&&p.source!=='colour-fallback'&&touchesRoute(p,s,['grey','white'].includes(p.color) ? .12 : .65))supports.add(p.id)
    let parent=s.parent
    while(parent) {
      const p=segments.find(q=>q.id===parent)!
      if(p.color!==color&&p.area>s.area*2.5&&(p.volumeEvidence||isNeutral(p.color)&&p.area>p.w*p.h*.006)&&p.source!=='colour-fallback')supports.add(p.id)
      parent=p.parent
    }
  }
  // A proposal may span disconnected texture fragments. The union is rendered
  // once; duplicates/overlaps never receive repeated cleanup or doubled opacity.
  return {selected,supports:segments.filter(s=>supports.has(s.id))}
}
