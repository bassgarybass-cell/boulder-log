import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { yellowGuard } from './geo/redraw2-guard'
const read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'))
const rows=read('colorfirst/review.json').routes,checks=[]
assert.equal(rows.length,19)
for(const {wall,color} of rows) {
 const dir=`redraw2/${wall}/${color}`,geo=read(dir+'/geo.json'),audit=read(dir+'/audit.json'),svg=fs.readFileSync(dir+'/svg.svg','utf8')
 assert(geo.shapes.length);assert.equal(geo.style,'redraw');assert.equal(geo.redraw.background,'paper');assert.equal(geo.redraw.toneCount,3)
 assert(!geo.cutout);assert(!svg.includes('<image'));assert(!/NaN|Infinity/.test(svg));assert(!svg.includes('>起<'));assert(!svg.includes('>顶<'))
 assert(svg.includes('fill="#EEEBE4"'));assert(!svg.includes('#16181B'))
 assert(!svg.includes(`width="${geo.w}" height="${geo.h}" fill="none"`))
 for(const s of geo.shapes){assert(s.d.startsWith('M'));assert(s.bb.every(Number.isFinite));assert(s.bb[2]>s.bb[0]);assert(s.bb[3]>s.bb[1])}
 const det=read(`redraw2/${wall}/detection.json`);assert.equal(det.amg.gridPrompts,64);assert(det.cacheHit);assert(!det.depthWarning)
 for(const file of ['comparison.png','inventory.png','card.png','frontal.png','art.png'])assert(fs.statSync(dir+'/'+file).size>1000)
 checks.push({wall,color,objects:geo.shapes.length,vectorOnly:true,noAutoRoles:true,noPhotoFrame:true,background:audit.background,geometryMs:audit.timing.geometryMs})
}
const yellow=yellowGuard(read('redraw2/yellow-real/yellow/geo.json'),read('redraw/yellow-real/yellow/geo.json'))
const purple=read('redraw2/wc-render-1/purple/geo.json');assert(!purple.shapes.some((s:any)=>s.structure?.method==='pocket'),'no false purple pockets')
const ring=read('redraw2/wc-render-4/red/geo.json').shapes.filter((s:any)=>s.apertures?.length);assert(ring.length>=1);assert(ring.some((s:any)=>s.apertures.length>=2))
assert(read('redraw2/yellow-real/grey/geo.json').shapes.length>=2,'both grey volumes recovered')
assert(read('redraw2/yellow-real/green/audit.json').supports.length>=1,'right volume owns its green hold')
assert.equal(read('redraw2/wc-render-3/black/geo.json').shapes.length,2)
assert(read('redraw2/wall-red-blue/detection.json').inventory.rejected.some((s:any)=>s.id===69))
assert(!read('redraw2/wall-red-blue/pink/audit.json').selected.includes(69))
let oldFiles=0
for(const [p,hash] of Object.entries(read('redraw2/baseline-hashes.json'))) {
 assert.equal(createHash('sha256').update(fs.readFileSync(p)).digest('hex'),hash,p+' changed');oldFiles++
}
const model=read('public/models/manifest.json').files['model_quantized.onnx'],bytes=fs.readFileSync('public/models/model_quantized.onnx')
assert.equal(bytes.length,model.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),model.sha256)
const slim=read('cutout/models.json')
for(const [name,info] of Object.entries(slim.files) as [string,any][]) {
 const b=fs.readFileSync('.cutout-cache/slimsam/'+name);assert.equal(b.length,info.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),info.sha256)
}
fs.writeFileSync('redraw2/models.json',JSON.stringify({slimsam:slim,depth:{...read('public/models/manifest.json').depth,...model,file:'model_quantized.onnx'},activeWeightBytes:13785975+model.bytes,additionalDownloadedModels:0,deepLSDUsed:false,fp16Used:false},null,2))
fs.writeFileSync('redraw2/checks.json',JSON.stringify({routes:checks,yellow,oldFilesUnchanged:oldFiles,noPurplePockets:true,redRingOpenings:true,rightGreyRecovered:true,rightGreyOwnership:true,twoBlackVolumes:true,falsePinkRejected:true,allPreparationCachesHit:true},null,2))
console.log('19 routes, yellow topology/silhouette guard, named fixes, models and '+oldFiles+' unchanged baseline files verified.')
