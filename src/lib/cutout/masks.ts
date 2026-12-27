import type { MaskProposal } from './types'

export function bounds(mask: Uint8Array, w: number, h: number) {
  let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const x = i % w, y = Math.floor(i / w)
    area++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1)
  }
  return { area, box: [x0, y0, x1, y1] as [number, number, number, number] }
}
export function overlap(a: MaskProposal, b: MaskProposal) {
  const x0 = Math.max(a.box[0], b.box[0]), y0 = Math.max(a.box[1], b.box[1])
  const x1 = Math.min(a.box[2], b.box[2]), y1 = Math.min(a.box[3], b.box[3])
  let n = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += a.mask[y*a.w+x] && b.mask[y*b.w+x] ? 1 : 0
  return n
}
/** Mask IoU, rather than bounding-box IoU, retains holds nested in a volume. */
export function suppress(proposals: MaskProposal[]) {
  const kept: MaskProposal[] = []
  for (const p of [...proposals].sort((a,b) => b.score*b.stability-a.score*a.stability)) {
    if (!kept.some(q => {
      const n = overlap(p,q)
      return n / Math.max(1,p.area+q.area-n) > .72
    })) kept.push(p)
  }
  return kept
}
/** Fill only enclosed voids; permits hierarchy tests when SAM excludes an attached hold. */
export function fillHoles(mask: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(mask.length), queue = new Int32Array(mask.length)
  let head = 0, tail = 0
  const add = (i: number) => { if (!mask[i] && !seen[i]) { seen[i] = 1; queue[tail++] = i } }
  for (let x=0;x<w;x++) { add(x); add((h-1)*w+x) }
  for (let y=0;y<h;y++) { add(y*w); add(y*w+w-1) }
  while(head<tail) {
    const i=queue[head++],x=i%w,y=Math.floor(i/w)
    if(x>0)add(i-1);if(x+1<w)add(i+1);if(y>0)add(i-w);if(y+1<h)add(i+w)
  }
  return Uint8Array.from(mask,(v,i)=>v||!seen[i]?1:0)
}
export function sampleMask(m: MaskProposal, x: number, y: number, w: number, h: number) {
  return m.mask[Math.min(m.h-1,Math.floor(y*m.h/h))*m.w+Math.min(m.w-1,Math.floor(x*m.w/w))]
}

/** AMG can return several disconnected objects for one positive point. Keep the
 * connected object at that point (largest if the point lies just outside it). */
export function connectedObject(mask:Uint8Array,w:number,h:number,x:number,y:number) {
  const labels=new Int32Array(mask.length),queue=new Int32Array(mask.length),areas=[0]
  let id=0
  for(let seed=0;seed<mask.length;seed++)if(mask[seed]&&!labels[seed]) {
    id++;let head=0,tail=0;queue[tail++]=seed;labels[seed]=id
    while(head<tail) {
      const i=queue[head++],px=i%w,py=Math.floor(i/w)
      for(const j of [px>0?i-1:-1,px+1<w?i+1:-1,py>0?i-w:-1,py+1<h?i+w:-1])
        if(j>=0&&mask[j]&&!labels[j]){labels[j]=id;queue[tail++]=j}
    }
    areas[id]=tail
  }
  let keep=labels[Math.min(h-1,Math.max(0,Math.floor(y)))*w+Math.min(w-1,Math.max(0,Math.floor(x)))]
  if(!keep)for(let i=1;i<areas.length;i++)if(areas[i]>areas[keep])keep=i
  return Uint8Array.from(labels,v=>v===keep&&keep>0?1:0)
}
