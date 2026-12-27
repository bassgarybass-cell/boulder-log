import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { chromium } from 'playwright'
import { browserOptions } from '../../tests/browser.mjs'
const root=path.resolve('cutout'),rows=JSON.parse(fs.readFileSync(path.join(root,'timings.json'))).report
const browser=await chromium.launch(browserOptions),page=await browser.newPage()
const bg={r:22,g:24,b:27,alpha:1}
const text=(label,w,h=70)=>Buffer.from(`<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#202327"/><text x="24" y="45" font-family="sans-serif" font-size="27" fill="#eeeae4">${label}</text></svg>`)
async function panel(file,w,h){return sharp(file).resize(w,h,{fit:'contain',background:bg}).png().toBuffer()}
async function triptych(files,labels,out,width=1000,height=1440){
 const layers=[]
 for(let i=0;i<files.length;i++){
  layers.push({input:await panel(files[i],width,height),left:i*width,top:70})
  layers.push({input:text(labels[i],width),left:i*width,top:0})
 }
 await sharp({create:{width:width*files.length,height:height+70,channels:4,background:bg}}).composite(layers).png().toFile(out)
}
try{
 await page.goto((process.env.BASE??'http://127.0.0.1:4193')+'/tests/cutout.html')
 for(const r of rows){
  const dir=path.join(root,r.wall,r.color),photo=path.join('colorfirst',r.wall,'photo.png')
  const g=JSON.parse(fs.readFileSync(path.join('colorfirst',r.wall,r.color,'round4-output.json')))
  // Re-render the verified round-4 shapes with their original raster-to-card
  // transform replaced by identity solely for spatially registered QA crops.
  const raw=await page.evaluate(({g,color})=>window.cutoutBaseline(g,color),{g,color:r.color})
  fs.writeFileSync(path.join(dir,'round4-art.png'),Buffer.from(raw,'base64'))
  await triptych([photo,path.join(dir,'round4-charcoal-9x16.png'),path.join(dir,'share-charcoal-9x16.png')],
    [`${r.wall} / ${r.color} | photo`,'Round 4 | F1','Two layers | F1'],path.join(dir,'comparison.png'),1080,1920)
  const h=Math.round(g.h/g.w*900)
  await triptych([photo,path.join(dir,'round4-art.png'),path.join(dir,'cutout.png')],
    ['Photograph','Round 4','Photographic cutout'],path.join(dir,'comparison-art.png'),900,h)
  await triptych([photo,path.join(dir,'lines-alternative.png'),path.join(dir,'cutout.png')],
    ['Photograph','Holds + support lines','Holds + photo volumes'],path.join(dir,'volume-comparison.png'),900,h)
 }
 const cells=[]
 for(let i=0;i<rows.length;i++){
  const r=rows[i],dir=path.join(root,r.wall,r.color)
  const thumb=await panel(path.join(dir,'comparison-art.png'),720,355)
  const label=await sharp(text(`${r.wall} / ${r.color}`,720,70)).resize(720,45).png().toBuffer()
  cells.push({input:thumb,left:(i%3)*740+10,top:Math.floor(i/3)*420+125})
  cells.push({input:label,left:(i%3)*740+10,top:Math.floor(i/3)*420+80})
 }
 cells.push({input:text('19 routes | photo - round 4 - two photographic layers',2220,70),left:0,top:0})
 await sharp({create:{width:2220,height:80+Math.ceil(rows.length/3)*420,channels:4,background:bg}}).composite(cells).png().toFile(path.join(root,'overview.png'))
 // Automatically choose the union of route-coloured volume bounds. No hand crop.
 const yellow=path.join(root,'yellow-real','yellow'),g=JSON.parse(fs.readFileSync(path.join(yellow,'geo-output.json')))
 const volumes=g.shapes.filter(s=>s.kind==='vol'),b=[Math.min(...volumes.map(v=>v.bb[0])),Math.min(...volumes.map(v=>v.bb[1])),Math.max(...volumes.map(v=>v.bb[2])),Math.max(...volumes.map(v=>v.bb[3]))]
 const margin=Math.max(b[2]-b[0],b[3]-b[1])*.07
 const x=Math.max(0,Math.floor(b[0]-margin)),y=Math.max(0,Math.floor(b[1]-margin)),w=Math.min(g.w,Math.ceil(b[2]+margin))-x,h=Math.min(g.h,Math.ceil(b[3]+margin))-y
 const crops=[]
 for(const [i,file] of [path.join('colorfirst','yellow-real','photo.png'),path.join(yellow,'round4-art.png'),path.join(yellow,'cutout.png')].entries()){
  const dest=path.join(root,`yellow-closeup-${i}.png`)
  await sharp(file).extract({left:x,top:y,width:w,height:h}).png().toFile(dest);crops.push(dest)
 }
 await triptych(crops,['Photo | four mounted holds','Round 4','Two layers'],path.join(root,'yellow-volumes-closeup.png'),1200,Math.round(1200*h/w))
 for(const file of crops)fs.unlinkSync(file)
 fs.writeFileSync(path.join(root,'closeup-crop.json'),JSON.stringify({method:'union of automatically detected route-coloured volume bounds + 7 percent margin',x,y,w,h},null,2))
 console.log(`Rendered ${rows.length} large triptychs, spatial comparisons, volume alternatives, overview and yellow closeup.`)
}finally{await browser.close()}
