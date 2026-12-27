import { prepareRedraw } from '../src/lib/redraw/pipeline'
import { redrawGeometry, type PreparedRedraw } from '../src/lib/redraw/geometry'
import { cardSvg, artOnlySvg, artSvg, svgToCanvas, THEMES } from '../src/lib/geo/svg'
import type { Problem } from '../src/lib/types'
import type { ColorKey } from '../src/lib/colors'
import type { GeoRoute } from '../src/lib/geo/types'
let prep:PreparedRedraw
const encode=(c:HTMLCanvasElement)=>c.toDataURL('image/png').split(',')[1]
;(window as any).redraw={
 async load(url:string) {
  const photo=await fetch(url).then(r=>r.blob());prep=await prepareRedraw(photo)
  const cacheStart=performance.now(),cacheHit=await prepareRedraw(photo)===prep,cacheMs=performance.now()-cacheStart
  return {w:prep.w,h:prep.h,timing:prep.timing,detailMs:prep.detailMs,details:prep.details,detailPrompts:prep.detailPrompts,detailCrops:prep.detailCrops,
   cacheHit,cacheMs,segments:prep.segments.map(({mask,...s})=>({...s,mask:Array.from(mask)})),palette:prep.det.palette,amg:{...prep.amg,proposals:undefined}}
 },
 async route(color:ColorKey,wall:string,baseline:GeoRoute) {
  const {geo,audit}=redrawGeometry(prep,color,wall+color)
  const p={id:wall,color,name:color,gym:wall,date:'2026-10-21',status:'project',grade:'',angle:0,holds:[],attempts:0,rectified:true} as unknown as Problem
  const bg=audit.background,svg=cardSvg(p,geo,'9:16',bg,{frame:true})
  const art=artOnlySvg(p,geo,1200,1500,bg,{structural:true})
  const frontal=artOnlySvg(p,geo,1200,1500,bg)
  const raw=`<svg xmlns="http://www.w3.org/2000/svg" width="${prep.w}" height="${prep.h}" viewBox="0 0 ${prep.w} ${prep.h}"><rect width="100%" height="100%" fill="${THEMES[bg].bg}"/>${artSvg(geo,{box:{x:-prep.w*.025,y:-prep.h*.025,w:prep.w*1.05,h:prep.h*1.05},bg,color,structural:true,fade:false})}</svg>`
  return {audit,geo,svg,artSvg:art,rawSvg:raw,card:encode(await svgToCanvas(svg,1080,1920)),art:encode(await svgToCanvas(art,1200,1500)),
   frontal:encode(await svgToCanvas(frontal,1200,1500)),raw:encode(await svgToCanvas(raw,prep.w,prep.h)),
   baseline:encode(await svgToCanvas(artOnlySvg(p,baseline,1200,1500,'charcoal',{structural:true}),1200,1500))}
 }
}
