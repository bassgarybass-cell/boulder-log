import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4304',OUT='redraw2/ui'
fs.mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch(browserOptions),page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2}),errors=[]
page.setDefaultTimeout(30000)
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
try {
 await page.goto(BASE);await page.waitForSelector('[data-testid=add]');await page.waitForLoadState('networkidle');await primeModelCache(page)
 const input=JSON.parse(fs.readFileSync('colorfirst/yellow-real/yellow/geo-input.json'))
 const image=fs.readFileSync('colorfirst/yellow-real/photo.png').toString('base64')
 await page.evaluate(async({input,image})=>{
   const photo=await fetch('data:image/png;base64,'+image).then(r=>r.blob())
   const db=await new Promise((res,rej)=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
   await new Promise((res,rej)=>{
     const t=db.transaction('problems','readwrite');t.objectStore('problems').put({...input,id:'redraw-ui',imgW:input.w,imgH:input.h,photo,
       name:'黄线',color:'yellow',date:'2026-10-21',gym:'Redraw evaluation',grade:'V3',angle:0,status:'project',attempts:0,notes:'',video:'',
       createdAt:1,updatedAt:1,rectified:true,renderStyle:'redraw',bg:'charcoal'});t.oncomplete=res;t.onerror=()=>rej(t.error)
   });db.close()
 },{input,image})
 await page.goto(BASE+'/#/p/redraw-ui')
 const wait=()=>page.waitForSelector('[data-testid=geo-view][data-render-style-shown=redraw] svg',{timeout:120000})
 await wait();
 const actual=await page.evaluate(async()=>{
  const db=await new Promise((res,rej)=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
  const p=await new Promise((res,rej)=>{const r=db.transaction('problems').objectStore('problems').get('redraw-ui');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});db.close();return p.geo
 })
 assert.equal(actual.shapes.filter(s=>s.kind==='vol'&&s.structure?.method==='pocket').length,2,'actual saved UI route retains both pocket volumes')
 assert.equal(actual.shapes.filter(s=>s.id.startsWith('detail-')).length,4,'actual UI route retains four local-mask grips')
 assert.equal(actual.shapes.find(s=>s.kind==='support').regions.length,5,'actual UI route has five support faces')
 fs.writeFileSync(OUT+'/actual-geo.json',JSON.stringify(actual,null,2))
 assert.equal(actual.redraw.background,'paper');assert.equal(actual.redraw.toneCount,3)
 assert.equal(await page.locator('[data-testid=geo-view] svg > rect').first().getAttribute('fill'),'#EEEBE4')
 console.log('Detail ready: two pockets, four real grips, five support faces');await page.screenshot({path:OUT+'/detail-frontal.png'})
 const pathsBefore=await page.locator('[data-testid=geo-view] svg clipPath path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d')))
 assert.equal(await page.locator('[data-testid=geo-view] svg image').count(),0)
 await page.click('[data-view=structure]');await wait();await page.screenshot({path:OUT+'/detail-original-angle.png'})
 assert.deepEqual(await page.locator('[data-testid=geo-view] svg clipPath path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d'))),pathsBefore,'both modes reuse same vector silhouettes')
 await page.click('[data-testid=open-share]')
 await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=redraw]',{timeout:120000})
 assert.equal(await page.locator('[data-bg-btn]').count(),0)
 assert.equal(await page.locator('[data-testid=share-preview]').getAttribute('data-bg'),'paper')
 await page.locator('[data-testid=share-sheet] [data-tone-count="5"]').click()
 await page.waitForSelector('[data-testid=share-preview][data-tone-count-shown="5"]',{timeout:120000})
 await page.screenshot({path:OUT+'/share-5-tones.png'})
 await page.locator('[data-testid=share-sheet] [data-tone-count="3"]').click()
 await page.waitForSelector('[data-testid=share-preview][data-bg=paper][data-tone-count-shown="3"]',{timeout:120000})
 await page.click('[data-fmt="9:16"]')
 await page.waitForSelector('[data-testid=share-preview][data-fmt-shown="9:16"]',{timeout:120000})
 await page.screenshot({path:OUT+'/share-9x16.png'})
 await page.click('[data-style-btn=structure]')
 await page.waitForSelector('[data-testid=share-preview][data-style=structure]',{timeout:120000})
 const share=await page.evaluate(async()=>{
  const r=await fetch(document.querySelector('[data-testid=share-preview]').src).then(r=>r.blob())
  return await new Promise(res=>{const f=new FileReader();f.onload=()=>res(f.result.split(',')[1]);f.readAsDataURL(r)})
 })
 fs.writeFileSync(OUT+'/share-original-angle.png',Buffer.from(share,'base64'))
 // Switch back to the established geometry renderer; cutout cache cannot leak.
 console.log('Switch share to round4');await page.locator('[data-testid=share-sheet]').locator('[data-render-style=round4]').click();console.log('Clicked round4')
 await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=round4]',{timeout:120000})
 console.log('Round4 share ready');await page.goto(BASE);await page.goto(BASE+'/#/p/redraw-ui');await page.waitForSelector('[data-testid=geo-view][data-render-style-shown=round4] svg')
 assert.equal(await page.locator('[data-testid=geo-view] svg image').count(),0)
 console.log('Switch detail to redraw');await page.click('[data-render-style=redraw]');await wait();console.log('Cache switch verified')
 assert.deepEqual(errors,[])
 fs.writeFileSync(OUT+'/checks.json',JSON.stringify({detail:true,twoPocketVolumes:true,fourRealMountedMasks:true,fiveSupportFaces:true,bothModesSameVectors:true,vectorOnly:true,share9x16:true,styleCacheIsolation:true,noPageErrors:true,exportOnly:true,paperDespiteStoredCharcoal:true,toneSelection:true,defaultTones:3},null,2))
} catch(e) {await page.screenshot({path:OUT+'/failure.png'});throw e} finally {await browser.close()}
