import fs from 'node:fs'
import path from 'node:path'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const root='cutout-clean',rows=JSON.parse(fs.readFileSync('colorfirst/review.json')).routes.concat(['blue','black'].map(color=>({wall:'newwall',color})))
const review=JSON.parse(fs.readFileSync(root+'/review.json'))
const checks=[]
for(const {wall,color} of rows) {
 const dir=path.join(root,wall,color),audit=JSON.parse(fs.readFileSync(dir+'/audit.json')),evidence=JSON.parse(fs.readFileSync(dir+'/evidence.json'))
 for(const file of ['comparison.png','edge-1.png','edge-2.png','edge-3.png','edges.png','matte.png','rgba.png','baseline.png','result.png','card.png'])assert(fs.statSync(dir+'/'+file).size>100,file)
 if(wall==='newwall')assert(JSON.parse(fs.readFileSync(`colorfirst/${wall}/${color}/geo-input.json`)).holds.every(h=>h.role==='route'))
 assert(audit.selected.length>0);assert.equal(audit.version,2);assert.equal(audit.gridPrompts,256)
 assert(audit.timing.ownershipMs>0&&audit.timing.amgMs>0&&audit.timing.cleanupMs>0)
 assert(audit.selected.every(id=>!audit.rejected.some(r=>r.id===id)))
 assert(audit.rejected.every(r=>typeof r.reason==='string'&&r.reason.length>0))
 assert(evidence.alpha.softPixels>0&&evidence.alpha.visiblePixels>evidence.alpha.softPixels)
 assert.equal(evidence.crops.length,3)
 const old=wall==='newwall'?fs.readFileSync(`${root}/reference/newwall/${color}/rgba.png`):execFileSync('git',['show',`fb28e3a:cutout/${wall}/${color}/rgba.png`],{maxBuffer:16*1024*1024})
 assert.equal(createHash('sha256').update(old).digest('hex'),evidence.baselineRgbaSha256,'unaltered fb28e3a comparison')
 const verdict=review.routes.find(r=>r.wall===wall&&r.color===color)
 assert(verdict&&['better','same','worse'].includes(verdict.verdict)&&verdict.reason)
 assert.equal(verdict.counts.selected,audit.selected.length)
 checks.push({wall,color,comparison:true,edgeCrops:3,softAlpha:true,baselineVerified:true,selected:audit.selected.length,rejected:audit.rejected.length})
}
const newwallSource=JSON.parse(fs.readFileSync('colorfirst/newwall/detection.json'))
assert.equal(createHash('sha256').update(fs.readFileSync('tests/fixtures/newwall.jpg')).digest('hex'),newwallSource.sourceSha256)
assert.equal(newwallSource.corrected,false)
const segments=JSON.parse(gunzipSync(fs.readFileSync(root+'/newwall/segments.json.gz')))
const blue=JSON.parse(fs.readFileSync(root+'/newwall/blue/audit.json')),black=JSON.parse(fs.readFileSync(root+'/newwall/black/audit.json'))
assert(blue.supports.some(id=>segments.find(s=>s.id===id)?.color==='grey'),'real neutral carrier is included')
assert(blue.rejected.some(r=>r.reason==='bright-exterior-strip'))
assert(black.rejected.some(r=>r.reason==='border-connected-wall-region'))
assert(black.selected.filter(id=>{const s=segments.find(s=>s.id===id);return s.area/s.w/s.h>.006}).length>=3,'large reflective dark bodies survive')
const ui=JSON.parse(fs.readFileSync(root+'/ui/checks.json'));assert(ui.noPageErrors&&ui.bothModesSameMatte&&ui.share9x16&&ui.styleCacheIsolation)
assert.equal(checks.length,21)
fs.writeFileSync(root+'/checks.json',JSON.stringify({routes:21,edgeCrops:63,realInference:true,ui:true,checks},null,2)+'\n')
console.log('21 routes, 63 edge crops, original baseline hashes, real inference, alpha and UI checks passed')
