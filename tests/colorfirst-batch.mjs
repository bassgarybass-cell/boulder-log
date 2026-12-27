import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'

const BASE=process.env.BASE??'http://127.0.0.1:4186'
const OUT=path.resolve(process.env.OUT??'colorfirst')
const previousTimings=fs.existsSync(path.join(OUT,'timings.json'))?JSON.parse(fs.readFileSync(path.join(OUT,'timings.json'))).report??[]:[]
const walls=['yellow-real.png','wall-red-blue.jpg',...[1,2,3,4].map(i=>`wc-render-${i}.png`),'newwall.jpg']
const browser=await chromium.launch({...browserOptions,args:[...browserOptions.args,
  ...(process.env.FORM_BACKEND==='wasm'?['--disable-features=WebGPUService']:['--enable-unsafe-webgpu'])]})
const page=await browser.newPage({viewport:{width:1200,height:1000}})
const errors=[],report=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',m=>{if(m.text().startsWith('[batch]'))console.log(m.text())})
page.on('requestfailed',r=>console.error('Request failed',r.url().split('?')[0],r.failure()?.errorText))
const timer=setTimeout(()=>browser.close(),12*60*1000)
try{
  await page.goto(BASE+'/tests/batch.html')
  await primeModelCache(page)
  await page.waitForFunction(()=>window.batch)
  for(const file of walls.filter(n=>!process.env.BOULDER_WALL||n.startsWith(process.env.BOULDER_WALL))){
    const wall=file.replace(/\.[^.]+$/,''),dir=path.join(OUT,wall)
    fs.mkdirSync(dir,{recursive:true})
    // Existing manual perspective correction from the yellow UI regression.
    // Only the evaluation harness knows this quad; production has no fixture coordinates.
    const options={form:true,...(wall==='yellow-real'?{quad:[[12,672],[1204,724],[1204,2250],[12,2188]]}:{})}
    const load=()=>page.evaluate(({url,wall,options})=>window.batch.load(url,wall,true,options),{
      url:`data:image/${file.endsWith('.png')?'png':'jpeg'};base64,`+fs.readFileSync('tests/fixtures/'+file).toString('base64'),wall,options})
    let d
    try{d=await load()}catch(e){
      if(!String(e).includes('context was destroyed'))throw e
      await page.waitForFunction(()=>window.batch);d=await load()
    }
    fs.writeFileSync(path.join(dir,'photo.png'),Buffer.from(d.photo,'base64'));delete d.photo
    const evidence=d.evidence;delete d.evidence
    fs.writeFileSync(path.join(dir,'evidence.json.gz'),gzipSync(JSON.stringify(evidence)))
    d.sourceSha256=createHash('sha256').update(fs.readFileSync('tests/fixtures/'+file)).digest('hex')
    d.correctionQuad=options.quad
    fs.writeFileSync(path.join(dir,'detection.json'),JSON.stringify(d,null,2))
    assert(evidence.depth.data.every(Number.isFinite))
    assert(evidence.lines,'actual DeepLSD inference required for acceptance')
    assert.deepEqual(evidence.warnings,[])
    if(process.env.FORM_BACKEND==='wasm')assert.equal(evidence.backend,'wasm')
    console.log(wall,d.palette.map(p=>`${p.name}:${p.count}+${p.volumes}v`).join(' '))
    for(const color of d.palette.filter(p=>(wall!=='newwall'||['blue','black'].includes(p.name))&&(!process.env.BOULDER_COLOR||p.name===process.env.BOULDER_COLOR))){
      const sub=path.join(dir,color.name);fs.mkdirSync(sub,{recursive:true})
      const r=await page.evaluate(c=>window.batch.route(c),color.name)
      for(const [key,name] of [['card','share-charcoal-9x16.png'],['baselineCard','round4-charcoal-9x16.png'],['qa','qa-overlay.png'],['structure','structure-original.png'],['qaStructure','qa-structure.png']])
        fs.writeFileSync(path.join(sub,name),Buffer.from(r[key],'base64'))
      for(const [key,name] of [['svg','share.svg'],['baselineSvg','round4.svg'],['structureSvg','structure.svg']])fs.writeFileSync(path.join(sub,name),r[key])
      for(const [key,name] of [['g','geo-output.json'],['baseline','round4-output.json'],['input','geo-input.json']])fs.writeFileSync(path.join(sub,name),JSON.stringify(r[key]))
      assert(r.input.holds.every(h=>h.role==='route'),'no automatic roles')
      assert(r.g.shapes.length>0,'nonempty geometry')
      assert(r.g.shapes.every(s=>s.bb.every(Number.isFinite)&&!s.d.includes('NaN')),'finite paths')
      assert(r.g.wall.lines.length<=3,'sparse structure')
      const row={wall,color:color.name,holds:color.count,volumes:color.volumes,shapes:r.g.shapes.length,
        round4Ms:r.baseline.ms,colorFirstMs:r.g.ms,refineMs:r.refineMs,supportsMs:r.supportsMs,
        preparationMs:d.preparationMs,model:evidence.timings,backend:evidence.backend,
        sources:r.g.shapes.reduce((o,s)=>{const k=s.evidence?.source??'unknown';o[k]=(o[k]??0)+1;return o},{}),
        confirmation:r.g.shapes.reduce((o,s)=>{const k=s.evidence?.confirmation??'unknown';o[k]=(o[k]??0)+1;return o},{}),
        audit:r.g.colorFirst}
      report.push(row);console.log(' ',color.name,row.colorFirstMs+'ms',row.sources)
      fs.writeFileSync(path.join(OUT,'timings.json'),JSON.stringify({report:[...previousTimings.filter(old=>!report.some(r=>r.wall===old.wall&&r.color===old.color)),...report],errors,sam:true,realInference:true},null,2))
    }
  }
  assert.deepEqual(errors,[])
}finally{clearTimeout(timer);await browser.close()}
