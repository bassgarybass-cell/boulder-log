import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { checkGreyRidges } from './geo/ridge-check.mjs'
const root=path.resolve(process.env.OUT??'colorfirst'),timings=JSON.parse(fs.readFileSync(path.join(root,'timings.json')))
const walls=['yellow-real','wall-red-blue','wc-render-1','wc-render-2','wc-render-3','wc-render-4']
const includesNewwall=timings.report.some(r=>r.wall==='newwall')
assert.deepEqual([...new Set(timings.report.map(r=>r.wall))],includesNewwall?[...walls,'newwall']:walls)
assert.deepEqual(timings.errors,[])
const results=[]
for(const wall of walls){
  const detection=JSON.parse(fs.readFileSync(path.join(root,wall,'detection.json')))
  assert.deepEqual(timings.report.filter(r=>r.wall===wall).map(r=>r.color),detection.palette.map(p=>p.name),'all palette colours included')
  if(wall.startsWith('wc-'))assert.equal(detection.crop.method,'dark-ui-bands')
  if(wall==='yellow-real')assert(detection.corrected,'yellow must be corrected')
  for(const p of detection.palette){
    const dir=path.join(root,wall,p.name),g=JSON.parse(fs.readFileSync(path.join(dir,'geo-output.json'))),old=JSON.parse(fs.readFileSync(path.join(dir,'round4-output.json')))
    const input=JSON.parse(fs.readFileSync(path.join(dir,'geo-input.json')))
    assert(input.holds.every(h=>h.role==='route'))
    assert(g.shapes.every(s=>s.evidence),'provenance for every rendered shape')
    assert(!/NaN|Infinity/.test(JSON.stringify(g)))
    assert(g.wall.lines.length<=3)
    for(const f of ['share.svg','round4.svg','share-charcoal-9x16.png','round4-charcoal-9x16.png','comparison.png','audit.jpg'])
      assert(fs.statSync(path.join(dir,f)).size>1000)
    if(wall==='yellow-real'&&p.name==='yellow'){
      assert.equal(g.shapes.filter(s=>s.kind==='hold').length,12)
      assert.equal(g.shapes.filter(s=>s.structure?.method==='pocket').length,2)
      checkGreyRidges(g.shapes.find(s=>s.kind==='support'))
      for(const s of g.shapes.filter(s=>s.structure?.method==='pocket'||s.structure?.method==='apex')){
        const before=old.shapes.find(o=>o.id===s.id)
        assert.equal(s.d,before.d,'preserve reliable planar outline')
        assert.deepEqual(s.regions,before.regions,'preserve reliable planar faces')
      }
    }
    if(wall==='wc-render-4')assert(g.shapes.some(s=>s.kind==='support'),'recover grey support carrying red hold')
    if(wall==='wc-render-3'){
      assert.equal(g.colorFirst.recoveredSupports,0,'do not engulf existing supports with wall patches')
      assert(g.shapes.filter(s=>s.kind==='support').every(s=>(s.bb[2]-s.bb[0])<g.w*.4&&(s.bb[3]-s.bb[1])<g.h*.4),'wall panel is not a support')
    }
    results.push({wall,color:p.name,pass:true,shapes:g.shapes.length})
  }
}
if(includesNewwall){
 const d=JSON.parse(fs.readFileSync(path.join(root,'newwall/detection.json')))
 assert.equal(d.corrected,false,'newwall has no authored rectification quad')
 assert.deepEqual(timings.report.filter(r=>r.wall==='newwall').map(r=>r.color),['blue','black'])
 for(const color of ['blue','black']){
  const input=JSON.parse(fs.readFileSync(path.join(root,'newwall',color,'geo-input.json')))
  assert(input.holds.every(h=>h.role==='route'))
  assert(input.holds.length>0)
  results.push({wall:'newwall',color,pass:true,automaticFrontal:true})
 }
}
fs.writeFileSync(path.join(root,'checks.json'),JSON.stringify({routes:results.length,results},null,2))
console.log(`${results.length} frontal routes passed; preserved yellow topology and hold inventory.`)
