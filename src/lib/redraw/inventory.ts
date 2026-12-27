import type { Segment, MaskProposal } from '../cutout/types'
import type { PreparedCutout } from '../cutout/pipeline'
import { isNeutral, boundarySupport } from '../cutout/assign'
import { fillHoles, overlap, sampleMask } from '../cutout/masks'
import { edgeComplexity } from '../cutout/quality'
import { rgb2lab } from '../colors'
import { quantile } from '../colorfirst/fields'

export interface PatchEvidence {purity:number;chroma:number;stability:number;edge:number;fill:number;aspect:number;fallback:boolean;areaFraction:number}
export function rejectPatch(v:PatchEvidence):string|undefined {
  if(v.purity<(v.areaFraction>.001?.38:.20))return 'insufficient chromatic material inside mask'
  if(v.chroma<10&&v.fallback)return 'pale colour-only patch without an independent mask'
  if(v.aspect>9&&v.fill<.45)return 'thin tape or lettering-like region'
  if(!v.fallback&&v.stability<.86&&v.edge<.6)return 'unstable mask without a supported boundary'
}
function material(p:MaskProposal,prep:PreparedCutout,target?:Segment) {
  const labs:number[][]=[]
  for(let i=0;i<p.mask.length;i++)if(p.mask[i]) {
    const x=Math.min(prep.w-1,Math.floor((i%p.w+.5)*prep.w/p.w)),y=Math.min(prep.h-1,Math.floor((Math.floor(i/p.w)+.5)*prep.h/p.h)),j=(y*prep.w+x)*4
    labs.push(rgb2lab(prep.rgba[j],prep.rgba[j+1],prep.rgba[j+2]))
  }
  const lab=[0,1,2].map(k=>quantile(labs.map(v=>v[k]),.5)) as [number,number,number]
  const C=target?Math.hypot(target.lab[1],target.lab[2]):Math.hypot(lab[1],lab[2]),angle=Math.atan2((target?.lab??lab)[2],(target?.lab??lab)[1])
  const purity=labs.filter(v=>Math.hypot(v[1],v[2])>Math.max(8,C*.42)&&Math.cos(Math.atan2(v[2],v[1])-angle)>.88).length/Math.max(1,labs.length)
  return {lab,purity,chroma:C,dark:labs.filter(v=>v[0]<38&&Math.hypot(v[1],v[2])<24).length/Math.max(1,labs.length),spread:quantile(labs.map(v=>v[0]),.85)-quantile(labs.map(v=>v[0]),.15)}
}
export interface InventoryAudit {rejected:{id:number;reason:string;purity:number}[];recovered:number[];reassigned:{id:number;from:string;to:string}[];adjacent:number[]}
export function refineInventory(prep:PreparedCutout) {
  const audit:InventoryAudit={rejected:[],recovered:[],reassigned:[],adjacent:[]}
  let segments=prep.segments.map(s=>({...s,children:[...s.children]}))
  segments=segments.filter(s=>{
    const m=material(s,prep,s),bw=s.box[2]-s.box[0],bh=s.box[3]-s.box[1]
    if(!isNeutral(s.color)) {
      const reason=rejectPatch({purity:m.purity,chroma:m.chroma,stability:s.stability,edge:s.edgeSupport??0,fill:s.area/(bw*bh),aspect:Math.max(bw/bh,bh/bw),fallback:s.source==='colour-fallback',areaFraction:s.area/(s.w*s.h)})
      if(reason){audit.rejected.push({id:s.id,reason,purity:m.purity});return false}
    }else if(s.color==='grey'&&m.dark>.58&&s.area/(s.w*s.h)>.002) {
      audit.reassigned.push({id:s.id,from:s.color,to:'black'});s.color='black'
    }
    return true
  })
  // Recover real bounded SAM carriers rejected by the colour-only admission
  // graph. A child and a native edge are both required; a wall sheet cannot pass.
  let next=Math.max(0,...prep.segments.map(s=>s.id))+1
  for(const p of prep.amg.proposals) {
    const ratio=p.area/(p.w*p.h),[x0,y0,x1,y1]=p.box,sides=Number(x0<2)+Number(y0<2)+Number(x1>=p.w-1)+Number(y1>=p.h-1)
    if(ratio<.002||ratio>.12||sides>=2||p.score<.8||p.stability<.9||edgeComplexity(p)>1.6)continue
    if(segments.some(s=>s.area>p.area*.7&&overlap(s,p)/p.area>.75))continue
    const filled={...p,mask:fillHoles(p.mask,p.w,p.h)}
    const mounted=segments.filter(s=>!isNeutral(s.color)&&s.area<p.area*.15&&overlap(filled,s)/s.area>.70)
    if(!mounted.length)continue
    const m=material(p,prep),edge=boundarySupport(p,prep.rgba,prep.w,prep.h,p.score>.9&&p.stability>.95?12:25)
    if(Math.hypot(m.lab[1],m.lab[2])>22||edge<.48||m.spread<7)continue
    const color=m.dark>.58?'black':'grey'
    segments.push({...p,id:next,color,lab:m.lab,edgeSupport:edge,confidence:p.score*p.stability,children:[],blobIds:[]})
    audit.recovered.push(next++)
  }
  // Rebuild ownership after rejections/recovery, so children of a rejected
  // combined patch still belong to their real, larger neutral carrier.
  const filled=new Map(segments.map(s=>[s.id,{...s,mask:fillHoles(s.mask,s.w,s.h)}]))
  for(const s of segments){s.children=[];delete s.parent}
  for(const child of segments) {
    const parents=segments.filter(p=>p.id!==child.id&&p.area>child.area*1.7&&p.area>p.w*p.h*.002&&overlap(filled.get(p.id)!,child)/child.area>.72).sort((a,b)=>a.area-b.area)
    let parent=parents[0]
    if(!parent&&!isNeutral(child.color)) {
      parent=segments.filter(p=>isNeutral(p.color)&&p.area>child.area*8&&(p.edgeSupport??0)>.70).find(p=>{
        let hit=0,n=0
        for(let i=0;i<child.mask.length;i++)if(child.mask[i]) {
          n++;const x=(i%child.w+.5)*prep.w/child.w,y=(Math.floor(i/child.w)+.5)*prep.h/child.h,r=prep.w/p.w*1.5
          if([[0,0],[r,0],[-r,0],[0,r],[0,-r]].some(([dx,dy])=>sampleMask(p,x+dx,y+dy,prep.w,prep.h)))hit++
        }
        return hit/Math.max(1,n)>.85
      })!
      if(parent)audit.adjacent.push(child.id)
    }
    if(parent){child.parent=parent.id;parent.children.push(child.id)}
  }
  return {segments,inventory:audit}
}
