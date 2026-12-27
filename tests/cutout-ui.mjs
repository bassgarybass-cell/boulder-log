import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4297',OUT=process.env.OUT??'cutout/ui'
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
     const t=db.transaction('problems','readwrite');t.objectStore('problems').put({...input,id:'cutout-ui',imgW:input.w,imgH:input.h,photo,
       name:'黄线',color:'yellow',date:'2026-10-21',gym:'Cutout evaluation',grade:'V3',angle:0,status:'project',attempts:0,notes:'',video:'',
       createdAt:1,updatedAt:1,rectified:true,renderStyle:'cutout'});t.oncomplete=res;t.onerror=()=>rej(t.error)
   });db.close()
 },{input,image})
 await page.goto(BASE+'/#/p/cutout-ui')
 const wait=()=>page.waitForSelector('[data-testid=geo-view][data-render-style-shown=cutout] svg image',{timeout:120000})
 await wait();assert((await page.locator('[data-testid=geo-view] svg').innerHTML()).includes('#EEEBE4'));console.log('Detail ready');await page.screenshot({path:OUT+'/detail-frontal.png'})
 const imageBefore=await page.locator('[data-testid=geo-view] svg image').getAttribute('href')
 await page.click('[data-view=structure]');await wait();await page.screenshot({path:OUT+'/detail-original-angle.png'})
 assert.equal(await page.locator('[data-testid=geo-view] svg image').getAttribute('href'),imageBefore,'both modes reuse same matte')
 await page.click('[data-testid=open-share]')
 await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=cutout]',{timeout:120000})
 assert.equal(await page.locator('[data-bg-btn=charcoal]').count(),0,'cutouts stay on paper')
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
 console.log('Round4 share ready');await page.goto(BASE);await page.goto(BASE+'/#/p/cutout-ui');await page.waitForSelector('[data-testid=geo-view][data-render-style-shown=round4] svg')
 assert.equal(await page.locator('[data-testid=geo-view] svg image').count(),0)
 console.log('Switch detail to cutout');await page.click('[data-render-style=cutout]');await wait();console.log('Cache switch verified')
 assert.deepEqual(errors,[])
 fs.writeFileSync(OUT+'/checks.json',JSON.stringify({detail:true,bothModesSameMatte:true,share9x16:true,styleCacheIsolation:true,noPageErrors:true,exportOnly:true},null,2))
} catch(e) {await page.screenshot({path:OUT+'/failure.png'});throw e} finally {await browser.close()}
