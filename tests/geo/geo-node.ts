// node harness: computeGeo on a raw RGBA dump + polygons, writes geo JSON + card SVGs
import fs from 'node:fs'
import { computeGeo } from '../../src/lib/geo/compute'
import { cardSvg, artOnlySvg } from '../../src/lib/geo/svg'
const [rgbaF, w, h, holdsF, supF, out] = process.argv.slice(2)
const rgba = new Uint8ClampedArray(fs.readFileSync(rgbaF))
const holds = JSON.parse(fs.readFileSync(holdsF, 'utf8'))
const sups = supF && supF !== '-' ? JSON.parse(fs.readFileSync(supF, 'utf8')) : []
const t0 = performance.now()
const g = computeGeo({ rgba, w: +w, h: +h, holds: holds.map((x: any) => ({ id: x.id, pts: x.pts, vol: !!x.vol })), supports: sups, key: 'x' })
console.log('ms', Math.round(performance.now() - t0), 'shapes', g.shapes.length, 'dots', g.dots.length / 2, 'lattice', g.lattice, 'r', g.dotR)
if (process.env.V) for (const s of g.shapes) console.log(s.kind, s.id, s.regions.map((r) => r.t).join(''), s.bolts.length, s.bb.map(Math.round))
fs.writeFileSync(out + '.json', JSON.stringify(g))
const p: any = { id: 'x', name: '黄线', grade: 'V3', angle: 15, gym: '', date: '2026-10-20', status: 'project', attempts: 0, color: 'yellow', holds, notes: '' }
for (const bg of ['charcoal', 'paper'] as const) {
  fs.writeFileSync(`${out}-${bg}-9x16.svg`, cardSvg(p, g, '9:16', bg, { frame: true }))
  fs.writeFileSync(`${out}-${bg}-4x5.svg`, cardSvg(p, g, '4:5', bg, { frame: true }))
}
fs.writeFileSync(`${out}-art.svg`, artOnlySvg(p, g, 800, 1000, 'charcoal'))
