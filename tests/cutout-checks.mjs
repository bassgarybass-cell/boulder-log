import fs from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
const routes=JSON.parse(fs.readFileSync('colorfirst/review.json')).routes
assert.equal(routes.length,19)
assert.equal(new Set(routes.map(r=>r.wall)).size,6)
assert(!routes.some(r=>r.wall.includes('banana')))
const browser=await chromium.launch(browserOptions),page=await browser.newPage(),checks=[]
try {
 for(const {wall,color} of routes) {
  const dir=`cutout/${wall}/${color}`,a=JSON.parse(fs.readFileSync(dir+'/audit.json'))
  assert(a.selected.length>0);assert.equal(a.gridPrompts,64);assert.equal(a.rawCandidates,3*(a.gridPrompts+a.extraPrompts+a.supportPrompts))
  assert(a.layers.holds.every(id=>!a.layers.volumes.includes(id)))
  assert.equal(a.layers.background,a.layers.darkFraction>.22?'paper':'charcoal')
  assert(a.layers.filledPixels>=0)
  assert(Object.values(a.timing).every(v=>Number.isFinite(v)&&v>=0))
  assert(a.fallback.every(id=>a.hierarchy.find(s=>s.id===id)?.source==='colour-fallback'))
  for(const file of ['comparison.png','card.png','art.png','frontal.png','matte.png','rgba.png','holds.png','volumes.png'])assert(fs.statSync(dir+'/'+file).size>1000)
  const alpha=await page.evaluate(async url=>{
   const img=new Image();img.src=url;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data
   let opaque=0,soft=0,clear=0
   for(let i=3;i<d.length;i+=4){if(d[i]===0)clear++;else if(d[i]===255)opaque++;else soft++}
   return {w:c.width,h:c.height,opaque,soft,clear,total:d.length/4}
  },'data:image/png;base64,'+fs.readFileSync(dir+'/matte.png').toString('base64'))
  assert(alpha.opaque>0);assert(alpha.soft>0);assert(alpha.clear>alpha.total*.5,'background is replaced, not retained wholesale')
  checks.push({wall,color,pass:true,alpha,selectedMaskNodes:a.selected.length,supportNodes:a.supports.length,fallbackNodes:a.fallback.length,background:a.layers.background,filledPixels:a.layers.filledPixels})
 }
 fs.writeFileSync('cutout/checks.json',JSON.stringify({note:'Pipeline/artifact invariants, not segmentation accuracy or completeness.',routes:checks},null,2))
 console.log('19 cutout routes: soft alpha, removed background, finite timings, explicit fallback provenance and complete artifacts passed.')
}finally{await browser.close()}
