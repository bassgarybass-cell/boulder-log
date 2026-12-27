import test from 'node:test'
import assert from 'node:assert/strict'
import { guidedAlpha, estimateForeground, cleanPixels } from '../src/lib/cutout/cleanup'
import { bounds, fillHoles, suppress, connectedObject } from '../src/lib/cutout/masks'
import { routeSegments } from '../src/lib/cutout/assign'
import type { MaskProposal, Segment } from '../src/lib/cutout/types'

const proposal=(id:number,x:number,y:number,size:number,dimension=32):MaskProposal=>{
  const w=dimension,h=dimension,mask=new Uint8Array(w*h)
  for(let j=y;j<y+size;j++)for(let i=x;i<x+size;i++)mask[j*w+i]=1
  return {id,w,h,mask,...bounds(mask,w,h),point:[.5,.5],score:.95,stability:.98,source:'grid'}
}
test('NMS suppresses duplicate masks but retains a tiny hold inside its volume',()=>{
  const volume=proposal(1,2,2,24),duplicate={...volume,id:2,score:.8},hold=proposal(3,10,10,3)
  assert.deepEqual(suppress([duplicate,hold,volume]).map(p=>p.id).sort(),[1,3])
})
test('containment hole fill does not close an opening to background',()=>{
  const p=proposal(1,3,3,20);p.mask[10*32+10]=0
  assert.equal(fillHoles(p.mask,32,32)[10*32+10],1)
  for(let x=0;x<11;x++)p.mask[10*32+x]=0
  assert.equal(fillHoles(p.mask,32,32)[10*32+10],0)
})
test('a neutral support is included only for a route it carries',()=>{
  const base={lab:[40,0,0],confidence:.9,blobIds:[]} as const
  const v={...proposal(1,2,2,24),...base,lab:[40,0,0],color:'grey',children:[2]} as Segment
  const h={...proposal(2,10,10,3),...base,lab:[60,10,60],color:'yellow',children:[],parent:1} as Segment
  assert.deepEqual(routeSegments([v,h],'yellow').supports.map(p=>p.id),[1])
  assert.deepEqual(routeSegments([v,h],'blue').supports,[])
})
test('guided alpha is finite, bounded, soft at edges, and opaque in the interior',()=>{
  const w=48,h=48,mask=new Float32Array(w*h),rgba=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,inside=x>12&&x<36&&y>12&&y<36;mask[i]=inside?1:0
    rgba.set(inside?[210,160,30,255]:[130,135,140,255],i*4)
  }
  const a=guidedAlpha(rgba,mask,w,h)
  assert(a.every(v=>Number.isFinite(v)&&v>=0&&v<=1));assert.equal(a[24*w+24],1);assert.equal(a[0],0)
  assert(a.some(v=>v>0&&v<1))
})
test('foreground estimation removes known grey-wall contamination from yellow edge pixels',()=>{
  const w=64,h=32,rgba=new Uint8ClampedArray(w*h*4),alpha=new Float32Array(w*h)
  const F=[.85,.65,.1],B=[.45,.50,.55]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,a=Math.max(0,Math.min(1,(x-20)/12));alpha[i]=a
    for(let c=0;c<3;c++)rgba[i*4+c]=Math.round(255*(a*F[c]+(1-a)*B[c]))
    rgba[i*4+3]=255
  }
  const f=estimateForeground(rgba,alpha,w,h)
  let before=0,after=0
  for(let i=0;i<alpha.length;i++)if(alpha[i]>.2&&alpha[i]<.8)for(let c=0;c<3;c++) {
    before+=Math.abs(rgba[i*4+c]/255-F[c]);after+=Math.abs(f[i*3+c]-F[c])
  }
  assert(after<before*.3,`foreground error ${after} vs contaminated ${before}`)
})
test('neutral materials bypass chalk recolouring; opaque texture remains',()=>{
  const rgba=new Uint8ClampedArray([190,190,190,255,120,120,120,255]),a=new Float32Array([1,1])
  const out=cleanPixels(rgba,a,2,1,[1,.8,0],new Uint8Array([1,1]))
  assert.equal(out[0],out[1]);assert.equal(out[1],out[2]);assert(out[0]>out[4]);assert.equal(out[3],255)
})

test('a point proposal cannot leak a disconnected neighbouring coloured object',()=>{
  const a=proposal(1,2,2,4),b=proposal(2,20,20,8)
  const union=Uint8Array.from(a.mask,(v,i)=>v||b.mask[i]?1:0)
  const result=connectedObject(union,32,32,3,3)
  assert.deepEqual(result,a.mask)
})

import { refineMatte } from '../src/lib/cutout/matting'
import { wallRegionRejection, shinyBlack, splitColour, smallDarkHolds } from '../src/lib/cutout/rules'
import { assignSegments } from '../src/lib/cutout/assign'
import type { Detection } from '../src/lib/colorClient'
import { cardSvg, artOnlySvg } from '../src/lib/geo/svg'
import type { GeoRoute } from '../src/lib/geo/types'
import type { Problem } from '../src/lib/types'

test('wall-region rejection blocks panels and exterior glass, retains an enclosed volume',()=>{
  const sheet=proposal(1,0,0,10),body=proposal(2,10,10,7)
  assert.equal(wallRegionRejection(sheet,[30,1,2],'black'),'border-connected-wall-region')
  assert.equal(wallRegionRejection(body,[50,1,2],'grey'),undefined)
  const strip=proposal(3,3,1,2)
  for(let y=1;y<3;y++)for(let x=3;x<20;x++)strip.mask[y*32+x]=1
  Object.assign(strip,bounds(strip.mask,32,32))
  assert.equal(wallRegionRejection(strip,[80,-3,-22],'blue'),'bright-exterior-strip')
})
test('specular grey joins black with dark-body or detector corroboration, but ordinary grey does not',()=>{
  assert(shinyBlack([56,1,3],.36,0))
  assert(shinyBlack([56,1,3],.05,.65))
  assert(!shinyBlack([56,1,3],.05,0))
  assert(!shinyBlack([56,32,20],.4,0))
})
test('colour split separates a touching red object from black without deleting neutral highlights',()=>{
  const p=proposal(1,4,4,20),rgba=new Uint8ClampedArray(32*32*4)
  for(let y=0;y<32;y++)for(let x=0;x<32;x++)rgba.set(x>17?[190,35,25,255]:x===12?[220,220,220,255]:[20,21,22,255],(y*32+x)*4)
  const split=splitColour(p,'black',[12,0,0],rgba,32,32)
  assert(split.removed>0);assert.equal(split.mask[12*32+21],0)
  assert.equal(split.mask[12*32+12],1);assert.equal(split.foreign.get('red')?.[12*32+21],1)
})
test('local trimap removes bright/dark/foreign wall spill and does not mix separate object colours',()=>{
  for(const B of [[.85,.82,.78],[.09,.1,.11],[.8,.12,.09]]) {
    const w=100,h=48,rgba=new Uint8ClampedArray(w*h*4),mask=new Float32Array(w*h)
    const Fs=[[.04,.045,.05],[.04,.38,.75]]
    const truth=new Float32Array(w*h)
    for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
      const i=y*w+x,object=x<50?0:1,cx=object?73:25
      const a=Math.max(0,Math.min(1,(16-Math.hypot(x-cx,y-24))/2+.5))
      truth[i]=a;mask[i]=a>.45?1:0
      for(let c=0;c<3;c++)rgba[i*4+c]=Math.round(255*(a*Fs[object][c]+(1-a)*B[c]))
      rgba[i*4+3]=255
    }
    const {alpha,foreground}=refineMatte(rgba,mask,w,h,4)
    let contaminated=0,clean=0,coverage=0
    for(let i=0;i<alpha.length;i++)if(truth[i]>.15&&truth[i]<.85) {
      const F=Fs[i%w<50?0:1];coverage++
      assert(Math.abs(alpha[i]-truth[i])<.2)
      for(let c=0;c<3;c++) {contaminated+=Math.abs(rgba[i*4+c]/255-F[c]);clean+=Math.abs(foreground[i*3+c]-F[c])}
    }
    assert(coverage>20);assert(clean<contaminated*.6,`${clean} vs ${contaminated}`)
    assert.equal(alpha[0],0);assert.equal(alpha[24*w+25],1)
  }
})
test('trimap keeps a tiny isolated hold even when erosion radius exceeds its radius',()=>{
  const w=32,h=32,mask=new Float32Array(w*h),rgba=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,inside=Math.hypot(x-16,y-16)<3;mask[i]=inside?1:0
    rgba.set(inside?[20,22,24,255]:[170,170,170,255],i*4)
  }
  const {alpha}=refineMatte(rgba,mask,w,h,8)
  assert.equal(alpha[16*w+16],1);assert(alpha.some(v=>v>0));assert.equal(alpha[0],0)
})
test('small-dark scan finds compact holds but rejects a regular grid of bolt holes and thin seams',()=>{
  const w=192,h=192,rgba=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<w*h;i++)rgba.set([180,179,176,255],i*4)
  const disk=(cx:number,cy:number,r:number)=>{
    for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++)if(Math.hypot(x-cx,y-cy)<=r)rgba.set([24,25,26,255],(y*w+x)*4)
  }
  for(let y=10;y<180;y+=18)for(let x=10;x<180;x+=18)disk(x,y,1)
  disk(53,62,5);disk(117,130,5)
  for(let y=0;y<h;y++)rgba.set([30,30,30,255],(y*w+190)*4)
  const candidates=smallDarkHolds(rgba,w,h)
  assert.equal(candidates.length,2)
  assert(candidates.every(p=>p.area>50&&p.source==='dark-contrast'))
})
test('assignment retains a shiny black body without colour-detector ownership and rejects the border panel',()=>{
  const body=proposal(1,50,50,7,128),panel=proposal(2,0,0,20,128),w=128,h=128,rgba=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,inside=body.mask[i]||panel.mask[i]
    rgba.set(inside?(x%3===0?[160,160,160,255]:[8,8,8,255]):[190,190,190,255],i*4)
  }
  const det={w,h,blobs:[],labels:new Int32Array(w*h),palette:[],rgba,ms:0,scale:1} as Detection
  const audit={rejected:[],refinements:[]} as Parameters<typeof assignSegments>[5]
  const result=assignSegments([body,panel],det,rgba,w,h,audit)
  assert(result.some(s=>s.color==='black'&&s.independent));assert.equal(result.length,1)
  assert(audit!.rejected.some(r=>r.reason==='border-connected-wall-region'))
})
test('cutout exports use the uniform paper background even for previously stored charcoal preference',()=>{
  const g={w:100,h:100,shapes:[],dots:[],dotR:0,cutout:{image:'data:image/png;base64,AA==',audit:{}},v:1,key:'x',lattice:false,ms:0} as unknown as GeoRoute
  const p={name:'Blue',color:'blue',holds:[],date:'2026-10-22',status:'project',grade:'',angle:0,attempts:0} as unknown as Problem
  for(const svg of [artOnlySvg(p,g,100,100,'charcoal'),cardSvg(p,g,'9:16','charcoal')]) {
    assert(svg.includes('fill="#EEEBE4"'));assert(!svg.includes('fill="#16181B"'))
  }
})

import { wallEnvelope, withinWall } from '../src/lib/cutout/rules'
test('a material-supported wall envelope excludes roof details but preserves uncertain sparse cases',()=>{
  const hull=wallEnvelope([[20,20],[80,25],[90,90],[15,95],[40,50]])
  assert(withinWall([50,50],hull));assert(!withinWall([60,4],hull,2))
  assert(withinWall([10,10],[[50,50]]))
})

test('object-colour trimap cores reject an attached neutral cast shadow',()=>{
  const w=72,h=56,rgba=new Uint8ClampedArray(w*h*4),mask=new Float32Array(w*h),core=new Uint8Array(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,object=x>=29&&x<=51&&y>=14&&y<=42,shadow=x>=20&&x<29&&y>=11&&y<=45
    rgba.set(object?[220,173,35,255]:shadow?[115,111,92,255]:[175,174,164,255],i*4)
    mask[i]=object||shadow?1:0;core[i]=object?1:0
  }
  const {alpha}=refineMatte(rgba,mask,w,h,7,core)
  assert.equal(alpha[28*w+40],1)
  assert(alpha[13*w+22]<.25,'the shadow is not a foreground-colour seed')
})

test('tiny owned holds can touch grey carriers without admitting an adjacent coloured carrier',()=>{
  const base={lab:[50,0,0] as [number,number,number],confidence:.9,children:[],blobIds:[1],materialOwner:true}
  const grey={...proposal(1,40,40,22,128),...base,color:'grey'} as Segment
  const blue={...grey,id:3,color:'blue'} as Segment
  const tiny={...proposal(2,39,50,1,128),...base,color:'green'} as Segment
  assert.deepEqual(routeSegments([grey,tiny],'green').supports.map(s=>s.id),[1])
  assert.deepEqual(routeSegments([blue,tiny],'green').supports,[])
})

test('foreign-colour cleanup preserves the original mounting silhouette for a verified volume',()=>{
  const w=128,h=128,body=proposal(1,30,30,30,128),child=proposal(2,58,43,8,128)
  const raw=Uint8Array.from(body.mask,(v,i)=>v||child.mask[i]?1:0),rgba=new Uint8ClampedArray(w*h*4),labels=new Int32Array(w*h)
  for(let i=0;i<w*h;i++) {
    rgba.set(child.mask[i]?[20,70,210,255]:body.mask[i]?[200,30,30,255]:[180,180,180,255],i*4)
    labels[i]=child.mask[i]?2:body.mask[i]?1:0
  }
  const blob=(id:number,name:'red'|'blue',volume:boolean,seed:[number,number],pts:[number,number][])=>({id,name,volume,seed,pts,area:id===1?900:64,bbox:bounds(id===1?body.mask:child.mask,w,h).box,lab:id===1?[43,63,45]:[35,40,-70],hex:'#123456'})
  const det={w,h,rgba,labels,scale:1,ms:0,palette:[],blobs:[blob(1,'red',true,[45,45],[[30,30],[60,30],[60,60],[30,60]]),blob(2,'blue',false,[62,47],[[58,43],[66,43],[66,51],[58,51]])]} as Detection
  const segments=assignSegments([{...body,mask:raw,...bounds(raw,w,h)},child],det,rgba,w,h)
  const carrier=segments.find(s=>s.color==='red')!,hold=segments.find(s=>s.color==='blue')!
  assert(carrier&&hold);assert.equal(carrier.mask[47*w+63],0,'foreign material is absent from exported mask')
  assert.equal(hold.parent,carrier.id,'physical attachment survives the colour split')
  assert(routeSegments(segments,'blue').supports.some(s=>s.id===carrier.id))
  carrier.volumeEvidence=false
  assert.equal(routeSegments(segments,'blue').supports.length,0,'an adjacent chromatic hold is not a verified carrier')
})

import { selectCutoutSegments } from '../src/lib/cutout/selection'
import type { Hold } from '../src/lib/types'
test('automatic colour routes gain newly discovered holds without restoring deleted known blobs or manual subsets',()=>{
  const base={lab:[20,0,0],color:'black',confidence:.9,children:[],blobIds:[],materialOwner:true}
  const a={...proposal(1,3,3,4),...base} as Segment,b={...proposal(2,15,15,4),...base,materialOwner:false} as Segment,c={...proposal(3,24,24,4),...base} as Segment
  const colour=[{id:'a',kind:'poly',src:'color',seed:[4,4],pts:[[3,3],[7,3],[7,7],[3,7]],role:'route'}] as Hold[]
  assert.deepEqual(selectCutoutSegments([a,b,c],colour,32,32).map(s=>s.id),[1,2])
  assert.deepEqual(selectCutoutSegments([a,b,c],colour.map(h=>({...h,src:'sam'})) as Hold[],32,32).map(s=>s.id),[1])
  assert.deepEqual(selectCutoutSegments([a,b,c],[],32,32),[])
})
