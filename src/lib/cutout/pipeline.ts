import type { Pt } from '../types'
import type { GeoRoute, GeoShape } from '../geo/types'
import { rasterPoly, components } from '../geo/raster'
import { pip } from '../geo/supports'
import { sam } from '../sam'
import { canvasToBlob } from '../image'
import { rgb2lab } from '../colors'
import { boxMean, clamp, guidedAlpha, estimateForegroundML, cleanForeground, subtractHolds, removeWallOpenings } from './matte'
import { CUTOUT_V, type CutoutLayer, type CutoutResult, type MaskPrompt, type MaskResult } from './types'

const center=(p:Pt[]):Pt=>p.reduce((c,q)=>[c[0]+q[0]/p.length,c[1]+q[1]/p.length] as Pt,[0,0])
const contour=(s:GeoShape)=>s.contour??s.structure?.outline??[]
const median=(a:number[])=>a.sort((a,b)=>a-b)[a.length>>1]??0
function chroma(r:number,g:number,b:number) {
  const lo=Math.min(r,g,b),hi=Math.max(r,g,b),d=hi-lo
  return {sat:d/Math.max(.02,hi), vec:d>.02?[(r-lo)/d,(g-lo)/d,(b-lo)/d]:[0,0,0]}
}
interface WorkingLayer { layer:CutoutLayer; alpha:Float32Array }

/** SAM logit interpolation retains smooth subpixel boundaries without polygon tracing. */
export function resizeLogits(result:MaskResult,k:number,w:number,h:number) {
  const src=result.masks[k].data,out=new Float32Array(w*h),sw=result.w,sh=result.h
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const xx=clamp((x+.5)*result.validW/w-.5,0,sw-1),yy=clamp((y+.5)*result.validH/h-.5,0,sh-1)
    const ix=Math.floor(xx),iy=Math.floor(yy),fx=xx-ix,fy=yy-iy
    const at=(x:number,y:number)=>src[Math.min(sh-1,y)*sw+Math.min(sw-1,x)]
    const v=(1-fy)*((1-fx)*at(ix,iy)+fx*at(ix+1,iy))+fy*((1-fx)*at(ix,iy+1)+fx*at(ix+1,iy+1))
    out[y*w+x]=v>0?1:0
  }
  return out
}

function prompts(seed:Uint8Array,excluded:Uint8Array,w:number,h:number,box:number[],volume:boolean,mounted:Pt[]):MaskPrompt {
  const p:Pt[]=[[box[0]/w,box[1]/h],[box[2]/w,box[3]/h]],labels=[2,3]
  const core=boxMean(Float32Array.from(seed),w,h,Math.max(2,Math.round(Math.min(w,h)*.025)))
  const candidates:Pt[]=[]
  // Around each hold, step outward to the support surface. These positives are
  // shared by all holds mounted on this volume; the hold centres are negatives.
  if(volume)for(const [cx,cy] of mounted){
    for(let r=Math.min(w,h)*.06;r<Math.min(w,h)*.35;r*=1.7){
      for(let k=0;k<8;k++){
        const x=Math.round(cx+r*Math.cos(k*Math.PI/4)),y=Math.round(cy+r*Math.sin(k*Math.PI/4)),i=y*w+x
        if(x>=0&&y>=0&&x<w&&y<h&&core[i]>.98&&!excluded[i])candidates.push([x,y])
      }
      if(candidates.length)break
    }
  }
  const cx=(box[0]+box[2])/2,cy=(box[1]+box[3])/2
  let best=-Infinity,point:Pt|undefined
  for(let y=1;y<h-1;y+=2)for(let x=1;x<w-1;x+=2){
    const i=y*w+x;if(!seed[i]||excluded[i])continue
    const score=core[i]*3-Math.hypot((x-cx)/w,(y-cy)/h)
    if(score>best){best=score;point=[x,y]}
  }
  if(point)candidates.unshift(point)
  const selected:Pt[]=[]
  for(const q of candidates){
    if(selected.every(v=>Math.hypot(v[0]-q[0],v[1]-q[1])>Math.min(w,h)*.10))selected.push(q)
    if(selected.length>=(volume?4:1))break
  }
  for(const [x,y] of selected){p.push([x/w,y/h]);labels.push(1)}
  for(const [x,y] of mounted.slice(0,6)){p.push([x/w,y/h]);labels.push(0)}
  for(const [x,y] of [[.03,.03],[.97,.03],[.03,.97],[.97,.97]]){
    if(!seed[Math.floor(y*h)*w+Math.floor(x*w)]){p.push([x,y]);labels.push(0)}
  }
  return {points:p,labels}
}

function connectedToSeed(alpha:Float32Array,seed:Uint8Array,w:number,h:number) {
  const cc=components(Uint8Array.from(alpha,v=>v>.5?1:0),w,h),overlap=new Uint32Array(cc.n+1)
  for(let i=0;i<seed.length;i++)if(seed[i])overlap[cc.lab[i]]++
  let best=1
  for(let k=2;k<=cc.n;k++)if(overlap[k]>overlap[best])best=k
  return Float32Array.from(alpha,(v,i)=>cc.lab[i]===best?v:0)
}

/** Starts from the existing colour ownership + hold-outward support proposals.
 * All thresholds are global; no fixture names or coordinates enter this module. */
export async function cutoutRoute(source:HTMLCanvasElement,g:GeoRoute):Promise<GeoRoute> {
  const start=performance.now(),result:CutoutResult={v:CUTOUT_V,layers:[],warnings:[],timings:{loadMs:0,encodeMs:0,decodeMs:0,matteMs:0,totalMs:0}}
  await sam.load();result.timings.loadMs=performance.now()-start
  const work:WorkingLayer[]=[], holdShapes=g.shapes.filter(s=>s.kind==='hold')
  // Segment holds first, then grow/merge their support prompts into the lower layer.
  const ordered=[...holdShapes,...g.shapes.filter(s=>s.kind!=='hold')]
  for(const shape of ordered){
    const pts=contour(shape)
    if(pts.length<3){result.warnings.push(`${shape.id}: no material contour`);continue}
    const volume=shape.kind!=='hold'
    const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),bx0=Math.min(...xs),by0=Math.min(...ys),bx1=Math.max(...xs),by1=Math.max(...ys)
    const pad=Math.max(12,Math.max(bx1-bx0,by1-by0)*.32)
    const x0=Math.max(0,Math.floor(bx0-pad)),y0=Math.max(0,Math.floor(by0-pad)),x1=Math.min(g.w,Math.ceil(bx1+pad)),y1=Math.min(g.h,Math.ceil(by1+pad)),w=x1-x0,h=y1-y0
    if(w<4||h<4)continue
    const crop=document.createElement('canvas');crop.width=w;crop.height=h
    const ctx=crop.getContext('2d',{willReadFrequently:true})!
    ctx.drawImage(source,x0,y0,w,h,0,0,w,h)
    const rgba=ctx.getImageData(0,0,w,h).data,rgb=new Float32Array(w*h*3)
    for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)rgb[i*3+c]=rgba[i*4+c]/255
    const seed=rasterPoly(pts.map(([x,y]):Pt=>[x-x0,y-y0]),w,h),excluded=new Uint8Array(w*h)
    const mounted=volume?holdShapes.filter(s=>pip(pts,...center(contour(s)))):[]
    for(const s of mounted)rasterPoly(contour(s).map(([x,y]):Pt=>[x-x0,y-y0]),w,h,excluded)
    const surface=Uint8Array.from(seed,(v,i)=>excluded[i]?0:v),inside=boxMean(Float32Array.from(surface),w,h,2)
    const channels:number[][]=[[],[],[]]
    for(let i=0;i<seed.length;i++)if(inside[i]>.9)for(let c=0;c<3;c++)channels[c].push(rgb[i*3+c])
    // Very small or thin holds may have no 5x5 opaque core. Sample their
    // material seed rather than incorrectly treating an empty median as black.
    if(!channels[0].length)for(let i=0;i<seed.length;i++)if(surface[i])for(let c=0;c<3;c++)channels[c].push(rgb[i*3+c])
    const routeRGB=channels.map(median),reference=chroma(...routeRGB as [number,number,number])
    const lab=rgb2lab(...routeRGB.map(v=>Math.round(v*255)) as [number,number,number])
    // Warm lighting can make a grey support moderately saturated in RGB.
    // Perceptual chroma prevents applying chromatic treatment to that surface.
    const neutral=reference.sat<.23 || shape.kind==='support'&&!shape.routeColor&&reference.sat<.4&&Math.hypot(lab[1],lab[2])<24
    const compatible=new Float32Array(w*h)
    for(let i=0;i<compatible.length;i++){
      const c=chroma(rgb[i*3],rgb[i*3+1],rgb[i*3+2]),distance=Math.hypot(...c.vec.map((v,k)=>v-reference.vec[k]))
      compatible[i]=neutral?(c.sat<.32?1:0):(c.sat>.19&&distance<.65?1:0)
    }
    const prompt=prompts(seed,excluded,w,h,[bx0-x0,by0-y0,bx1-x0,by1-y0],volume,mounted.map(s=>{const c=center(contour(s));return [c[0]-x0,c[1]-y0]}))
    const masks=await sam.segmentCrop(await canvasToBlob(crop,'image/png'),prompt)
    result.timings.encodeMs+=masks.encodeMs;result.timings.decodeMs+=masks.decodeMs
    const tm=performance.now(),seedArea=surface.reduce((a,b)=>a+b,0)
    let selected:Float32Array|undefined,best=-Infinity,coverage=0,purity=0,score=0
    for(let k=0;k<masks.masks.length;k++){
      const a=connectedToSeed(resizeLogits(masks,k,w,h),surface,w,h)
      let area=0,overlap=0,good=0
      for(let i=0;i<a.length;i++)if(a[i]&&!excluded[i]){area++;overlap+=surface[i];good+=compatible[i]}
      const cov=overlap/Math.max(1,seedArea),pure=good/Math.max(1,area),ratio=area/Math.max(1,seedArea)
      const value=cov*.55+pure*.25+masks.masks[k].score*.20-Math.abs(Math.log(Math.max(.01,ratio)))*.15
      // Colour is weak for neutral supports: their existing material/depth proposal
      // must agree closely. Chromatic masks can extend modestly into missed edges.
      if(cov<(volume?.68:.57)||ratio>(volume?1.60:1.8)||ratio<.5||pure<(neutral?.55:.43))continue
      if(value>best){selected=a;best=value;coverage=cov;purity=pure;score=masks.masks[k].score}
    }
    const sourceType=selected?'sam-crop':'material-fallback'
    if(!selected){selected=Float32Array.from(seed);result.warnings.push(`${shape.id}: SAM failed ownership gate; material fallback`)}
    // A confidently fitted planar rim is useful boundary evidence on neutral
    // supports, where wall and surface can share the same RGB. It only bounds
    // the matte; all visible form and shading still come from photo pixels.
    const planar=volume&&neutral&&shape.structure&&['apex','pocket'].includes(shape.structure.method)&&shape.structure.confidence>=5
      ? boxMean(Float32Array.from(rasterPoly(shape.structure.outline.map(([x,y]):Pt=>[x-x0,y-y0]),w,h)),w,h,2):undefined
    // Keep learned mask topology, including real hold holes. Remove strongly
    // foreign chroma; retain low-saturation chalk inside the selected object.
    const near=boxMean(Float32Array.from(seed),w,h,Math.max(3,Math.round(Math.sqrt(Math.max(1,seedArea))*.06)))
    for(let i=0;i<selected.length;i++){
      if(near[i]<(neutral?.38:.015)){selected[i]=0;continue}
      if(planar&&planar[i]<.20){selected[i]=0;continue}
      const c=chroma(rgb[i*3],rgb[i*3+1],rgb[i*3+2])
      if(!compatible[i]&&c.sat>.33)selected[i]=0
      if(!neutral&&!compatible[i]&&c.sat<.16&&near[i]<.65)selected[i]=0
    }
    if(!neutral)selected=removeWallOpenings(rgb,selected,seed,w,h)
    // Narrow automatic trimap: preserve definite cores and remove remote halos.
    const radius=clamp(Math.sqrt(Math.max(1,seedArea))*.025,2,6),m=boxMean(selected,w,h,radius)
    let alpha=guidedAlpha(rgb,selected,w,h,radius,.001)
    for(let i=0;i<alpha.length;i++)alpha[i]=m[i]>.999?1:m[i]<.001?0:clamp((alpha[i]-.035)/.93)
    let estimationAlpha=alpha
    if(volume){
      const holdAlpha=new Float32Array(w*h)
      for(const upper of work.filter(v=>v.layer.kind==='hold')){
        const u=upper.layer
        for(let y=Math.max(y0,u.y);y<Math.min(y1,u.y+u.h);y++)for(let x=Math.max(x0,u.x);x<Math.min(x1,u.x+u.w);x++){
          const i=(y-y0)*w+x-x0;holdAlpha[i]=Math.max(holdAlpha[i],upper.alpha[(y-u.y)*u.w+x-u.x])
        }
      }
      // Fill only underneath known upper holds using foreground colour propagated
      // from the surrounding support surface. Their photographed pixels never
      // enter the volume estimator; translucent hold rims therefore have a real
      // support-coloured underlay instead of a charcoal subtraction seam.
      const fill=boxMean(holdAlpha,w,h,Math.max(2,Math.round(radius*2)))
      const excludedHold=Float32Array.from(fill,v=>v>.01?1:0)
      estimationAlpha=subtractHolds(alpha,excludedHold)
      alpha=Float32Array.from(alpha,(v,i)=>fill[i]>.01&&seed[i]?1:v)
    }
    const f=cleanForeground(estimateForegroundML(rgb,estimationAlpha,w,h),alpha,volume?'volume':'hold',neutral,routeRGB)
    const out=new Uint8ClampedArray(w*h*4)
    let area=0
    for(let i=0;i<alpha.length;i++){
      area+=alpha[i]
      for(let c=0;c<3;c++)out[i*4+c]=f[i*3+c]*255
      out[i*4+3]=alpha[i]*255
    }
    if(area<.5){result.warnings.push(`${shape.id}: rejected empty matte after colour/edge checks`);continue}
    ctx.putImageData(new ImageData(out,w,h),0,0)
    const layer:CutoutLayer={id:shape.id,kind:volume?'volume':'hold',x:x0,y:y0,w,h,png:crop.toDataURL(),source:sourceType,score,coverage,purity,area:Math.round(area),mounted:mounted.map(s=>s.id),neutral}
    work.push({layer,alpha});result.timings.matteMs+=performance.now()-tm
    console.info('[cutout]',shape.id,sourceType,Math.round(area))
    await new Promise(resolve=>setTimeout(resolve,0))
  }
  result.layers=work.map(v=>v.layer).sort((a,b)=>(a.kind==='hold'?1:0)-(b.kind==='hold'?1:0))
  result.timings.totalMs=performance.now()-start
  // Shapes remain solely for crop bounds, manual role anchors and optional
  // context lines. The renderer draws PNG layers, never their vector fills.
  return {...g,style:'cutout',cutout:result,ms:Math.round(g.ms+result.timings.totalMs)}
}

