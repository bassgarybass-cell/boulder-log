import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4192',OUT=path.resolve('cutout/ui')
fs.mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch(browserOptions),page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2})
const checks={},errors=[],modelRequests=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('request',r=>{if(/\.onnx|huggingface|\/models\//.test(r.url()))modelRequests.push(r.url())})
const wait=style=>page.waitForSelector(`[data-testid=geo-view][data-render-style-shown=${style}] svg`,{timeout:180000})
async function record(patch){return page.evaluate(async patch=>{
 const db=await new Promise((res,rej)=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
 try{return await new Promise((res,rej)=>{const t=db.transaction('problems',patch?'readwrite':'readonly'),s=t.objectStore('problems'),r=s.get('cutout-ui');let value
 r.onsuccess=()=>{value=r.result;if(patch){value={...value,...patch,updatedAt:Date.now()};s.put(value)}};t.oncomplete=()=>res(value);t.onerror=()=>rej(t.error)})}finally{db.close()}
},patch)}
try{
 await page.goto(BASE+'/#/');await page.waitForSelector('[data-testid=add]')
 await primeModelCache(page)
 const selection=JSON.parse(fs.readFileSync('cutout/yellow-real/yellow/input.json')),image=fs.readFileSync('cutout/yellow-real/photo.png').toString('base64')
 await page.evaluate(async({selection,image})=>{
  const src=new Image();src.src='data:image/png;base64,'+image;await src.decode();const c=document.createElement('canvas');c.width=src.width;c.height=src.height;c.getContext('2d').drawImage(src,0,0)
  const photo=await new Promise(r=>c.toBlob(r,'image/jpeg',.9)),db=await new Promise(res=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>res(r.result)})
  await new Promise((res,rej)=>{const t=db.transaction('problems','readwrite');t.objectStore('problems').put({...selection,id:'cutout-ui',imgW:selection.w,imgH:selection.h,photo,
   name:'黄线剪影',color:'yellow',renderStyle:'cutout',bg:'charcoal',date:'2026-10-21',gym:'Frontal test',grade:'V3',angle:0,status:'project',attempts:0,notes:'',video:'',createdAt:Date.now(),updatedAt:Date.now(),rectified:true});t.oncomplete=res;t.onerror=()=>rej(t.error)});db.close()
 },{selection,image})
 await page.goto(BASE+'/#/p/cutout-ui');await wait('cutout')
 let p=await record();assert.equal(p.geo.style,'cutout');assert.equal(p.geo.cutout.layers.length,p.geo.shapes.length)
 assert.equal(p.geo.cutout.refinement.objects.length,p.geo.shapes.length);checks.realCropSam=true
 assert(p.geo.cutout.layers.every(l=>l.png.startsWith('data:image/png;base64,')));assert(p.holds.every(h=>h.role==='route'))
 checks.persistedSelfContainedAlpha=true;checks.noAutoRoles=true
 assert.equal(await page.locator('[data-testid=geo-view] image').count(),p.geo.cutout.layers.length)
 await page.screenshot({path:path.join(OUT,'detail-frontal.png')})
 const frontal=await page.locator('[data-testid=geo-view] svg').innerHTML()
 await page.click('[data-view=structure]');await page.waitForFunction(old=>document.querySelector('[data-testid=geo-view] svg')?.innerHTML!==old,frontal)
 assert.equal(await page.locator('[data-testid=geo-view] image').count(),p.geo.cutout.layers.length)
 await page.screenshot({path:path.join(OUT,'detail-original-angle.png')});checks.bothViews=true
 await page.click('[data-view=photo]');await page.waitForSelector('[data-testid=geo-view]',{state:'detached'});checks.photoView=true
 await page.click('[data-view=geo]');await wait('cutout')
 await page.click('[data-testid=open-share]')
 for(const fmt of ['4:5','9:16']){
  await page.click(`[data-fmt="${fmt}"]`)
  const loc=page.locator(`[data-testid=share-preview][data-render-style-shown=cutout][data-fmt-shown="${fmt}"]`);await loc.waitFor()
  const result=await loc.evaluate(async im=>{await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);return{w:c.width,h:c.height,png:c.toDataURL().split(',')[1]}})
  assert.deepEqual([result.w,result.h],[1080,fmt==='9:16'?1920:1350]);fs.writeFileSync(path.join(OUT,`export-${fmt.replace(':','x')}.png`),Buffer.from(result.png,'base64'))
 }
 checks.bothExportSizes=true
 await page.click('[data-style-btn=structure]');await page.waitForSelector('[data-testid=share-preview][data-style=structure][data-render-style-shown=cutout]');checks.originalAngleExport=true
 await page.screenshot({path:path.join(OUT,'share.png')})
 await page.locator('[data-testid=share-sheet] [data-render-style=round4]').click();await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=round4]')
 await page.reload();await wait('round4');assert.equal(await page.locator('[data-testid=geo-view] image').count(),0);checks.classicToggle=true
 await page.click('[data-render-style=cutout]');await wait('cutout')
 const requestsBeforeOffline=modelRequests.length
 await page.context().setOffline(true);await page.reload();await wait('cutout');checks.cachedOffline=true
 assert.equal(modelRequests.length,requestsBeforeOffline);checks.cachedRenderNeedsNoModels=true
 await page.context().setOffline(false)
 p=await record();const oldKey=p.geo.key
 // Explicit manual edit; never generated from image evidence.
 await record({holds:p.holds.map((h,i)=>({...h,role:i===0?'start':i===1?'top':h.role}))})
 await page.reload();await wait('cutout');p=await record();assert.notEqual(p.geo.key,oldKey)
 assert((await page.locator('[data-testid=geo-view] svg').innerHTML()).includes('>起<'))
 assert((await page.locator('[data-testid=geo-view] svg').innerHTML()).includes('>顶<'));checks.manualRoles=true;checks.invalidatedCache=true
 await page.screenshot({path:path.join(OUT,'manual-markers.png')})
 assert.deepEqual(errors,[])
}finally{fs.writeFileSync(path.join(OUT,'checks.json'),JSON.stringify({checks,errors,modelRequests},null,2));await browser.close()}
console.log(checks)
