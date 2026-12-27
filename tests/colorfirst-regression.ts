/** Verify the baseline against the actual frozen round-4 commit, and replay
 * learned outputs without running/replacing/mocking neural inference. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { computeGeo } from '../src/lib/geo/compute'
import type { GeoInput, GeoShape } from '../src/lib/geo/types'
import { checkGreyRidges } from './geo/ridge-check.mjs'

const root=path.resolve('colorfirst'),baselineCommit='35065fa'
const read=(file:string)=>JSON.parse(fs.readFileSync(file,'utf8'))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'colorfirst-control-'))
const browser=await chromium.launch(browserOptions)
const rendered=(shapes:GeoShape[])=>shapes.map(s=>({kind:s.kind,id:s.id,d:s.d,regions:s.regions,bolts:s.bolts,bb:s.bb}))
  .map(s=>JSON.parse(JSON.stringify(s,(_,v)=>typeof v==='number'?Math.round(v*1e7)/1e7:v)))
try{
  execFileSync('tar',['-x','-C',tmp],{input:execFileSync('git',['archive','--format=tar',baselineCommit,'src'])})
  fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}')
  const previous=await import(pathToFileURL(path.join(tmp,'src/lib/geo/compute.ts')).href)
  const page=await browser.newPage()
  await page.evaluate('globalThis.__name = fn => fn')
  const cache=new Map<string,Uint8ClampedArray>(),results=[]
  for(const row of read(path.join(root,'timings.json')).report){
    const directory=path.join(root,row.wall,row.color),data=read(path.join(directory,'geo-input.json'))
    let rgba=cache.get(row.wall)
    if(!rgba){
      const raw=await page.evaluate(async({src,w,h})=>{
        const im=new Image();im.src=src;await im.decode()
        const c=document.createElement('canvas');c.width=w;c.height=h
        const ctx=c.getContext('2d',{willReadFrequently:true})!
        ctx.drawImage(im,0,0);im.src=c.toDataURL('image/jpeg',.9);await im.decode();ctx.drawImage(im,0,0)
        return await new Promise<string>(resolve=>{
          const r=new FileReader();r.onload=()=>resolve((r.result as string).split(',')[1])
          r.readAsDataURL(new Blob([ctx.getImageData(0,0,w,h).data]))
        })
      },{src:'data:image/png;base64,'+fs.readFileSync(path.join(root,row.wall,'photo.png')).toString('base64'),w:data.w,h:data.h})
      rgba=new Uint8ClampedArray(Buffer.from(raw,'base64'));cache.set(row.wall,rgba)
    }
    const input:GeoInput={...data,rgba,key:'replay'},old=previous.computeGeo(input),baseline=computeGeo(input)
    assert.deepEqual(rendered(old.shapes),rendered(baseline.shapes),`${row.wall}/${row.color}: original style is unchanged`)
    assert.deepEqual(rendered(old.shapes),rendered(read(path.join(directory,'round4-output.json')).shapes),'saved baseline is actual round 4')
    assert.deepEqual(old.wall.lines,baseline.wall?.lines)
    assert.deepEqual(rendered(old.wall.volumes),rendered(baseline.wall?.volumes??[]),'original context geometry')
    assert.deepEqual(old.dots,baseline.dots,'original t-nut grid')
    const e=JSON.parse(gunzipSync(fs.readFileSync(path.join(root,row.wall,'evidence.json.gz'))).toString())
    e.depth.data=Float32Array.from(e.depth.data)
    e.lines.distance=Float32Array.from(e.lines.distance);e.lines.angle=Float32Array.from(e.lines.angle)
    const result=computeGeo({...input,style:'colorfirst',evidence:e})
    assert.deepEqual(rendered(result.shapes),rendered(read(path.join(directory,'geo-output.json')).shapes),'new replay matches real worker')
    assert.deepEqual(result.wall?.lines,read(path.join(directory,'geo-output.json')).wall.lines,'replayed learned structure lines')
    if(row.wall==='yellow-real'&&row.color==='yellow')checkGreyRidges(result.shapes.find(s=>s.kind==='support'))
    results.push({wall:row.wall,color:row.color,baselineUnchanged:true,liveWorkerReplayMatches:true})
  }
  fs.writeFileSync(path.join(root,'regression.json'),JSON.stringify({baselineCommit,identicalPixelsAndSelections:true,results},null,2))
  console.log(`${results.length} controlled comparisons passed against ${baselineCommit}.`)
}finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
