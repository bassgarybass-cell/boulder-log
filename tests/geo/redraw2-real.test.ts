import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { browserOptions } from '../browser.mjs'
import { redrawGeometry } from '../../src/lib/redraw/geometry'
import { yellowGuard } from './redraw2-guard'

test('real yellow masks regenerate straight pockets, five shared-apex faces and four unchanged grip silhouettes',async()=>{
 const prep=JSON.parse(gunzipSync(fs.readFileSync('redraw2/yellow-real/prepared.json.gz')).toString())
 const browser=await chromium.launch(browserOptions)
 try {
  const page=await browser.newPage()
  const rgba=await page.evaluate(async({src,w,h})=>{
   const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d')!.drawImage(im,0,0)
   return Array.from(c.getContext('2d')!.getImageData(0,0,w,h).data)
  },{src:'data:image/png;base64,'+fs.readFileSync('colorfirst/yellow-real/photo.png').toString('base64'),w:prep.w,h:prep.h})
  prep.rgba=Uint8ClampedArray.from(rgba)
  for(const s of prep.segments)s.mask=Uint8Array.from(s.mask)
  const previous=JSON.parse(fs.readFileSync('redraw/yellow-real/yellow/geo.json','utf8'))
  for(const toneCount of [3,4,5] as const)yellowGuard(redrawGeometry(prep,'yellow','test',undefined,toneCount).geo,previous)
 }finally{await browser.close()}
})
