import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:4191'
const OUT = path.resolve(process.env.OUT ?? 'cutout')
const walls = ['yellow-real.png', 'wall-red-blue.jpg', ...[1,2,3,4].map(i => `wc-render-${i}.png`)]
const browser = await chromium.launch(browserOptions)
const page = await browser.newPage({viewport: {width: 1200, height: 1000}})
const errors = [], report = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.text().startsWith('[batch]')) console.log(m.text()) })
const savePNG = (dir, name, base64) => fs.writeFileSync(path.join(dir,name),Buffer.from(base64,'base64'))
try {
  await page.goto(BASE + '/tests/batch.html')
  await primeModelCache(page)
  await page.waitForFunction(() => window.batch)
  for (const file of walls.filter(n => !process.env.BOULDER_WALL || n.startsWith(process.env.BOULDER_WALL))) {
    const wall = file.replace(/\.[^.]+$/,''), dir = path.join(OUT, wall)
    fs.mkdirSync(dir, {recursive: true})
    const options = {cutout: true, ...(wall === 'yellow-real' ? {quad:[[12,672],[1204,724],[1204,2250],[12,2188]]} : {})}
    const d = await page.evaluate(({url,wall,options}) => window.batch.load(url,wall,true,options), {
      url: `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,` + fs.readFileSync('tests/fixtures/'+file).toString('base64'),wall,options})
    savePNG(dir,'photo.png',d.photo); delete d.photo
    d.sourceSha256 = createHash('sha256').update(fs.readFileSync('tests/fixtures/'+file)).digest('hex')
    d.correctionQuad = options.quad
    fs.writeFileSync(path.join(dir,'detection.json'),JSON.stringify(d,null,2))
    const previous = JSON.parse(fs.readFileSync(`colorfirst/${wall}/detection.json`))
    assert.deepEqual(d.palette.map(p=>p.name),previous.palette.map(p=>p.name),'same established palette')
    for (const color of d.palette) {
      const sub = path.join(dir,color.name); fs.mkdirSync(sub,{recursive:true})
      const started = Date.now()
      const r = await page.evaluate(c => window.batch.route(c),color.name)
      for (const [key,name] of [['card','card.png'],['baselineCard','round4.png'],['lines','support-lines.png'],['structure','original-angle.png'],['art','art.png'],['baselineArt','round4-art.png']]) savePNG(sub,name,r[key])
      fs.writeFileSync(path.join(sub,'card.svg'),r.svg)
      fs.writeFileSync(path.join(sub,'round4.svg'),r.baselineSvg)
      fs.writeFileSync(path.join(sub,'input.json'),JSON.stringify(r.input))
      fs.writeFileSync(path.join(sub,'round4.json'),JSON.stringify(r.baseline))
      assert.equal(r.g.style,'cutout')
      assert.equal(r.g.cutout.layers.length,r.g.shapes.length)
      assert.deepEqual(r.g.cutout.warnings,[])
      assert(r.input.holds.every(h=>h.role==='route'))
      const layers = path.join(sub,'layers');fs.mkdirSync(layers,{recursive:true})
      for (const [i,layer] of r.g.cutout.layers.entries()) {
        const name = `${i}.png`;savePNG(layers,name,layer.png.split(',')[1])
        layer.file = 'layers/'+name;delete layer.png
      }
      fs.writeFileSync(path.join(sub,'output.json'),JSON.stringify(r.g))
      report.push({wall,color:color.name,holds:r.g.shapes.filter(s=>s.kind==='hold').length,
        layers:r.g.cutout.layers.length, preparationMs:d.preparationMs,embedMs:d.embedMs,enrichMs:d.enrichMs,
        refineMs:Math.round(r.refineMs),supportsMs:Math.round(r.supportsMs),cropSamMs:r.g.cutout.refinement.ms,
        cropAccepted:r.g.cutout.refinement.objects.filter(x=>x.accepted).length,...r.g.cutout.timings,
        totalProcessingMs:Math.round(d.preparationMs+r.refineMs+r.supportsMs+r.g.ms),
        routeIncludingExportsMs:Date.now()-started})
      console.log(wall,color.name,r.g.cutout.timings)
      fs.writeFileSync(path.join(OUT,'timings.json'),JSON.stringify({report,errors,sam:true,formModels:false,
        warmModelCache:!!process.env.BOULDER_MODEL_CACHE,browser:browser.version()},null,2))
    }
  }
  assert.deepEqual(errors,[])
  if (!process.env.BOULDER_WALL) assert.equal(report.length,19)
} finally { await browser.close() }
