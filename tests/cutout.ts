import { prepareCutout, renderCutout, type PreparedCutout } from '../src/lib/cutout/pipeline'
import { cardSvg, artOnlySvg, svgToCanvas } from '../src/lib/geo/svg'
import type { Problem } from '../src/lib/types'
import type { ColorKey } from '../src/lib/colors'
import type { GeoRoute } from '../src/lib/geo/types'
let prep:PreparedCutout
const encode=(c:HTMLCanvasElement)=>c.toDataURL('image/png').split(',')[1]
;(window as any).cutout={
  async load(url:string) {
    const photo=await fetch(url).then(r=>r.blob())
    prep=await prepareCutout(photo)
    const start=performance.now(),samePrep=await prepareCutout(photo)===prep,cacheHitMs=performance.now()-start
    return {samePrep,cacheHitMs,w:prep.w,h:prep.h,timing:prep.timing,segments:prep.segments.map(({mask,...s})=>({...s,mask:Array.from(mask)})),
      palette:prep.det.palette,amg:{...prep.amg,proposals:undefined}}
  },
  async route(color:ColorKey,wall:string,baseline:GeoRoute,linesOnly=false) {
    const {geo,audit,alpha,holds,volumes}=await renderCutout(prep,color,wall+color,undefined,linesOnly)
    const p={id:wall,color,name:color,gym:wall,date:'2026-10-21',status:'project',grade:'',angle:0,holds:[],attempts:0,rectified:true} as unknown as Problem
    const svg=cardSvg(p,geo,'9:16','charcoal',{frame:true})
    const art=artOnlySvg(p,geo,1200,1500,'charcoal',{structural:true})
    // Equal full-photo transforms make inventory comparison fair.
    const old=artOnlySvg(p,baseline,1200,1500,'charcoal',{structural:true})
    const frontal=artOnlySvg(p,geo,1200,1500,'charcoal')
    return {audit,card:encode(await svgToCanvas(svg,1080,1920)),art:encode(await svgToCanvas(art,1200,1500)),
      frontal:encode(await svgToCanvas(frontal,1200,1500)),baseline:encode(await svgToCanvas(old,1200,1500)),
      holds:encode(holds),volumes:encode(volumes),matte:encode(alpha),rgba:geo.cutout!.image.split(',')[1],svg,
      // photo-coordinate baseline for automatically derived yellow crop
      baselinePhoto:encode(await svgToCanvas(artOnlySvg(p,baseline,prep.w,prep.h,'charcoal',{structural:true}),prep.w,prep.h))}
  }
}
