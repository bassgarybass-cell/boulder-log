/** Verify the frozen round-4 renderer and source-pixel cutout replay. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { computeGeo } from '../src/lib/geo/compute'
import type { GeoInput, GeoShape } from '../src/lib/geo/types'
import { matteShape } from '../src/lib/cutout/matte'
import { cardSvg } from '../src/lib/geo/svg'
import type { Problem } from '../src/lib/types'

const root=path.resolve('cutout'),baselineCommit='35065fa'
const read=(file:string)=>JSON.parse(fs.readFileSync(file,'utf8'))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cutout-control-'))
const browser=await chromium.launch(browserOptions)
const rendered=(shapes:GeoShape[])=>shapes.map(s=>({kind:s.kind,id:s.id,d:s.d,regions:s.regions,bolts:s.bolts,bb:s.bb}))
  .map(s=>JSON.parse(JSON.stringify(s,(_,v)=>typeof v==='number'?Math.round(v*1e7)/1e7:v)))
try{
  execFileSync('tar',['-x','-C',tmp],{input:execFileSync('git',['archive','--format=tar',baselineCommit,'src'])})
  fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}')
  const previous=await import(pathToFileURL(path.join(tmp,'src/lib/geo/compute.ts')).href)
  const oldSvg=await import(pathToFileURL(path.join(tmp,'src/lib/geo/svg.ts')).href)
  const page=await browser.newPage()
  await page.evaluate('globalThis.__name = fn => fn')
  const cache=new Map<string,Uint8ClampedArray>(),results=[]
  for(const row of read(path.join(root,'timings.json')).report){
    const directory=path.join(root,row.wall,row.color),data=read(path.join(directory,'input.json'))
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
    assert.deepEqual(rendered(old.shapes),rendered(read(path.join(directory,'round4.json')).shapes),'saved baseline is actual round 4')
    assert.deepEqual(old.wall.lines,baseline.wall?.lines)
    assert.deepEqual(rendered(old.wall.volumes),rendered(baseline.wall?.volumes??[]),'original context geometry')
    assert.deepEqual(old.dots,baseline.dots,'original t-nut grid')
    const current=computeGeo({...input,style:'cutout'}),saved=read(path.join(directory,'output.json'))
    assert.deepEqual(rendered(current.shapes),rendered(saved.shapes),'saved cutout shape inventory replays')
    for(const sh of current.shapes){
      const crop=saved.cutout.refinement.objects.find((x:{id:string})=>x.id===sh.id)
      assert(crop,'every material instance was crop-refined')
      if(crop.accepted) sh.contour=crop.contour
      const raw=matteShape(input,sh)!,layer=saved.cutout.layers.find((l:{id:string})=>l.id===sh.id)
      assert(raw&&layer)
      assert.deepEqual(raw.stats,layer.stats,'actual source-pixel matte replays')
      const png='data:image/png;base64,'+fs.readFileSync(path.join(directory,layer.file)).toString('base64')
      const decoded=await page.evaluate(async({png,w,h})=>{
        const im=new Image();im.src=png;await im.decode();const c=document.createElement('canvas');c.width=w;c.height=h
        const ctx=c.getContext('2d')!;ctx.drawImage(im,0,0)
        return Array.from(ctx.getImageData(0,0,w,h).data).filter((_,i)=>i%4===3)
      },{png,w:raw.w,h:raw.h})
      assert.deepEqual(decoded,Array.from(raw.rgba).filter((_,i)=>i%4===3),'PNG alpha exactly equals computed matte')
    }
    const p={...data,id:row.wall,name:row.color,color:row.color,date:'2026-10-20',gym:row.wall,status:'project',attempts:0,angle:0,grade:''} as Problem
    assert.equal(cardSvg(p,baseline,'9:16','charcoal'),oldSvg.cardSvg(p,old,'9:16','charcoal'),'actual round-4 renderer is unchanged')
    results.push({wall:row.wall,color:row.color,baselineUnchanged:true,matteAndPngReplayMatches:true,rendererUnchanged:true})
  }
  fs.writeFileSync(path.join(root,'regression.json'),JSON.stringify({baselineCommit,identicalPixelsAndSelections:true,results},null,2))
  console.log(`${results.length} controlled comparisons passed against ${baselineCommit}.`)
}finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
