/** Bounded relative-depth / learned-line utilities. No calibrated 3-D claims. */
import type { Pt } from '../types'
import type { DepthField, LineField, Segment } from './types'
import { blur, rasterPoly } from '../geo/raster'

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export function quantile(a: number[], p: number) {
  if (!a.length) return 0
  const s = [...a].sort((a, b) => a - b)
  return s[Math.floor((s.length - 1) * p)]
}
export function sample(f: DepthField, x: number, y: number) {
  x = clamp(x, 0, f.w - 1); y = clamp(y, 0, f.h - 1)
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const at = (x: number, y: number) => f.data[Math.min(y, f.h - 1) * f.w + Math.min(x, f.w - 1)]
  return (1 - fy) * ((1 - fx) * at(ix, iy) + fx * at(ix + 1, iy)) +
    fy * ((1 - fx) * at(ix, iy + 1) + fx * at(ix + 1, iy + 1))
}
export function normalizedDepth(depth: DepthField): DepthField {
  const samples: number[] = []
  for (let i = 0; i < depth.data.length; i += 7) if (Number.isFinite(depth.data[i])) samples.push(depth.data[i])
  const lo = quantile(samples, .02), span = Math.max(1e-3, quantile(samples, .98) - lo)
  // Normalize scale without clipping outlying depths into artificial planes.
  return { ...depth, data: blur(Float32Array.from(depth.data, v => (v - lo) / span), depth.w, depth.h, 1.1) }
}
export function objectMask(polys: Pt[][], w: number, h: number, iw: number, ih: number) {
  const mask = new Uint8Array(w * h)
  for (const p of polys) rasterPoly(p.map(([x,y]): Pt => [x*w/iw,y*h/ih]), w, h, mask)
  return mask
}
function solve3(rows: number[][], values: number[]) {
  const m = Array.from({ length: 3 }, (_, i) => [0,0,0,0].map((_, j) =>
    rows.reduce((sum, row, k) => sum + row[i] * (j === 3 ? values[k] : row[j]), 0)))
  for (let c = 0; c < 3; c++) {
    let best = c
    for (let k = c + 1; k < 3; k++) if (Math.abs(m[k][c]) > Math.abs(m[best][c])) best = k
    if (Math.abs(m[best][c]) < 1e-8) return [0,0,quantile(values,.5)]
    ;[m[c], m[best]] = [m[best], m[c]]
    const pivot = m[c][c]
    for (let j = c; j < 4; j++) m[c][j] /= pivot
    for (let k = 0; k < 3; k++) if (k !== c) {
      const v = m[k][c]
      for (let j = c; j < 4; j++) m[k][j] -= v * m[c][j]
    }
  }
  return m.map(r => r[3])
}
export function localSurface(depth: DepthField, polygon: Pt[], iw: number, ih: number, occupied?: Uint8Array) {
  const pts = polygon.map(([x,y]): Pt => [x * depth.w / iw, y * depth.h / ih])
  const x0 = Math.min(...pts.map(p=>p[0])), x1 = Math.max(...pts.map(p=>p[0]))
  const y0 = Math.min(...pts.map(p=>p[1])), y1 = Math.max(...pts.map(p=>p[1]))
  const cx = (x0+x1)/2, cy = (y0+y1)/2, size = Math.max(4, Math.sqrt((x1-x0)*(y1-y0)))
  const mask = rasterPoly(pts, depth.w, depth.h)
  const margin = clamp(size * .28, 4, 20), rows: number[][] = [], vals: number[] = []
  for (let y = Math.max(0, Math.floor(y0-margin)); y <= Math.min(depth.h-1,y1+margin); y += 2)
    for (let x = Math.max(0, Math.floor(x0-margin)); x <= Math.min(depth.w-1,x1+margin); x += 2) {
      const i = y*depth.w+x
      if (mask[i] || occupied?.[i]) continue
      rows.push([(x-cx)/size,(y-cy)/size,1]); vals.push(depth.data[i])
    }
  let plane = solve3(rows, vals)
  const residuals = vals.map((v,i)=>v-rows[i].reduce((s,x,k)=>s+x*plane[k],0))
  const med = quantile(residuals,.5), noise = Math.max(.001,quantile(residuals.map(v=>Math.abs(v-med)),.5)*1.4826)
  const keep = rows.map((_,i)=>i).filter(i=>Math.abs(residuals[i]-med)<Math.max(.006,noise*2.8))
  if (keep.length >= 12) plane = solve3(keep.map(i=>rows[i]),keep.map(i=>vals[i]))
  const at = (x: number,y: number) => sample(depth,x,y) - (plane[0]*(x-cx)/size + plane[1]*(y-cy)/size + plane[2])
  const core: number[] = []
  for (let y = Math.max(1,Math.ceil(y0)); y < Math.min(depth.h-1,y1); y++)
    for (let x = Math.max(1,Math.ceil(x0)); x < Math.min(depth.w-1,x1); x++) {
      const i = y*depth.w+x
      if (mask[i] && mask[i-1] && mask[i+1] && mask[i-depth.w] && mask[i+depth.w]) core.push(at(x,y))
    }
  const relief = quantile(core,.65), range = quantile(core,.9)-quantile(core,.1)
  const resolved = core.length >= 24 && Math.min(x1-x0,y1-y0) >= 5 && rows.length >= 12
  return { at, plane, size, noise, relief, range, resolved, corroborated: resolved && relief > Math.max(.008,noise*2), bounds:[x0,y0,x1,y1] }
}
export function lineAgreement(field: LineField | undefined, a: Pt, b: Pt, iw: number, ih: number) {
  if (!field) return 0
  const dx = (b[0]-a[0])*field.w/iw, dy = (b[1]-a[1])*field.h/ih
  const phi = Math.atan2(dy,dx), n = Math.max(8,Math.ceil(Math.hypot(dx,dy)))
  let supported = 0
  for (let i = 1; i < n; i++) {
    const x = Math.round((a[0]+(b[0]-a[0])*i/n)*field.w/iw)
    const y = Math.round((a[1]+(b[1]-a[1])*i/n)*field.h/ih)
    if (x < 0 || y < 0 || x >= field.w || y >= field.h) continue
    const p = y*field.w+x
    if (field.distance[p] < 1.8 && Math.abs(Math.cos(field.angle[p]-phi)) > .94) supported++
  }
  return supported / Math.max(1,n-1)
}
/** Hough extraction from DeepLSD's learned fields. Not the upstream pytlsd/NFA
 * postprocessor: exposed as a separate browser implementation in the report. */
export function learnedSegments(field: LineField): Segment[] {
  const {w,h,distance,angle} = field, bins = 90, radius = Math.ceil(Math.hypot(w,h)), stride = 2*radius+1
  const votes = new Uint16Array(bins*stride)
  const samples: {x:number;y:number;a:number}[] = []
  for (let y=2;y<h-2;y+=2) for(let x=2;x<w-2;x+=2) {
    const i=y*w+x
    if(distance[i] > 1.2) continue
    const a = (Math.round((angle[i]+Math.PI/2)*bins/Math.PI)+bins)%bins
    samples.push({x,y,a})
    for(let da=-1;da<=1;da++){
      const k=(a+da+bins)%bins, phi=k*Math.PI/bins
      const rho=Math.round(x*Math.cos(phi)+y*Math.sin(phi))+radius
      votes[k*stride+rho]++
    }
  }
  const peaks: {a:number;r:number;v:number}[]=[]
  for(let a=0;a<bins;a++) for(let r=1;r<stride-1;r++){
    const i=a*stride+r,v=votes[i]
    if(v>=12 && v>=votes[i-1] && v>votes[i+1])peaks.push({a,r:r-radius,v})
  }
  peaks.sort((a,b)=>b.v-a.v)
  const out: (Segment & {phi:number;rho:number})[]=[]
  for(const p of peaks.slice(0,160)){
    const phi=p.a*Math.PI/bins,nx=Math.cos(phi),ny=Math.sin(phi),dx=-ny,dy=nx
    if(out.some(l=>Math.abs(Math.cos(l.phi-phi))>.995 && Math.abs(l.rho-p.r)<4))continue
    const ts=samples.filter(q=>Math.abs(q.x*nx+q.y*ny-p.r)<1.8 &&
      Math.min(Math.abs(q.a-p.a),bins-Math.abs(q.a-p.a))<=3).map(q=>q.x*dx+q.y*dy).sort((a,b)=>a-b)
    let begin=0,best=[0,0]
    for(let i=1;i<=ts.length;i++){
      if(i<ts.length && ts[i]-ts[i-1]<7)continue
      if(ts[i-1]-ts[begin]>best[1]-best[0])best=[ts[begin],ts[i-1]]
      begin=i
    }
    if(best[1]-best[0]<Math.min(w,h)*.12)continue
    const a:Pt=[nx*p.r+dx*best[0],ny*p.r+dy*best[0]],b:Pt=[nx*p.r+dx*best[1],ny*p.r+dy*best[1]]
    const agreement=lineAgreement(field,a,b,w,h)
    if(agreement<.55)continue
    out.push({a,b,confidence:agreement,phi,rho:p.r})
    if(out.length>=40)break
  }
  return out.map(({a,b,confidence})=>({a,b,confidence}))
}
/** Reject paint steps on a smooth wall: a change of slope, not merely a
 * cross-line depth difference (a tilted wall has that too), is required. */
export function depthCrease(depth: DepthField, a: Pt, b: Pt, iw: number, ih: number) {
  const dx=(b[0]-a[0])*depth.w/iw,dy=(b[1]-a[1])*depth.h/ih,len=Math.hypot(dx,dy)
  if(len<1)return 0
  const nx=-dy/len,ny=dx/len,near=3,far=8,changes:number[]=[]
  for(let i=2;i<22;i++){
    const x=(a[0]+(b[0]-a[0])*i/24)*depth.w/iw,y=(a[1]+(b[1]-a[1])*i/24)*depth.h/ih
    if(x<far||y<far||x>=depth.w-far||y>=depth.h-far)continue
    const v=(t:number)=>sample(depth,x+nx*t,y+ny*t)
    const left=(v(-near)-v(-far))/(far-near),right=(v(far)-v(near))/(far-near)
    changes.push(Math.abs(right-left))
  }
  return quantile(changes,.5)
}
