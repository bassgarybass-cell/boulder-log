import type { MaskProposal } from './types'

/** Strategy 1's perimeter / sqrt(area), normalized for an elongated rectangle.
 * A thin straight support is not penalized merely for having a large aspect ratio. */
export function edgeComplexity(p:MaskProposal) {
  let perimeter=0
  for(let y=p.box[1];y<p.box[3];y++)for(let x=p.box[0];x<p.box[2];x++)if(p.mask[y*p.w+x]) {
    for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]])
      if(x+dx<0||x+dx>=p.w||y+dy<0||y+dy>=p.h||!p.mask[(y+dy)*p.w+x+dx])perimeter++
  }
  const bw=p.box[2]-p.box[0],bh=p.box[3]-p.box[1]
  return perimeter/Math.sqrt(Math.max(1,p.area))/(2*(bw+bh)/Math.sqrt(Math.max(1,bw*bh)))
}

/** Boundedness, not a fixed 5% area cutoff. Large supports can survive; broad
 * wall sheets touching most of the frame cannot. Containment is checked later. */
export function boundedSupport(p:MaskProposal,edge:number) {
  const [x0,y0,x1,y1]=p.box,ratio=p.area/(p.w*p.h)
  const sides=Number(x0<=1)+Number(y0<=1)+Number(x1>=p.w-1)+Number(y1>=p.h-1)
  return edge>=.52&&ratio<.28&&sides<3&&!(sides>=2&&ratio>.12)
}
