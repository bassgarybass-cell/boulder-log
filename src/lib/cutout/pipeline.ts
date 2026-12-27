import { detectColors, type Detection } from '../colorClient'
import { rgb2lab, COLOR_INFO, type ColorKey } from '../colors'
import { blobToImg, canvasToBlob, scaledCopy } from '../image'
import { sam } from '../sam'
import { GEO_V, type GeoRoute, type GeoShape } from '../geo/types'
import type { Hold, Pt } from '../types'
import { holdBBox } from '../render'
import { wallLines } from '../geo/structure'
import { rasterPoly, components, traceComp, rdpClosed } from '../geo/raster'
import { assignSegments, isNeutral, routeSegments } from './assign'
import { sampleMask, suppress } from './masks'
import { cleanPixels, guidedAlpha } from './cleanup'
import { CUTOUT_V, type AmgResult, type CutoutAudit, type Segment } from './types'

export interface PreparedCutout {
  w:number; h:number; rgba:Uint8ClampedArray; det:Detection; segments:Segment[]; amg:AmgResult
  lines:GeoRoute['wall']
  timing:{embeddingMs:number;amgMs:number;assignmentMs:number;preparationMs:number}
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
    const det=await detectColors(source,w)
    const te=performance.now()
    await sam.load();await sam.embed(key,await canvasToBlob(scaledCopy(source,1024),'image/png'))
    const embeddingMs=performance.now()-te,ta=performance.now()
    const grid:Pt[]=[],side=8
    for(let y=0;y<side;y++)for(let x=0;x<side;x++)grid.push([(x+.5)/side,(y+.5)/side])
    const first=await sam.masks(grid,'grid',key)
    const kept=suppress(first.proposals)
    // Small colour blobs get their own query even inside a much larger mask.
    const extra=det.blobs.filter(b=>!kept.some(p=>sampleMask(p,...b.seed,w,h)&&
      p.area*w*h/(p.w*p.h)<b.area*2.5&&p.area*w*h/(p.w*p.h)>b.area*.45))
    const second=extra.length?await sam.masks(extra.map(b=>[b.seed[0]/w,b.seed[1]/h]),'colour-prompt',key):{proposals:[],ms:0,rawCandidates:0}
    const union=suppress([...kept,...second.proposals])
    // Probe just outside uncovered chromatic holds. This finds narrow supporting
    // faces missed by a coarse independent grid without re-encoding any crop.
    const probes:Pt[]=[],cells=new Set<string>()
    for(const b of det.blobs) {
      if(isNeutral(b.name)||b.area>w*h*.006)continue
      if(union.some(p=>sampleMask(p,...b.seed,w,h)&&p.area*w*h/(p.w*p.h)>b.area*3&&p.area/(p.w*p.h)<.22))continue
      const r=Math.max(8,Math.sqrt(b.area)*1.4)
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const x=(b.seed[0]+dx*r)/w,y=(b.seed[1]+dy*r)/h,cell=`${Math.floor(x*128)},${Math.floor(y*128)}`
        if(x<=0||x>=1||y<=0||y>=1||cells.has(cell))continue
        cells.add(cell);probes.push([x,y])
      }
    }
    const third=probes.length?await sam.masks(probes,'support-prompt',key):{proposals:[],ms:0,rawCandidates:0}
    let proposals=suppress([...union,...third.proposals])
    const interim=assignSegments(proposals,det,rgba,w,h),refine:Pt[]=[]
    const unresolved=det.blobs.filter(b=>!isNeutral(b.name)&&b.area<w*h*.002&&!interim.some(p=>
      p.source!=='colour-fallback'&&p.color!==b.name&&p.area/(p.w*p.h)>.003&&sampleMask(p,...b.seed,w,h)))
    // Subdivide coarse cells only near unsupported small holds. Distant wall
    // pixels are never decoded just to complete a dense 16x16 grid.
    for(let gy=0;gy<16;gy++)for(let gx=0;gx<16;gx++) {
      const x=(gx+.5)/16,y=(gy+.5)/16
      if(!unresolved.some(b=>Math.hypot(x-b.seed[0]/w,y-b.seed[1]/h)<.11))continue
      const cell=`${Math.floor(x*128)},${Math.floor(y*128)}`
      if(!cells.has(cell)){cells.add(cell);refine.push([x,y])}
    }
    // A colour blob can contain several touching holds. Checking only its seed
    // misses the other lobes: probe substantial residual connected components.
    const mw=proposals[0]?.w??256,mh=proposals[0]?.h??256
    for(const b of det.blobs) {
      if(isNeutral(b.name))continue
      const covered=new Uint8Array(mw*mh)
      for(const p of interim)if(p.color===b.name&&p.source!=='colour-fallback')for(let i=0;i<covered.length;i++)if(p.mask[i])covered[i]=1
      const residual=rasterPoly(b.pts.map(([x,y])=>[x*mw/w,y*mh/h]),mw,mh)
      for(let y=0;y<mh;y++)for(let x=0;x<mw;x++)if(residual[y*mw+x]) {
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(covered[Math.max(0,Math.min(mh-1,y+dy))*mw+Math.max(0,Math.min(mw-1,x+dx))])residual[y*mw+x]=0
      }
      const cc=components(residual,mw,mh)
      for(let id=1;id<=cc.n;id++)if(cc.areas[id]>=Math.max(4,b.area*mw*mh/(w*h)*.06)) {
        let sx=0,sy=0
        for(let i=0;i<cc.lab.length;i++)if(cc.lab[i]===id){sx+=i%mw;sy+=Math.floor(i/mw)}
        sx/=cc.areas[id];sy/=cc.areas[id]
        let best=-1,distance=Infinity
        for(let i=0;i<cc.lab.length;i++)if(cc.lab[i]===id) {
          const d=(i%mw-sx)**2+(Math.floor(i/mw)-sy)**2
          if(d<distance){distance=d;best=i}
        }
        const x=(best%mw+.5)/mw,y=(Math.floor(best/mw)+.5)/mh,cell=`${Math.floor(x*128)},${Math.floor(y*128)}`
        if(!cells.has(cell)){cells.add(cell);refine.push([x,y])}
      }
    }
    const fourth=refine.length?await sam.masks(refine,'support-prompt',key):{proposals:[],ms:0,rawCandidates:0}
    proposals=suppress([...proposals,...fourth.proposals])
    const amgMs=performance.now()-ta,ts=performance.now(),segments=assignSegments(proposals,det,rgba,w,h)
    const lines={lines:wallLines({rgba,w,h},det.blobs.map(b=>b.pts)).slice(0,3),volumes:[],ms:0}
    return {w,h,rgba,det,segments,lines,amg:{proposals,gridPrompts:grid.length,extraPrompts:extra.length,supportPrompts:probes.length+refine.length,
      decoderMs:first.ms+second.ms+third.ms+fourth.ms,rawCandidates:first.rawCandidates+second.rawCandidates+third.rawCandidates+fourth.rawCandidates},
      timing:{embeddingMs,amgMs,assignmentMs:performance.now()-ts,preparationMs:performance.now()-t0}}
  })
  queue=job.then(()=>{},()=>{})
  cache.set(key,job)
  if(cache.size>2)cache.delete(cache.keys().next().value!)
  void job.catch(()=>cache.delete(key))
  return job
}

function selectedByUser(s:Segment,holds:Hold[],w:number,h:number) {
  return holds.some(hold=>{
    if(hold.kind==='poly'&&hold.seed&&sampleMask(s,...hold.seed,w,h))return true
    const bb=holdBBox(hold),cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2
    return sampleMask(s,cx,cy,w,h)&&s.area*w*h/(s.w*s.h)<(bb.x1-bb.x0)*(bb.y1-bb.y0)*3
  })
}

/** High-resolution colour edge gate, inside a narrow SAM neighbourhood only.
 * Chalk and shadows inside confident material are preserved; foreign saturated
 * objects are removed even when a support surrounds them. */
function matteFor(prep:PreparedCutout,selected:Segment[],supports:Segment[],color:ColorKey,linesOnly:boolean) {
  const {w,h,rgba}=prep,n=w*h,mask=new Float32Array(n),neutral=new Uint8Array(n)
  const excluded=new Uint8Array(n)
  for(const p of prep.det.excluded??[])rasterPoly(p,w,h,excluded)
  const all=[...(linesOnly?[]:supports),...selected]
  const routeLabs=selected.filter(s=>!isNeutral(s.color)).map(s=>s.lab)
  for(const s of all) {
    const support=s.color!==color,unit=Math.max(w/s.w,h/s.h),pad=Math.ceil(unit*1.7)
    const x0=Math.max(0,Math.floor(s.box[0]*w/s.w)-pad),y0=Math.max(0,Math.floor(s.box[1]*h/s.h)-pad)
    const x1=Math.min(w,Math.ceil(s.box[2]*w/s.w)+pad),y1=Math.min(h,Math.ceil(s.box[3]*h/s.h)+pad)
    const chromatic=!isNeutral(s.color),angle=Math.atan2(s.lab[2],s.lab[1])
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++) {
      const i=y*w+x,mx=Math.min(s.w-1,Math.floor(x*s.w/w)),my=Math.min(s.h-1,Math.floor(y*s.h/h)),mi=my*s.w+mx
      const inside=s.mask[mi]
      let nearby=!!inside,deep=!!inside
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const v=s.mask[Math.max(0,Math.min(s.h-1,my+dy))*s.w+Math.max(0,Math.min(s.w-1,mx+dx))]
        nearby||=!!v;deep&&=!!v
      }
      if(!nearby||excluded[i])continue
      const lab=rgb2lab(rgba[i*4],rgba[i*4+1],rgba[i*4+2]),C=Math.hypot(lab[1],lab[2])
      const hue=Math.atan2(lab[2],lab[1]),match=Math.cos(hue-angle)>.90&&C>Math.max(10,Math.hypot(s.lab[1],s.lab[2])*.45)
      let keep=!!inside
      if(chromatic)keep=match||(deep&&C<10&&lab[0]>s.lab[0]-12)
      // Neutral support: prevent recolouring or carrying unrelated coloured holds.
      if(support&&C>(chromatic?20:32)&&!match&&!routeLabs.some(v=>Math.cos(hue-Math.atan2(v[2],v[1]))>.90))keep=false
      if(!support&&!chromatic&&C>32)keep=false
      if(keep) {mask[i]=1;if(isNeutral(s.color)||support)neutral[i]=1;else neutral[i]=0}
    }
  }
  return {mask,neutral}
}
const canvas=(w:number,h:number)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}

export async function renderCutout(prep:PreparedCutout,color:ColorKey,key:string,holds?:Hold[],linesOnly=false):Promise<{geo:GeoRoute;audit:CutoutAudit;alpha:HTMLCanvasElement}> {
  const t0=performance.now(),{w,h}=prep
  const grouped=routeSegments(prep.segments,color)
  const selected=holds?grouped.selected.filter(s=>selectedByUser(s,holds,w,h)):grouped.selected
  const ids=new Set(selected.map(s=>s.id))
  const supports=grouped.supports.filter(s=>s.children.some(id=>ids.has(id)||prep.segments.find(q=>q.id===id)?.children.some(id=>ids.has(id))))
  const {mask,neutral}=matteFor(prep,selected,supports,color,linesOnly)
  const alpha=guidedAlpha(prep.rgba,mask,w,h,Math.max(3,Math.round(Math.max(w,h)/256)))
  const hex=COLOR_INFO[color].hex,routeRgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  const pixels=cleanPixels(prep.rgba,alpha,w,h,routeRgb,neutral),foreground=canvas(w,h),ctx=foreground.getContext('2d')!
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
  oc.save();oc.shadowColor='rgba(0,0,0,.32)';oc.shadowBlur=4*scale;oc.shadowOffsetY=3*scale;oc.drawImage(foreground,0,0);oc.restore()
  // Matte-derived one-pixel outline, no shape reconstruction.
  oc.save();oc.globalAlpha=.09
  for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]])oc.drawImage(matte,dx*scale,dy*scale)
  oc.restore();oc.drawImage(foreground,0,0)
  const items=[...selected,...supports],shapes:GeoShape[]=items.map(s=>({id:`mask-${s.id}`,kind:s.color!==color?'support':s.children.length||s.area/(s.w*s.h)>.006?'vol':'hold',
    d:'',regions:[],bolts:[],routeColor:s.color===color,bb:s.box.map((v,i)=>v*(i%2?h/s.h:w/s.w)) as [number,number,number,number]}))
  // Match only explicitly authored start/top markers to their nearest cutout.
  for(const hold of holds??[])if(hold.role==='start'||hold.role==='top') {
    const bb=holdBBox(hold),cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2
    const shape=shapes.filter(s=>s.kind!=='support').sort((a,b)=>Math.hypot((a.bb[0]+a.bb[2])/2-cx,(a.bb[1]+a.bb[3])/2-cy)-Math.hypot((b.bb[0]+b.bb[2])/2-cx,(b.bb[1]+b.bb[3])/2-cy))[0]
    if(shape)shape.id=hold.id
  }
  const audit:CutoutAudit={version:CUTOUT_V,gridPrompts:prep.amg.gridPrompts,extraPrompts:prep.amg.extraPrompts,rawCandidates:prep.amg.rawCandidates,
    segments:prep.segments.length,selected:selected.map(s=>s.id),supports:supports.map(s=>s.id),fallback:selected.filter(s=>s.source==='colour-fallback').map(s=>s.id),
    hierarchy:items.map(({id,color,parent,children,source,score,stability,box})=>({id,color,parent,children,source,score,stability,box})),
    timing:{embeddingMs:prep.timing.embeddingMs,amgMs:prep.timing.amgMs,assignmentMs:prep.timing.assignmentMs,cleanupMs:performance.now()-t0,totalMs:prep.timing.preparationMs+performance.now()-t0},
    warnings:['AMG proposals are not semantic hold detections; containment is not proof of physical support.',...(selected.some(s=>s.source==='colour-fallback')?['Unresolved SAM objects use explicitly labelled colour-mask fallback.']:[])]}
  const geo:GeoRoute={v:GEO_V,key,w,h,shapes,dots:[],dotR:0,lattice:false,ms:performance.now()-t0,style:'cutout',
    cutout:{image:out.toDataURL('image/png'),audit},wall:prep.lines}
  return {geo,audit,alpha:matte}
}
