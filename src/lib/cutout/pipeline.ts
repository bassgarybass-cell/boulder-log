import { detectColors, type Detection } from '../colorClient'
import { rgb2lab, COLOR_INFO, type ColorKey } from '../colors'
import { blobToImg, canvasToBlob, scaledCopy } from '../image'
import { sam } from '../sam'
import { GEO_V, type GeoRoute, type GeoShape } from '../geo/types'
import type { Hold, Pt } from '../types'
import { holdBBox } from '../render'
import { selectCutoutSegments } from './selection'
import { wallLines } from '../geo/structure'
import { enrichDetection } from '../geo/enrich'
import { rasterPoly, components, traceComp, rdpClosed } from '../geo/raster'
import { assignSegments, isNeutral, routeSegments } from './assign'
import { sampleMask, suppress } from './masks'
import { smallDarkHolds, touchesRoute } from './rules'
import { refineMatte } from './matting'
import { cleanPixels } from './cleanup'
import { CUTOUT_V, type AmgResult, type CutoutAudit, type Segment } from './types'

export interface PreparedCutout {
  w:number; h:number; rgba:Uint8ClampedArray; det:Detection; segments:Segment[]; amg:AmgResult
  assignment:Pick<CutoutAudit,'rejected'|'refinements'>
  lines:GeoRoute['wall']
  timing:{embeddingMs:number;ownershipMs:number;amgMs:number;assignmentMs:number;preparationMs:number}
}
const cache=new Map<string,Promise<PreparedCutout>>()
let queue=Promise.resolve()

/** One embedding + one colour-independent grid pass per corrected photograph. */
export async function prepareCutout(photo:Blob):Promise<PreparedCutout> {
  const digest=await crypto.subtle.digest('SHA-256',await photo.arrayBuffer())
  const key='cutout-'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
  if(cache.has(key))return cache.get(key)!
  const job=queue.then(async()=>{
    const t0=performance.now(),img=await blobToImg(photo),source=scaledCopy(img,2048),w=source.width,h=source.height
    const rgba=source.getContext('2d',{willReadFrequently:true})!.getImageData(0,0,w,h).data
    let det=await detectColors(source,w)
    const te=performance.now()
    await sam.load();await sam.embed(key,await canvasToBlob(scaledCopy(source,1024),'image/png'))
    const embeddingMs=performance.now()-te,to=performance.now()
    det=await enrichDetection(det,w,h)
    const ownershipMs=performance.now()-to,ta=performance.now()
    const grid:Pt[]=[],side=16
    for(let y=0;y<side;y++)for(let x=0;x<side;x++)grid.push([(x+.5)/side,(y+.5)/side])
    const first=await sam.masks(grid,'grid',key)
    const kept=suppress(first.proposals)
    // Small colour blobs get their own query even inside a much larger mask.
    const extra=det.blobs.filter(b=>!kept.some(p=>sampleMask(p,...b.seed,w,h)&&
      p.area*w*h/(p.w*p.h)<b.area*2.5&&p.area*w*h/(p.w*p.h)>b.area*.45))
    const dark=smallDarkHolds(det.rgba,det.w,det.h)
    const darkPoints=dark.filter(p=>!kept.some(q=>sampleMask(q,p.point[0]*w,p.point[1]*h,w,h)&&q.area/q.w/q.h<.004))
    const prompts:Pt[]=[...extra.map(b=>[b.seed[0]/w,b.seed[1]/h] as Pt),...darkPoints.map(p=>p.point)]
    const second=prompts.length?await sam.masks(prompts,'colour-prompt',key):{proposals:[],ms:0,rawCandidates:0}
    const proposals=suppress([...kept,...second.proposals]),amgMs=performance.now()-ta,ts=performance.now()
    const assignment:PreparedCutout['assignment']={rejected:[],refinements:[]}
    const segments=assignSegments(proposals,det,rgba,w,h,assignment)
    const lines={lines:wallLines({rgba,w,h},det.blobs.map(b=>b.pts)).slice(0,3),volumes:[],ms:0}
    return {w,h,rgba,det,segments,lines,assignment,amg:{proposals,gridPrompts:grid.length,extraPrompts:prompts.length,
      decoderMs:first.ms+second.ms,rawCandidates:first.rawCandidates+second.rawCandidates},
      timing:{embeddingMs,ownershipMs,amgMs,assignmentMs:performance.now()-ts,preparationMs:performance.now()-t0}}
  })
  queue=job.then(()=>{},()=>{})
  cache.set(key,job)
  if(cache.size>2)cache.delete(cache.keys().next().value!)
  void job.catch(()=>cache.delete(key))
  return job
}

/** High-resolution colour edge gate, inside a narrow SAM neighbourhood only.
 * Chalk and shadows inside confident material are preserved; foreign saturated
 * objects are removed even when a support surrounds them. */
function matteFor(prep:PreparedCutout,selected:Segment[],supports:Segment[],color:ColorKey,linesOnly:boolean) {
  const {w,h,rgba}=prep,n=w*h,mask=new Float32Array(n),neutral=new Uint8Array(n),core=new Uint8Array(n)
  const excluded=new Uint8Array(n)
  for(const p of prep.det.excluded??[])rasterPoly(p,w,h,excluded)
  const all=[...(linesOnly?[]:supports),...selected]
  const routeLabs=selected.filter(s=>!isNeutral(s.color)).map(s=>s.lab)
  for(const s of all) {
    const support=s.color!==color,unit=Math.max(w/s.w,h/s.h),pad=Math.ceil(unit*1.7)
    const x0=Math.max(0,Math.floor(s.box[0]*w/s.w)-pad),y0=Math.max(0,Math.floor(s.box[1]*h/s.h)-pad)
    const x1=Math.min(w,Math.ceil(s.box[2]*w/s.w)+pad),y1=Math.min(h,Math.ceil(s.box[3]*h/s.h)+pad)
    const chromatic=!isNeutral(s.color),angle=Math.atan2(s.lab[2],s.lab[1])
    const verified=!support&&s.source!=='colour-fallback'&&s.source!=='dark-contrast'&&s.score>.85&&s.blobIds.some(id=>prep.det.blobs.some(b=>b.id===id&&b.name===s.color))
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++) {
      const i=y*w+x,mx=Math.min(s.w-1,Math.floor(x*s.w/w)),my=Math.min(s.h-1,Math.floor(y*s.h/h)),mi=my*s.w+mx
      const inside=s.mask[mi]
      let nearby=!!inside,deep=!!inside
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const v=s.mask[Math.max(0,Math.min(s.h-1,my+dy))*s.w+Math.max(0,Math.min(s.w-1,mx+dx))]
        nearby||=!!v;deep&&=!!v
      }
      if(!nearby||excluded[i]&&!(verified||s.independent&&s.source!=='dark-contrast'))continue
      const lab=rgb2lab(rgba[i*4],rgba[i*4+1],rgba[i*4+2]),C=Math.hypot(lab[1],lab[2])
      const hue=Math.atan2(lab[2],lab[1]),match=Math.cos(hue-angle)>.90&&C>Math.max(10,Math.hypot(s.lab[1],s.lab[2])*.45)
      let keep=!!inside
      if(chromatic)keep=match||(deep&&C<10&&lab[0]>s.lab[0]-12)
      // Neutral support: prevent recolouring or carrying unrelated coloured holds.
      if(support&&C>(chromatic?20:32)&&!match&&!routeLabs.some(v=>Math.cos(hue-Math.atan2(v[2],v[1]))>.90))keep=false
      if(!support&&!chromatic&&C>20)keep=false
      if(keep) {
        mask[i]=1;if(isNeutral(s.color)||support)neutral[i]=1;else neutral[i]=0
        const confident=chromatic?match&&C>Math.hypot(s.lab[1],s.lab[2])*.7&&lab[0]>s.lab[0]-12:s.color==='black'?lab[0]<38:Math.abs(lab[0]-s.lab[0])<14
        if(deep&&confident)core[i]=1
      }
    }
  }
  return {mask,neutral,core}
}
const canvas=(w:number,h:number)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}

export async function renderCutout(prep:PreparedCutout,color:ColorKey,key:string,holds?:Hold[],linesOnly=false):Promise<{geo:GeoRoute;audit:CutoutAudit;alpha:HTMLCanvasElement}> {
  const t0=performance.now(),{w,h}=prep
  const grouped=routeSegments(prep.segments,color)
  const selected=selectCutoutSegments(grouped.selected,holds,w,h)
  const ids=new Set(selected.map(s=>s.id))
  const supports=grouped.supports.filter(s=>s.children.some(id=>ids.has(id)||prep.segments.find(q=>q.id===id)?.children.some(id=>ids.has(id)))||selected.some(child=>touchesRoute(s,child)))
  const {mask,neutral,core}=matteFor(prep,selected,supports,color,linesOnly)
  const {alpha,foreground:estimated}=refineMatte(prep.rgba,mask,w,h,Math.max(3,Math.round(Math.max(w,h)/256)),core)
  const hex=COLOR_INFO[color].hex,routeRgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  const pixels=cleanPixels(prep.rgba,alpha,w,h,routeRgb,neutral,estimated),foreground=canvas(w,h),ctx=foreground.getContext('2d')!
  ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>,w,h),0,0)
  const matte=canvas(w,h),md=matte.getContext('2d')!.createImageData(w,h)
  for(let i=0;i<alpha.length;i++){md.data[i*4]=md.data[i*4+1]=md.data[i*4+2]=255;md.data[i*4+3]=Math.round(alpha[i]*255)}
  matte.getContext('2d')!.putImageData(md,0,0)
  const out=canvas(w,h),oc=out.getContext('2d')!,scale=Math.max(w,h)/1000
  if(linesOnly) {
    oc.strokeStyle='rgba(238,235,228,.45)';oc.lineWidth=scale
    for(const support of supports) {
      const cc=components(support.mask,support.w,support.h)
      for(let id=1;id<=cc.n;id++) {
        if(cc.areas[id]<4)continue
        const points=rdpClosed(traceComp(cc.lab,id,support.w,support.h),1.2)
        oc.beginPath();points.forEach(([x,y],i)=>{const a=(x+.5)*w/support.w,b=(y+.5)*h/support.h;if(i)oc.lineTo(a,b);else oc.moveTo(a,b)})
        oc.closePath();oc.stroke()
      }
    }
  }
  // Export only photographic foreground; decorative rims would reintroduce halos.
  oc.drawImage(foreground,0,0)
  const items=[...selected,...supports],shapes:GeoShape[]=items.map(s=>({id:`mask-${s.id}`,kind:s.color!==color?'support':s.children.length||s.area/(s.w*s.h)>.006?'vol':'hold',
    d:'',regions:[],bolts:[],routeColor:s.color===color,bb:s.box.map((v,i)=>v*(i%2?h/s.h:w/s.w)) as [number,number,number,number]}))
  // Match only explicitly authored start/top markers to their nearest cutout.
  for(const hold of holds??[])if(hold.role==='start'||hold.role==='top') {
    const bb=holdBBox(hold),cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2
    const shape=shapes.filter(s=>s.kind!=='support').sort((a,b)=>Math.hypot((a.bb[0]+a.bb[2])/2-cx,(a.bb[1]+a.bb[3])/2-cy)-Math.hypot((b.bb[0]+b.bb[2])/2-cx,(b.bb[1]+b.bb[3])/2-cy))[0]
    if(shape)shape.id=hold.id
  }
  const audit:CutoutAudit={version:CUTOUT_V,gridPrompts:prep.amg.gridPrompts,extraPrompts:prep.amg.extraPrompts,rawCandidates:prep.amg.rawCandidates,
    segments:prep.segments.length,selected:selected.map(s=>s.id),supports:supports.map(s=>s.id),fallback:selected.filter(s=>s.source==='colour-fallback'||s.source==='dark-contrast').map(s=>s.id),
    hierarchy:items.map(({id,color,parent,children,source,score,stability,box})=>({id,color,parent,children,source,score,stability,box})),
    timing:{embeddingMs:prep.timing.embeddingMs,ownershipMs:prep.timing.ownershipMs,amgMs:prep.timing.amgMs,assignmentMs:prep.timing.assignmentMs,cleanupMs:performance.now()-t0,totalMs:prep.timing.preparationMs+performance.now()-t0},
    ...prep.assignment,
    warnings:['AMG proposals are not semantic hold detections; containment is not proof of physical support.',...(selected.some(s=>s.source==='colour-fallback')?['Unresolved SAM objects use explicitly labelled colour-mask fallback.']:[])]}
  const geo:GeoRoute={v:GEO_V,key,w,h,shapes,dots:[],dotR:0,lattice:false,ms:performance.now()-t0,style:'cutout',
    cutout:{image:out.toDataURL('image/png'),audit},wall:prep.lines}
  return {geo,audit,alpha:matte}
}
