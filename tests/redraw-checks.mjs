import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const rows=read('colorfirst/review.json').routes,checks=[]
assert.equal(rows.length,19)
for(const {wall,color} of rows){
 const dir=`redraw/${wall}/${color}`,geo=read(dir+'/geo.json'),audit=read(dir+'/audit.json'),svg=fs.readFileSync(dir+'/svg.svg','utf8')
 assert(geo.shapes.length>0);assert.equal(geo.style,'redraw');assert(!geo.cutout)
 assert(!svg.includes('<image'));assert(!/NaN|Infinity/.test(svg));assert(!svg.includes('>起<'));assert(!svg.includes('>顶<'))
 assert(!svg.includes(`width="${geo.w}" height="${geo.h}" fill="none"`),'no photo frame')
 for(const s of geo.shapes){assert(s.d.startsWith('M'));assert(s.bb.every(Number.isFinite));assert(s.bb[2]>s.bb[0]);assert(s.bb[3]>s.bb[1])}
 const det=read(`redraw/${wall}/detection.json`);assert.equal(det.amg.gridPrompts,64);assert(det.cacheHit)
 for(const file of ['comparison.png','inventory.png','card.png','frontal.png','art.png'])assert(fs.statSync(dir+'/'+file).size>1000)
 checks.push({wall,color,objects:geo.shapes.length,vectorOnly:true,noAutoRoles:true,noPhotoFrame:true,background:audit.background,geometryMs:audit.timing.geometryMs})
}
const yellow=read('redraw/yellow-real/yellow/geo.json'),carrier=yellow.shapes.find(s=>s.kind==='support')
assert(carrier);assert.equal(carrier.structure.method,'apex');assert.equal(carrier.regions.length,5)
const points=d=>[...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]])
const faces=carrier.regions.map(r=>points(r.d));assert(faces.every(p=>p.length===3))
const joint=faces[0].find(p=>faces.every(f=>f.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<.15)));assert(joint)
const baseline=read('colorfirst/yellow-real/yellow/round4-output.json').shapes.find(s=>s.kind==='support')
assert(Math.hypot(joint[0]-baseline.structure.apex[0],joint[1]-baseline.structure.apex[1])<12)
const details=read('redraw/yellow-real/detection.json').details
assert.equal(details.length,4);assert.equal(new Set(details.map(d=>d.parent)).size,2)
assert(details.every(d=>d.source==='local-sam'&&d.score>=.76&&d.stability>=.86&&d.pts.length>=8))
assert.equal(yellow.shapes.filter(s=>s.id.startsWith('detail-')).length,4)
const inputs=[...new Set(rows.map(r=>r.wall))].map(wall=>({wall,sha256:createHash('sha256').update(fs.readFileSync(`colorfirst/${wall}/photo.png`)).digest('hex')}))
fs.writeFileSync('redraw/inputs.json',JSON.stringify(inputs,null,2))
const manifest=read('cutout/models.json')
for(const [name,info] of Object.entries(manifest.files)){
 const b=fs.readFileSync('.cutout-cache/slimsam/'+name);assert.equal(b.length,info.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),info.sha256)
}
fs.writeFileSync('redraw/models.json',JSON.stringify(manifest,null,2))
fs.writeFileSync('redraw/checks.json',JSON.stringify({routes:checks,yellowFiveFaces:true,sharedApex:joint,realLocalMasks:4,additionalModelBytes:0,allPreparationCachesHit:true},null,2))
console.log('19 route artifacts passed; five-face carrier and four real mounted-hold masks verified; model hashes verified.')
