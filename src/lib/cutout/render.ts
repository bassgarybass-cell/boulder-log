import type { CutoutResult } from './types'

export function cutoutSvg(result:CutoutResult,uid:string,onlyHolds=false) {
  let s=`<defs><filter id="cut-${uid}" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="blur"/><feOffset in="blur" dx="1.5" dy="3" result="shift"/><feFlood flood-color="#000" flood-opacity=".36"/><feComposite in2="shift" operator="in" result="shadow"/><feMorphology in="SourceAlpha" operator="dilate" radius=".6" result="rim"/><feFlood flood-color="#eeeae4" flood-opacity=".22"/><feComposite in2="rim" operator="in" result="outline"/><feMerge><feMergeNode in="shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
  for(const l of result.layers){
    if(onlyHolds&&l.kind==='volume')continue
    s+=`<image x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" href="${l.png}" filter="url(#cut-${uid})"/>`
  }
  return s
}
