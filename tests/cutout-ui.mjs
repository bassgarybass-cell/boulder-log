import {chromium} from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {browserOptions} from './browser.mjs'
import {primeModelCache} from './model-cache.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4194',OUT=path.resolve('cutout/validation/ui')
fs.mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch({...browserOptions,args:[...browserOptions.args,'--enable-unsafe-webgpu']})
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2}),errors=[],checks={}
page.on('pageerror',e=>errors.push(e.message))
const waitGeo=style=>page.waitForSelector(`[data-testid=geo-view][data-render-style-shown=${style}] svg`,{timeout:180000})
async function record(){return page.evaluate(async()=>{
 const d=await new Promise((res,rej)=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
 try{return await new Promise((res,rej)=>{const r=d.transaction('problems').objectStore('problems').get('cutout-ui');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}finally{d.close()}
})}
try{
 await page.goto(BASE+'/#/');await page.waitForSelector('[data-testid=add]');await primeModelCache(page)
 const selection=JSON.parse(fs.readFileSync('colorfirst/yellow-real/yellow/geo-input.json'))
 await page.evaluate(async({selection,image})=>{
  const im=new Image();im.src='data:image/png;base64,'+image;await im.decode()
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0)
  const photo=await new Promise(res=>c.toBlob(res,'image/jpeg',.9))
  const d=await new Promise(res=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>res(r.result)})
  await new Promise((res,rej)=>{const t=d.transaction('problems','readwrite');t.objectStore('problems').put({...selection,id:'cutout-ui',imgW:selection.w,imgH:selection.h,photo,
   name:'黄线',color:'yellow',date:'2026-10-21',gym:'Two-layer test',grade:'V3',angle:0,status:'project',attempts:0,notes:'',video:'',createdAt:Date.now(),updatedAt:Date.now(),rectified:true});t.oncomplete=res;t.onerror=()=>rej(t.error)})
  d.close()
 },{selection,image:fs.readFileSync('colorfirst/yellow-real/photo.png').toString('base64')})
 await page.goto(BASE+'/#/p/cutout-ui');await waitGeo('round4')
 await page.click('[data-render-style=cutout]');await waitGeo('cutout')
 assert(await page.locator('[data-testid=geo-view] image').count()===15);checks.photoLayers=true
 const p=await record();assert.equal(p.renderStyle,'cutout');assert(p.geo.cutout.layers.every(l=>l.source==='sam-crop'));checks.realSAM=true
 assert.equal(p.geo.cutout.layers.filter(l=>l.id.includes('knob')).length,4);checks.yellowMountedHolds=true
 assert(p.holds.every(h=>h.role==='route'));checks.noAutoRoles=true
 await page.screenshot({path:path.join(OUT,'detail.png')})
 for(const view of ['structure','geo']){await page.click(`[data-view=${view}]`);await waitGeo('cutout');assert.equal(await page.locator('[data-testid=geo-view] image').count(),15)}
 checks.bothViews=true
 await page.click('[data-testid=open-share]')
 for(const fmt of ['4:5','9:16']){
  await page.click(`[data-fmt="${fmt}"]`)
  const selector=`[data-testid=share-preview][data-render-style-shown=cutout][data-fmt-shown="${fmt}"]`
  await page.waitForSelector(selector)
  const png=await page.locator(selector).evaluate(async im=>{await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);return {w:c.width,h:c.height,data:c.toDataURL().split(',')[1]}})
  assert.deepEqual([png.w,png.h],[1080,fmt==='9:16'?1920:1350]);fs.writeFileSync(path.join(OUT,`export-${fmt.replace(':','x')}.png`),Buffer.from(png.data,'base64'))
 }
 checks.bothExportSizes=true
 await page.screenshot({path:path.join(OUT,'share.png')})
 await page.reload();await waitGeo('cutout');checks.persisted=true
 await page.context().setOffline(true);await page.reload();await waitGeo('cutout');checks.cachedOffline=true
 await page.context().setOffline(false)
 await page.click('[data-render-style=round4]');await waitGeo('round4');assert.equal(await page.locator('[data-testid=geo-view] image').count(),0);checks.classicToggle=true
 assert.deepEqual(errors,[])
}finally{
 fs.writeFileSync('cutout/ui-checks.json',JSON.stringify({checks,errors},null,2));await browser.close()
}
console.log(checks)
