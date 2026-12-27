import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const OUT=path.resolve('redraw2'),BASE=process.env.BASE??'http://127.0.0.1:4303'
const rows=JSON.parse(fs.readFileSync('colorfirst/review.json')).routes
const browser=await chromium.launch(browserOptions),page=await browser.newPage(),errors=[]
page.on('pageerror',e=>{errors.push(String(e));console.error(e)})
page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('[perf]'))console.log(m.text())})
try {
 await page.goto(BASE+'/tests/redraw2.html');await page.waitForFunction(()=>window.redraw);await page.waitForLoadState('networkidle');await primeModelCache(page)
 for(const wall of [...new Set(rows.map(r=>r.wall))].filter(w=>!process.env.BOULDER_WALL||w===process.env.BOULDER_WALL)) {
  const dir=path.join(OUT,wall);fs.mkdirSync(dir,{recursive:true})
  const saved=process.env.REPLAY==='1'?JSON.parse(gunzipSync(fs.readFileSync(path.join(dir,'prepared.json.gz')))):undefined
  const d=JSON.parse(await page.evaluate(async({url,saved})=>JSON.stringify(await window.redraw.load(url,saved?JSON.parse(saved):undefined)),{url:'data:image/png;base64,'+fs.readFileSync(`colorfirst/${wall}/photo.png`).toString('base64'),saved:saved?JSON.stringify(saved):undefined}))
  if(!saved)fs.writeFileSync(path.join(dir,'prepared.json.gz'),gzipSync(JSON.stringify(d.prepared)));delete d.prepared
  fs.writeFileSync(path.join(dir,'segments.json.gz'),gzipSync(JSON.stringify(d.segments)));delete d.segments
  fs.writeFileSync(path.join(dir,'detection.json'),JSON.stringify(d,null,2));assert(d.cacheHit);console.log(wall,d.timing,'detailMs',d.detailMs,'details',d.details.length)
  for(const {color} of rows.filter(r=>r.wall===wall)) {
   const rd=path.join(dir,color);fs.mkdirSync(rd,{recursive:true})
   const baseline=JSON.parse(fs.readFileSync(`colorfirst/${wall}/${color}/round4-output.json`))
   const result=await page.evaluate(({color,wall,baseline})=>window.redraw.route(color,wall,baseline),{color,wall,baseline})
   for(const k of ['card','art','frontal','baseline','raw'])fs.writeFileSync(path.join(rd,k+'.png'),Buffer.from(result[k],'base64'))
   for(const k of ['svg','artSvg','rawSvg'])fs.writeFileSync(path.join(rd,k+'.svg'),result[k])
   for(const k of ['audit','geo'])fs.writeFileSync(path.join(rd,k+'.json'),JSON.stringify(result[k],null,2))
   assert(result.geo.shapes.length>0,wall+'/'+color+' empty');assert(!result.svg.includes('<image'));assert(!result.geo.cutout)
   assert(!result.geo.shapes.some(s=>'role' in s));assert.equal(result.geo.style,'redraw')
   console.log(' ',color,result.geo.shapes.length,'objects;',result.audit.detailMasks,'details;',Math.round(result.audit.timing.geometryMs),'ms')
  }
 }
 assert.deepEqual(errors,[])
} finally {await browser.close()}
