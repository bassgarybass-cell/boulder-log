import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { browserOptions } from './browser.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4188',OUT=path.resolve(process.env.OUT??'colorfirst/ui')
fs.mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch({...browserOptions,args:[...browserOptions.args,'--enable-unsafe-webgpu']})
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2})
const errors=[],checks={}
page.on('pageerror',e=>errors.push(e.message))
const waitGeo=style=>page.waitForSelector(`[data-testid=geo-view][data-render-style-shown=${style}] svg`,{timeout:120000})
async function record(){
  return page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
    try{return await new Promise((resolve,reject)=>{const r=db.transaction('problems').objectStore('problems').get('colorfirst-ui');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
    finally{db.close()}
  })
}
try{
  await page.goto(BASE+'/#/')
  await page.waitForSelector('[data-testid=add]')
  const selection=JSON.parse(fs.readFileSync('colorfirst/yellow-real/yellow/geo-input.json'))
  const image=fs.readFileSync('colorfirst/yellow-real/photo.png').toString('base64')
  await page.evaluate(async({selection,image})=>{
    const src=new Image();src.src='data:image/png;base64,'+image;await src.decode()
    const canvas=document.createElement('canvas');canvas.width=src.width;canvas.height=src.height
    canvas.getContext('2d').drawImage(src,0,0)
    const photo=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.9))
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
    await new Promise((resolve,reject)=>{
      const t=db.transaction('problems','readwrite')
      t.objectStore('problems').put({...selection,id:'colorfirst-ui',imgW:selection.w,imgH:selection.h,photo,
        name:'黄线',color:'yellow',date:'2026-10-21',gym:'Frontal test',grade:'V3',angle:0,status:'project',attempts:0,notes:'',video:'',
        createdAt:Date.now(),updatedAt:Date.now(),rectified:true})
      t.oncomplete=resolve;t.onerror=()=>reject(t.error)
    });db.close()
  },{selection,image})
  await page.goto(BASE+'/#/p/colorfirst-ui')
  await waitGeo('round4')
  const original=await page.locator('[data-testid=geo-view] svg').innerHTML()
  await page.click('[data-render-style=colorfirst]')
  await waitGeo('colorfirst')
  const rendered=await page.locator('[data-testid=geo-view] svg').innerHTML()
  assert.notEqual(rendered,original);checks.changedGeometry=true
  const p=await record()
  assert.equal(p.renderStyle,'colorfirst')
  assert.equal(p.geo.style,'colorfirst')
  assert(p.geo.colorFirst.evidenceId);checks.persisted=true
  assert.equal(p.geo.shapes.filter(s=>s.kind==='hold').length,12)
  assert.equal(p.geo.shapes.filter(s=>s.structure?.method==='pocket').length,2)
  assert(p.geo.shapes.some(s=>s.kind==='support'&&s.regions.length===5))
  checks.yellowInventory=true
  assert(p.holds.every(h=>h.role==='route'));checks.noAutoRoles=true
  await page.screenshot({path:path.join(OUT,'detail-colorfirst.png')})
  await page.reload();await waitGeo('colorfirst');checks.reload=true
  await page.click('[data-testid=open-share]')
  await page.click('[data-fmt="9:16"]')
  await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=colorfirst][data-fmt-shown="9:16"]')
  const preview=await page.locator('[data-testid=share-preview]').evaluate(async img=>{
    await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0)
    return {w:c.width,h:c.height,data:c.toDataURL().split(',')[1]}
  })
  assert.deepEqual([preview.w,preview.h],[1080,1920]);checks.exportSize=true
  fs.writeFileSync(path.join(OUT,'export.png'),Buffer.from(preview.data,'base64'))
  await page.screenshot({path:path.join(OUT,'share-colorfirst.png')})
  await page.locator('[data-testid=share-sheet] [data-render-style=round4]').click()
  await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=round4]')
  assert.equal((await record()).renderStyle,'round4');checks.originalToggle=true
  await page.locator('[data-testid=share-sheet] [data-render-style=colorfirst]').click()
  await page.waitForSelector('[data-testid=share-preview][data-render-style-shown=colorfirst]')
  await page.context().setOffline(true)
  await page.reload()
  await waitGeo('colorfirst');checks.cachedOffline=true
  await page.context().setOffline(false)
  await page.evaluate(async()=>{
    // The app SW can also cache same-origin weights. Retain the app shell, but
    // remove every weight response to exercise a genuine offline cache miss.
    for(const name of await caches.keys()){
      const cache=await caches.open(name)
      for(const request of await cache.keys())if(/\/models\/.*\.onnx/.test(request.url))await cache.delete(request)
    }
    const db=await new Promise(resolve=>{const r=indexedDB.open('boulder-log');r.onsuccess=()=>resolve(r.result)})
    await new Promise((resolve,reject)=>{
      const t=db.transaction(['problems','formEvidence'],'readwrite')
      t.objectStore('formEvidence').clear()
      const store=t.objectStore('problems'),r=store.get('colorfirst-ui')
      r.onsuccess=()=>{const p=r.result;delete p.geo;store.put(p)}
      t.oncomplete=resolve;t.onerror=()=>reject(t.error)
    });db.close()
  })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('线路图生成失败', {exact:false}).waitFor({timeout:120000})
  await page.click('[data-render-style=round4]')
  await waitGeo('round4');checks.missingModelRecovery=true
  assert.deepEqual(errors,[])
}finally{
  fs.writeFileSync(path.join(OUT,'checks.json'),JSON.stringify({checks,errors},null,2))
  await browser.close()
}
console.log(checks)
