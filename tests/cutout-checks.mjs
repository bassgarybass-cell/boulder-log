import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const reference=JSON.parse(fs.readFileSync('colorfirst/timings.json')).report
const timings=JSON.parse(fs.readFileSync('cutout/timings.json'))
assert.deepEqual(timings.errors,[])
assert.deepEqual(timings.report.map(r=>[r.wall,r.color]),reference.map(r=>[r.wall,r.color]))
assert.equal(timings.report.length,19)
let holds=0,volumes=0,fallbacks=0
for(const r of timings.report){
 const dir=path.join('cutout',r.wall,r.color),g=JSON.parse(fs.readFileSync(path.join(dir,'geo-output.json')))
 assert.equal(g.style,'cutout');assert.equal(g.cutout.layers.length,r.layers.length)
 assert(g.shapes.every(s=>s.bb.every(Number.isFinite)&&!/NaN|Infinity/.test(s.d)))
 assert(Object.values(g.cutout.timings).every(Number.isFinite))
 let upper=false
 for(const l of g.cutout.layers){
  if(l.kind==='hold'){upper=true;holds++}else{assert(!upper,'all supports below holds');volumes++}
  assert(l.x>=0&&l.y>=0&&l.x+l.w<=g.w&&l.y+l.h<=g.h)
  assert(l.png.startsWith('data:image/png;base64,'));assert(l.area>0)
  if(l.source==='material-fallback')fallbacks++
 }
 for(const f of ['comparison.png','comparison-art.png','volume-comparison.png','share-charcoal-9x16.png','original-angle.png','holds.png','volumes.png'])assert(fs.statSync(path.join(dir,f)).size>1000)
}
for(const f of ['overview.png','yellow-volumes-closeup.png'])assert(fs.statSync(path.join('cutout',f)).size>1000)
const checks={routes:19,holds,volumes,fallbacks,finite:true,layerOrder:true,completeArtifacts:true,realCropInference:timings.realCropInference}
fs.writeFileSync('cutout/checks.json',JSON.stringify(checks,null,2));console.log(checks)
