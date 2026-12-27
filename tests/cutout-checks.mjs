import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const root=path.resolve(process.env.OUT??'cutout')
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file)))
const timings=read('timings.json'),expected=JSON.parse(fs.readFileSync('colorfirst/timings.json')).report.map(r=>r.wall+'/'+r.color)
assert.deepEqual(timings.report.map(r=>r.wall+'/'+r.color),expected)
assert.equal(expected.length,19);assert.deepEqual(timings.errors,[])
const size=file=>{const b=fs.readFileSync(path.join(root,file));assert.equal(b.toString('ascii',1,4),'PNG');return[b.readUInt32BE(16),b.readUInt32BE(20)]}
const results=[]
for(const row of timings.report){
 const dir=row.wall+'/'+row.color,g=read(dir+'/output.json'),input=read(dir+'/input.json')
 assert(input.holds.every(h=>h.role==='route'))
 assert.equal(g.style,'cutout');assert.equal(g.cutout.layers.length,g.shapes.length);assert.deepEqual(g.cutout.warnings,[])
 assert.equal(g.cutout.refinement.objects.length,g.shapes.length,'all object crops ran real SAM')
 assert(g.cutout.layers.every(l=>l.stats.opaquePixels>0),'every selected instance has surviving opaque pixels')
 for(const layer of g.cutout.layers){
  assert.deepEqual(size(dir+'/'+layer.file),[layer.w,layer.h])
  assert(layer.x>=0&&layer.y>=0&&layer.x+layer.w<=g.w&&layer.y+layer.h<=g.h)
  assert(layer.stats.retainedFraction>0&&layer.stats.retainedFraction<2)
 }
 assert.deepEqual(size(dir+'/card.png'),[1080,1920]);assert.deepEqual(size(dir+'/round4.png'),[1080,1920])
 assert.deepEqual(size(dir+'/comparison.png'),[2400,1500]);assert.deepEqual(size(dir+'/original-angle.png'),[1080,1440])
 const svg=fs.readFileSync(path.join(root,dir,'card.svg'),'utf8')
 assert.equal((svg.match(/data-cutout-id=/g)??[]).length,g.cutout.layers.length)
 assert(svg.includes('feMorphology')&&svg.includes('feGaussianBlur'),'matte-derived outline and soft shadow')
 assert(!/NaN|Infinity/.test(svg.replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g,'')));assert(!svg.includes('>起<')&&!svg.includes('>顶<'))
 if(dir==='yellow-real/yellow'){
  assert.equal(g.shapes.filter(s=>s.kind==='hold').length,12)
  assert.equal(g.shapes.filter(s=>s.kind==='vol').length,2)
  assert.equal(g.shapes.filter(s=>s.id.includes(':knob')).length,4)
 }
 results.push({wall:row.wall,color:row.color,layers:g.cutout.layers.length,pass:true})
}
assert(size('overview.png')[0]>=2000);assert.deepEqual(size('yellow-volumes-closeup.png'),[2700,950])
fs.writeFileSync(path.join(root,'checks.json'),JSON.stringify({routes:results.length,results,accuracyMeasured:false},null,2))
console.log('19/19 cutout artifact checks passed (not an accuracy score).')
