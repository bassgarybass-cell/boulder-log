import { cutoutRoute } from '../src/lib/cutout/pipeline'
import { cutoutSvg } from '../src/lib/cutout/render'
import { computeGeoAsync, holdPolys, pixelsOf } from '../src/lib/geo/client'
import { cardSvg, artSvg, artOnlySvg, svgToCanvas } from '../src/lib/geo/svg'
import type { GeoRoute } from '../src/lib/geo/types'
import { blobToImg, canvasToBlob } from '../src/lib/image'
import type { Problem } from '../src/lib/types'
import type { ImageEvidence } from '../src/lib/colorfirst/types'

const encode=(c:HTMLCanvasElement)=>c.toDataURL().split(',')[1]
;(window as any).cutoutBaseline=async(g:GeoRoute,color:Problem['color'])=>{
  const body=artSvg({...g,wall:undefined,dots:[]},{box:{x:0,y:0,w:g.w,h:g.h},bg:'charcoal',color,markers:false,fade:false})
    .replace(/matrix\([^)]*\)/g,'matrix(1 0 0 1 0 0)')
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${g.w}" height="${g.h}"><rect width="100%" height="100%" fill="#16181b"/>${body}</svg>`
  return encode(await svgToCanvas(svg,g.w,g.h))
}
;(window as any).cutoutTest=async(data:{photo:string;input:any;evidence:ImageEvidence;wall:string;color:Problem['color']})=>{
  const img=await blobToImg(await fetch(data.photo).then(r=>r.blob())),{w,h}=data.input
  const source=document.createElement('canvas');source.width=w;source.height=h
  source.getContext('2d')!.drawImage(img,0,0)
  // Match the persisted photo pixels used by the colour-first/round-4 evaluation.
  const photo=await canvasToBlob(source,'image/jpeg',.9),stored=await blobToImg(photo)
  source.getContext('2d')!.drawImage(stored,0,0)
  const evidence=data.evidence
  evidence.depth.data=Float32Array.from(evidence.depth.data)
  if(evidence.lines){evidence.lines.distance=Float32Array.from(evidence.lines.distance);evidence.lines.angle=Float32Array.from(evidence.lines.angle)}
  const g=await computeGeoAsync({...data.input,holds:holdPolys(data.input.holds),rgba:pixelsOf(source,w,h),key:data.wall+data.color,style:'colorfirst',evidence})
  const cut=await cutoutRoute(source,g)
  const p={...data.input,id:data.wall,name:data.color,color:data.color,date:'2026-10-20',gym:data.wall,grade:'',angle:0,status:'project',attempts:0,
    imgW:w,imgH:h,photo,rectified:data.wall==='yellow-real',renderStyle:'cutout'} as Problem
  const svg=cardSvg(p,cut,'9:16','charcoal',{frame:p.rectified})
  const originalSvg=cardSvg(p,cut,'9:16','charcoal',{structural:true})
  const full=(body:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`
  // Same pixels and cleanup for the line-context ablation; only support display differs.
  const lineShapes=cut.shapes.filter(s=>s.kind!=='hold')
  const lines=lineShapes.map(s=>`<path d="${s.d}" fill="none" stroke="#d1d1cf" stroke-opacity=".5" stroke-width="1.5"/>`+s.regions.map(r=>`<path d="${r.d}" fill="none" stroke="#d1d1cf" stroke-opacity=".2"/>`).join('')).join('')
  const raw=cutoutSvg(cut.cutout!,'raw')
  const lineOnly=full('<rect width="100%" height="100%" fill="#16181b"/>'+lines+cutoutSvg(cut.cutout!,'line',true))
  const matte=(kind:string)=>full(cut.cutout!.layers.filter(l=>l.kind===kind).map(l=>`<image x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" href="${l.png}"/>`).join(''))
  return {g:cut,svg,originalSvg,card:encode(await svgToCanvas(svg,1080,1920)),original:encode(await svgToCanvas(originalSvg,1080,1920)),
    art:encode(await svgToCanvas(full('<rect width="100%" height="100%" fill="#16181b"/>'+raw),w,h)),
    holds:encode(await svgToCanvas(matte('hold'),w,h)),volumes:encode(await svgToCanvas(matte('volume'),w,h)),
    lines:encode(await svgToCanvas(lineOnly,w,h)),
    detail:encode(await svgToCanvas(artOnlySvg(p,cut,1080,1440,'charcoal',{structural:true}),1080,1440))}
}
