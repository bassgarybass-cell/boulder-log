import { redrawDepth } from './depth'
import { normalizedDepth } from '../colorfirst/fields'
import { refineInventory } from './inventory'
import { estimateLight } from './form'
import { prepareCutout, type PreparedCutout } from '../cutout/pipeline'
import { isNeutral } from '../cutout/assign'
import { sampleMask, suppress } from '../cutout/masks'
import { canvasToBlob } from '../image'
import { mountedHoldSeeds } from '../geo/volumes'
import { polyArea } from '../geo/raster'
import { sam } from '../sam'
import type { Pt } from '../types'
import { maskContours } from './contours'
import { instanceSegments, type DetailMask, type PreparedRedraw } from './geometry'

const cache=new WeakMap<PreparedCutout,Promise<PreparedRedraw>>()
let queue=Promise.resolve()
/** Local masks are cached once per photo, independent of the selected colour. */
export async function prepareRedraw(photo:Blob):Promise<PreparedRedraw> {
  const prep=await prepareCutout(photo)
  if(cache.has(prep))return cache.get(prep)!
  const job=queue.then(async()=>{
    const start=performance.now(),details:DetailMask[]=[]
    const refined=refineInventory(prep),base={...prep,...refined}
    let depth,depthMs=0,depthWarning:string|undefined
    const td=performance.now()
    try { depth=normalizedDepth((await redrawDepth(photo)).depth) } catch(e) {depthWarning=String(e)}
    depthMs=performance.now()-td
    const light=estimateLight(prep,base.segments.filter(s=>s.area/(s.w*s.h)<.003&&!s.parent&&!isNeutral(s.color)).flatMap(s=>maskContours(s,prep.w,prep.h)))
    let detailPrompts=0,detailCrops=0
    const full=document.createElement('canvas');full.width=prep.w;full.height=prep.h
    full.getContext('2d')!.putImageData(new ImageData(prep.rgba as Uint8ClampedArray<ArrayBuffer>,prep.w,prep.h),0,0)
    for(const parent of instanceSegments(base.segments)) {
      if(isNeutral(parent.color)||parent.area/(parent.w*parent.h)<.006)continue
      const contours=maskContours(parent,prep.w,prep.h)
      const seeds=contours.flatMap(pts=>mountedHoldSeeds(prep,pts))
      // Existing small contained masks are additional prompts, never circles to draw.
      for(const child of base.segments.filter(s=>s.parent===parent.id&&s.color===parent.color&&s.area<parent.area*.12)) {
        const pts=maskContours(child,prep.w,prep.h)[0]
        if(pts)seeds.push(pts)
      }
      if(!seeds.length)continue
      const px=prep.w/parent.w,py=prep.h/parent.h,pad=Math.max(px,py)*3
      const x0=Math.max(0,Math.floor(parent.box[0]*px-pad)),y0=Math.max(0,Math.floor(parent.box[1]*py-pad))
      const cw=Math.min(prep.w,Math.ceil(parent.box[2]*px+pad))-x0,ch=Math.min(prep.h,Math.ceil(parent.box[3]*py+pad))-y0
      const c=document.createElement('canvas');c.width=cw;c.height=ch;c.getContext('2d')!.drawImage(full,x0,y0,cw,ch,0,0,cw,ch)
      const proposals=seeds.map(pts=>{
        const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);return {x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,area:polyArea(pts)}
      }).filter((p,i,a)=>a.findIndex(q=>Math.hypot(q.x-p.x,q.y-p.y)<Math.sqrt(p.area)*.4)===i)
      const key=`redraw-detail-${parent.id}-${await crypto.subtle.digest('SHA-256',await (await canvasToBlob(c,'image/png')).arrayBuffer()).then(b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join(''))}`
      await sam.embed(key,await canvasToBlob(c,'image/png'));detailCrops++
      const local=await sam.masks(proposals.map(p=>[(p.x-x0)/cw,(p.y-y0)/ch]),'detail-prompt',key)
      detailPrompts+=proposals.length
      const valid=local.proposals.filter(s=>{
        const area=s.area*cw*ch/(s.w*s.h),cx=(s.box[0]+s.box[2])/2*cw/s.w+x0,cy=(s.box[1]+s.box[3])/2*ch/s.h+y0
        if(!sampleMask(parent,cx,cy,prep.w,prep.h))return false
        return proposals.some(p=>sampleMask(s,p.x-x0,p.y-y0,cw,ch)&&area>p.area*.24&&area<p.area*3.5&&Math.hypot(cx-p.x,cy-p.y)<Math.sqrt(p.area)*.8)
      })
      for(const s of suppress(valid))for(const pts of maskContours(s,cw,ch)) {
        details.push({parent:parent.id,pts:pts.map(([x,y]):Pt=>[x+x0,y+y0]),score:s.score,stability:s.stability,source:'local-sam'})
      }
    }
    return {...base,depth,depthMs,depthWarning,light,details,detailMs:performance.now()-start-depthMs,detailPrompts,detailCrops}
  })
  queue=job.then(()=>{},()=>{});cache.set(prep,job);void job.catch(()=>cache.delete(prep));return job
}
