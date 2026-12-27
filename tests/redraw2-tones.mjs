import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {chromium} from 'playwright'
import {browserOptions} from './browser.mjs'
const BASE=process.env.BASE??'http://127.0.0.1:4304',OUT='redraw2/tones'
const rows=[['yellow-real','yellow'],['wall-red-blue','teal'],['wc-render-2','black'],['wc-render-4','red']]
const browser=await chromium.launch(browserOptions),page=await browser.newPage(),errors=[]
page.on('pageerror',e=>errors.push(String(e)))
try {
 await page.goto(BASE+'/tests/redraw2.html');await page.waitForFunction(()=>window.redraw)
 for(const [wall,color] of rows) {
  const saved=gunzipSync(fs.readFileSync(`redraw2/${wall}/prepared.json.gz`)).toString(),url='data:image/png;base64,'+fs.readFileSync(`colorfirst/${wall}/photo.png`).toString('base64')
  await page.evaluate(async({saved,url})=>{await window.redraw.load(url,JSON.parse(saved))},{saved,url})
  const baseline=JSON.parse(fs.readFileSync(`colorfirst/${wall}/${color}/round4-output.json`))
  for(const toneCount of [3,4,5]) {
   const result=await page.evaluate(({wall,color,baseline,toneCount})=>window.redraw.route(color,wall,baseline,toneCount),{wall,color,baseline,toneCount})
   const dir=`${OUT}/${wall}/${color}/${toneCount}`;fs.mkdirSync(dir,{recursive:true})
   for(const k of ['card','art','raw'])fs.writeFileSync(dir+'/'+k+'.png',Buffer.from(result[k],'base64'))
   fs.writeFileSync(dir+'/svg.svg',result.svg);fs.writeFileSync(dir+'/geo.json',JSON.stringify(result.geo,null,2))
  }
  console.log('Tone variants',wall,color)
 }
 if(errors.length)throw new Error(errors.join('\n'))
}finally{await browser.close()}
