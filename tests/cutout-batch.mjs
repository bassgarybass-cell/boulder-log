import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4193',OUT=path.resolve(process.env.OUT??'cutout')
const manifest=JSON.parse(fs.readFileSync('colorfirst/timings.json')).report
const browser=await chromium.launch(browserOptions),page=await browser.newPage({viewport:{width:1200,height:900}}),errors=[],report=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.text().startsWith('[cutout'))console.log(m.text())})
try{
 await page.goto(BASE+'/tests/cutout.html');await page.waitForFunction(()=>window.cutoutTest);
 try { await primeModelCache(page) } catch(e) { if(!String(e).includes('context was destroyed'))throw e;await page.waitForFunction(()=>window.cutoutTest);await primeModelCache(page) }
 for(const row of manifest){
  if(process.env.BOULDER_WALL&&row.wall!==process.env.BOULDER_WALL)continue
  if(process.env.BOULDER_COLOR&&row.color!==process.env.BOULDER_COLOR)continue
  const inputDir=path.join('colorfirst',row.wall,row.color),dir=path.join(OUT,row.wall,row.color);fs.mkdirSync(dir,{recursive:true})
  const input=JSON.parse(fs.readFileSync(path.join(inputDir,'geo-input.json')))
  const evidence=JSON.parse(gunzipSync(fs.readFileSync(path.join('colorfirst',row.wall,'evidence.json.gz'))))
  const photo=fs.readFileSync(path.join('colorfirst',row.wall,'photo.png'))
  const result=await page.evaluate(data=>window.cutoutTest(data),{input,evidence,wall:row.wall,color:row.color,photo:'data:image/png;base64,'+photo.toString('base64')})
  for(const [key,name] of [['card','share-charcoal-9x16.png'],['original','original-angle.png'],['art','cutout.png'],['holds','holds.png'],['volumes','volumes.png'],['lines','lines-alternative.png'],['detail','detail.png']])fs.writeFileSync(path.join(dir,name),Buffer.from(result[key],'base64'))
  fs.writeFileSync(path.join(dir,'share.svg'),result.svg)
  fs.writeFileSync(path.join(dir,'geo-output.json'),JSON.stringify(result.g))
  fs.copyFileSync(path.join(inputDir,'round4-charcoal-9x16.png'),path.join(dir,'round4-charcoal-9x16.png'))
  assert(input.holds.every(h=>h.role==='route'),'no inferred roles')
  assert(result.g.cutout.layers.length>0)
  assert(result.g.cutout.layers.every(l=>l.area>0&&Number.isFinite(l.area)))
  assert(result.g.cutout.layers.some(l=>l.source==='sam-crop'),'live crop inference accepted')
  if(row.wall==='yellow-real'&&row.color==='yellow'){
   assert.equal(result.g.cutout.layers.filter(l=>l.kind==='hold').length,12)
   assert.equal(result.g.cutout.layers.filter(l=>l.id.includes('knob')).length,4)
   assert.equal(result.g.cutout.layers.filter(l=>l.kind==='volume').length,3)
  }
  const {layers,timings,warnings}=result.g.cutout
  report.push({wall:row.wall,color:row.color,photoSha256:createHash('sha256').update(photo).digest('hex'),timings,
    inheritedPreparationMs:row.preparationMs,inheritedModelTiming:row.model,
    layers:layers.map(({png:_png,...l})=>l),warnings})
  fs.writeFileSync(path.join(OUT,'timings.json'),JSON.stringify({report,errors,realCropInference:true,upstream:'persisted colorfirst inputs/evidence; unchanged six frontal photos'},null,2))
  console.log(row.wall,row.color,Math.round(timings.totalMs)+'ms',layers.length+' layers',warnings.length+' fallbacks')
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
