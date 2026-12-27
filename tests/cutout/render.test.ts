import { test } from 'node:test'
import assert from 'node:assert/strict'
import { artSvg } from '../../src/lib/geo/svg'
import { geoKey } from '../../src/lib/geo/client'
import type { GeoRoute } from '../../src/lib/geo/types'
import type { Problem, Hold } from '../../src/lib/types'

const hold:Hold={id:'a',kind:'poly',role:'route',pts:[[10,10],[20,10],[20,20],[10,20]]}
const g:GeoRoute={v:7,key:'test',w:40,h:40,dots:[],dotR:0,lattice:false,ms:0,
 shapes:[{id:'a',kind:'hold',d:'M10,10L20,10L20,20L10,20Z',bb:[10,10,20,20],bolts:[],regions:[]}],
 cutout:{v:1,layers:[{id:'a',kind:'hold',x:8,y:8,w:15,h:15,png:'data:image/png;base64,TEST',stats:{sourcePixels:100,opaquePixels:90,edgePixels:10,removedForeignPixels:0,retainedFraction:.95}}],warnings:[],timings:{geometryMs:0,matteMs:0,encodeMs:0}}}
test('cutout composition uses positioned raster alpha, not vector redraws or automatic tags',()=>{
 for(const structural of [false,true]){
  const svg=artSvg(g,{box:{x:0,y:0,w:100,h:120},bg:'charcoal',structural,holds:[hold],markers:true})
  assert(svg.includes('data-cutout-id="a" x="8" y="8" width="15" height="15"'))
  assert(!svg.includes(g.shapes[0].d));assert(!svg.includes('>起<'));assert(!svg.includes('>顶<'))
 }
})
test('manual start/top tags remain attached to the source instance',()=>{
 for(const [role,label] of [['start','起'],['top','顶']] as const){
  assert(artSvg(g,{box:{x:0,y:0,w:100,h:120},bg:'charcoal',holds:[{...hold,role}],markers:true}).includes('>'+label+'<'))
 }
})
test('cutout caches cannot collide with classic, colourfirst, or an edited source',()=>{
 const p={imgW:40,imgH:40,holds:[hold],updatedAt:1,color:'yellow'} as Problem
 const classic=geoKey(p),cut=geoKey({...p,renderStyle:'cutout'})
 assert.notEqual(classic,cut);assert.notEqual(cut,geoKey({...p,renderStyle:'colorfirst'}))
 assert.notEqual(cut,geoKey({...p,renderStyle:'cutout',updatedAt:2}))
 assert.notEqual(cut,geoKey({...p,renderStyle:'cutout',holds:[{...hold,pts:[[11,10],[21,10],[21,20],[11,20]]}]}))
})
