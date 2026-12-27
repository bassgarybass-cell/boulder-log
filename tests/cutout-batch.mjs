import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const OUT=path.resolve(process.env.OUT??'cutout'),BASE=process.env.BASE??'http://127.0.0.1:4297'
const rows=JSON.parse(fs.readFileSync('colorfirst/review.json')).routes
if(process.env.CUTOUT_CLEAN==='1')rows.push({wall:'newwall',color:'blue'},{wall:'newwall',color:'black'})
const browser=await chromium.launch(browserOptions),page=await browser.newPage(),errors=[]
page.on('pageerror',e=>{errors.push(String(e));console.error(e)})
page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('[perf]'))console.log(m.text())})
const timer=setTimeout(()=>browser.close(),60*60*1000)
try {
  await page.goto(BASE+'/tests/cutout.html');await page.waitForFunction(()=>window.cutout);await page.waitForLoadState('networkidle');await primeModelCache(page)
  for(const wall of [...new Set(rows.map(r=>r.wall))].filter(w=>!process.env.BOULDER_WALL||w===process.env.BOULDER_WALL)) {
    const dir=path.join(OUT,wall);fs.mkdirSync(dir,{recursive:true})
    const src='colorfirst/'+wall+'/photo.png'
    const d=await page.evaluate(url=>window.cutout.load(url),'data:image/png;base64,'+fs.readFileSync(src).toString('base64'))
    fs.writeFileSync(path.join(dir,'proposals.json.gz'),gzipSync(JSON.stringify(d.proposals)));delete d.proposals
    fs.writeFileSync(path.join(dir,'colour-detection.json.gz'),gzipSync(JSON.stringify(d.detection)));delete d.detection
    fs.writeFileSync(path.join(dir,'segments.json.gz'),gzipSync(JSON.stringify(d.segments)));delete d.segments
    fs.writeFileSync(path.join(dir,'detection.json'),JSON.stringify(d,null,2))
    console.log(wall,d.timing,d.amg)
    for(const {color} of rows.filter(r=>r.wall===wall)) {
      const rd=path.join(dir,color);fs.mkdirSync(rd,{recursive:true})
      const baseline=JSON.parse(fs.readFileSync(`colorfirst/${wall}/${color}/round4-output.json`))
      const result=await page.evaluate(({color,wall,baseline})=>window.cutout.route(color,wall,baseline),{color,wall,baseline})
      for(const key of process.env.CUTOUT_CLEAN==='1'?['card','art','frontal','matte','rgba']:['card','art','frontal','baseline','matte','rgba','baselinePhoto'])fs.writeFileSync(path.join(rd,key+'.png'),Buffer.from(result[key],'base64'))
      fs.writeFileSync(path.join(rd,'audit.json'),JSON.stringify(result.audit,null,2))
      // Raster is already separate; avoid a duplicate multi-MB embedded SVG artifact.
      assert(result.audit.selected.length>0,wall+'/'+color+' must not be empty')
      assert(result.audit.timing.amgMs>0)
      console.log(' ',color,'selected',result.audit.selected.length,'supports',result.audit.supports.length,'fallback',result.audit.fallback.length,'cleanup',Math.round(result.audit.timing.cleanupMs))
      if(process.env.CUTOUT_CLEAN!=='1'&&(color==='yellow'||wall==='wc-render-4'||wall==='wc-render-3'&&color==='green')) {
        const line=await page.evaluate(({color,wall,baseline})=>window.cutout.route(color,wall,baseline,true),{color,wall,baseline})
        fs.writeFileSync(path.join(rd,'line-variant.png'),Buffer.from(line.art,'base64'))
      }
    }
  }
  assert.deepEqual(errors,[])
} finally {clearTimeout(timer);await browser.close()}
