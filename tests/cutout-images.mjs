// Canvas-only contact sheets; no added image-processing dependency.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { browserOptions } from './browser.mjs'
const root=path.resolve(process.env.OUT??'cutout')
const rows=JSON.parse(fs.readFileSync(path.join(root,'timings.json'))).report
const url=file=>'data:image/png;base64,'+fs.readFileSync(file).toString('base64')
const browser=await chromium.launch(browserOptions)
try {
 const page=await browser.newPage()
 await page.evaluate(()=>{
  window.drawFit=async(ctx,src,x,y,w,h)=>{const im=new Image();im.src=src;await im.decode();const s=Math.min(w/im.width,h/im.height);ctx.drawImage(im,x+(w-im.width*s)/2,y+(h-im.height*s)/2,im.width*s,im.height*s)}
  window.canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.fillStyle='#1f2226';ctx.fillRect(0,0,w,h);return c}
 })
 for(const row of rows){
  const dir=path.join(root,row.wall,row.color)
  const png=await page.evaluate(async({photo,before,after,title})=>{
   const c=window.canvas(2400,1500),ctx=c.getContext('2d');ctx.fillStyle='#eeebe4';ctx.font='bold 28px sans-serif';ctx.fillText(title,24,38)
   ctx.font='22px sans-serif'
   for(const [i,label] of ['Original photo (analysis crop)','Round 4 / identical selection','Cutout / real source pixels'].entries())ctx.fillText(label,i*800+24,72)
   await window.drawFit(ctx,photo,0,90,800,1400);await window.drawFit(ctx,before,800,90,800,1400);await window.drawFit(ctx,after,1600,90,800,1400)
   return c.toDataURL('image/png').split(',')[1]
  },{photo:url(path.join(root,row.wall,'photo.png')),before:url(path.join(dir,'round4.png')),after:url(path.join(dir,'card.png')),title:row.wall+' / '+row.color})
  fs.writeFileSync(path.join(dir,'comparison.png'),Buffer.from(png,'base64'))
 }
 for(const [name,group,cols] of [['overview.png',rows,4],...[...new Set(rows.map(r=>r.wall))].map(wall=>[wall+'/overview.png',rows.filter(r=>r.wall===wall),2])]){
  await page.evaluate(({count,cols})=>{window.sheet=window.canvas(cols*600,85+Math.ceil(count/cols)*405);const ctx=window.sheet.getContext('2d');ctx.fillStyle='#eeebe4';ctx.font='bold 27px sans-serif';ctx.fillText('CUTOUT / 19 FRONTAL PALETTE ENTRIES',22,35);ctx.font='18px sans-serif';ctx.fillText('Each triptych: original photo | actual round 4 | source-pixel cutout',22,65)}, {count:group.length,cols})
  for(const [i,r] of group.entries())await page.evaluate(async({src,i,cols,label})=>{const x=i%cols*600,y=85+Math.floor(i/cols)*405,ctx=window.sheet.getContext('2d');await window.drawFit(ctx,src,x,y+22,600,375);ctx.fillStyle='#eeebe4';ctx.font='18px sans-serif';ctx.fillText(label,x+12,y+21)},{src:url(path.join(root,r.wall,r.color,'comparison.png')),i,cols,label:r.wall+' / '+r.color})
  fs.writeFileSync(path.join(root,name),Buffer.from(await page.evaluate(()=>window.sheet.toDataURL().split(',')[1]),'base64'))
 }
 // Close-up bounds come exclusively from automatically detected route volumes.
 const dir=path.join(root,'yellow-real/yellow'),g=JSON.parse(fs.readFileSync(path.join(dir,'output.json')))
 const volumes=g.cutout.layers.filter(l=>l.kind==='vol'),bounds=[Math.min(...volumes.map(l=>l.x)),Math.min(...volumes.map(l=>l.y)),Math.max(...volumes.map(l=>l.x+l.w)),Math.max(...volumes.map(l=>l.y+l.h))]
 const close=await page.evaluate(async({photo,before,layers,bounds,w,h})=>{
  const crop={x:Math.max(0,bounds[0]-20),y:Math.max(0,bounds[1]-20),w:bounds[2]-bounds[0]+40,h:bounds[3]-bounds[1]+40}
  const c=window.canvas(2700,950),ctx=c.getContext('2d');ctx.fillStyle='#eeebe4';ctx.font='bold 28px sans-serif';ctx.fillText('YELLOW VOLUMES / automatic bounds / small mounted holds',24,40)
  const source=new Image();source.src=photo;await source.decode()
  const old=new Image();old.src=before;await old.decode()
  const raw=window.canvas(w,h),rc=raw.getContext('2d');rc.fillStyle='#16181b';rc.fillRect(0,0,w,h)
  for(const layer of layers){const im=new Image();im.src=layer.png;await im.decode();rc.drawImage(im,layer.x,layer.y)}
  ctx.font='23px sans-serif'
  const scale=Math.min(880/crop.w,820/crop.h),dw=crop.w*scale,dh=crop.h*scale
  for(const [i,label] of ['Original photo','Round 4','Cutout'].entries())ctx.fillText(label,i*900+24,79)
  ctx.drawImage(source,crop.x,crop.y,crop.w,crop.h,(900-dw)/2,110,dw,dh)
  // round4-art uses the existing structural view's 1.05 full-image frame.
  const k=1/1.05,tx=w*.025*k,ty=h*.025*k
  ctx.drawImage(old,crop.x*k+tx,crop.y*k+ty,crop.w*k,crop.h*k,900+(900-dw)/2,110,dw,dh)
  ctx.drawImage(raw,crop.x,crop.y,crop.w,crop.h,1800+(900-dw)/2,110,dw,dh)
  return c.toDataURL().split(',')[1]
 },{photo:url(path.join(root,'yellow-real/photo.png')),before:url(path.join(dir,'round4-art.png')),layers:g.cutout.layers.map(l=>({...l,png:url(path.join(dir,l.file))})),bounds,w:g.w,h:g.h})
 fs.writeFileSync(path.join(root,'yellow-volumes-closeup.png'),Buffer.from(close,'base64'))
 // Same layout/selection; only the treatment of neutral supporting volumes changes.
 const experiments=['yellow-real/yellow','wall-red-blue/pink','wc-render-3/green']
 const variants=await page.evaluate(async pairs=>{
  const c=window.canvas(1800,690),ctx=c.getContext('2d');ctx.fillStyle='#eeebe4';ctx.font='bold 25px sans-serif';ctx.fillText('SUPPORT COMPARISON / left: photo volumes / right: simple lines',24,38)
  for(const [i,p] of pairs.entries()){ctx.fillStyle='#eeebe4';ctx.font='20px sans-serif';ctx.fillText(p.name,i*600+20,80);await window.drawFit(ctx,p.photo,i*600,100,300,570);await window.drawFit(ctx,p.lines,i*600+300,100,300,570)}
  return c.toDataURL().split(',')[1]
 },experiments.map(name=>({name,photo:url(path.join(root,name,'card.png')),lines:url(path.join(root,name,'support-lines.png'))})))
 fs.writeFileSync(path.join(root,'support-variants.png'),Buffer.from(variants,'base64'))
 console.log('Wrote 19 large triptychs, 7 contact sheets, yellow close-up and support comparison.')
}finally{await browser.close()}
