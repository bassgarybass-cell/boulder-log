// Human-labelled QA exclusions belong in tests only; production has no fixture coordinates.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
export const expected = {
  'wall-banana': ['teal', 'yellow', 'blue', 'pink', 'purple', 'green', 'red', 'black'],
  'wall-red-blue': ['red', 'blue', 'pink', 'teal', 'black'],
  'wc-render-1': ['teal', 'purple'], 'wc-render-2': ['black', 'pink'],
  'wc-render-3': ['green'], 'wc-render-4': ['red'], 'yellow-real': ['yellow'],
}
const forbiddenColors = {
  'wall-banana': ['white', 'orange'], 'wall-red-blue': ['yellow', 'orange', 'white'],
  'wc-render-1': ['yellow', 'orange', 'red', 'white'], 'wc-render-2': ['yellow', 'orange', 'red', 'white', 'purple'],
  'wc-render-3': ['yellow', 'orange', 'red', 'white'], 'wc-render-4': ['yellow', 'orange', 'pink', 'white'],
}
// Relative to the automatically cropped photo. These exclude print/floor, not a hold inventory.
const forbiddenRects = {
  'wall-banana': [[.65, .412, .73, .452], [.755, .416, .79, .447], [.73, .87, 1, 1], [0, .86, .72, 1]],
  'wall-red-blue': [[.195, .103, .455, .165], [.7, .91, 1, 1], [0, .82, .9, 1]],
}
export function checkRound3(out, { frontal = false } = {}) {
  const data = JSON.parse(fs.readFileSync(path.join(out, 'batch.json')))
  assert(data.sam, 'full batch must use actual SlimSAM')
  assert.deepEqual(data.errors, [])
  const results = []
  for (const [wall, colors] of Object.entries(expected)) {
    if (frontal && wall === 'wall-banana') continue
    const d = JSON.parse(fs.readFileSync(path.join(out, wall, 'detection.json')))
    for (const c of colors) assert(d.palette.some(p => p.name === c), `${wall}: missing ${c}`)
    for (const c of forbiddenColors[wall] ?? []) assert(!d.palette.some(p => p.name === c), `${wall}: spurious ${c}`)
    for (const b of d.blobs) for (const [x0, y0, x1, y1] of forbiddenRects[wall] ?? []) {
      const [x, y] = [b.seed[0] / d.w, b.seed[1] / d.h]
      assert(!(x >= x0 && x <= x1 && y >= y0 && y <= y1), `${wall}: print/floor detection ${b.id} ${b.name}`)
    }
    if (wall.startsWith('wc-')) assert(d.crop.method === 'dark-ui-bands' && d.crop.y > 0 && d.h < d.w * 1.2, `${wall}: UI crop`)
    for (const p of d.palette.filter(p => wall !== 'yellow-real' || p.name === 'yellow')) {
      const dir = path.join(out, wall, p.name)
      const g = JSON.parse(fs.readFileSync(path.join(dir, 'geo-output.json')))
      const input = JSON.parse(fs.readFileSync(path.join(dir, 'geo-input.json')))
      assert(input.holds.every(h => h.role === 'route'), `${wall}/${p.name}: auto start/top`)
      assert(g.ms < 1000, `${wall}/${p.name}: worker budget ${g.ms} ms`)
      assert(g.wall?.lines.length <= 7 && g.wall?.volumes, `${wall}/${p.name}: structural output`)
      assert(g.shapes.length > 0 && g.shapes.every(s => s.bb.every(Number.isFinite)), `${wall}/${p.name}: finite geometry`)
      for (const file of ['share-charcoal-9x16.png', 'qa-overlay.png', 'structure-original.png', 'qa-structure.png']) assert(fs.statSync(path.join(dir, file)).size > 1000)
      if (wall === 'wall-banana' && p.name === 'teal') assert(g.shapes.filter(s => s.kind === 'vol' && s.structure?.method === 'curved').length >= 2, 'curved teal shells')
      if (wall.startsWith('wall-') && p.name === 'pink') assert(g.shapes.filter(s => s.kind === 'support').length >= 3, `${wall}: black supports under pink`)
      if (wall === 'wc-render-4' && p.name === 'red') assert(g.shapes.filter(s => s.structure?.method === 'curved').length >= 3, 'curved red spheres')
      if (wall === 'wall-banana' && p.name === 'black') assert(g.shapes.filter(s => s.kind === 'vol' && s.structure?.method !== 'curved').length >= 3, 'planar black wedges')
      if (wall === 'wall-red-blue' && p.name === 'red') assert(g.shapes.filter(s => s.kind === 'vol' && s.structure?.method !== 'curved').length >= 3, 'planar red wedges')
      if (wall === 'yellow-real') {
        assert.equal(g.shapes.filter(s => s.kind === 'vol' && s.structure?.method === 'pocket').length, 2, 'original-angle yellow planar pockets')
        assert.equal(g.shapes.filter(s => s.kind === 'hold').length, 12, 'original-angle yellow hold inventory')
        assert.equal(g.shapes.filter(s => s.id.includes(':knob')).length, 4, 'original-angle mounted holds')
        const support = g.shapes.find(s => s.kind === 'support')
        assert(support?.structure?.method === 'apex' && support.regions.length === 5, 'original-angle grey support has five physical faces')
      }
      results.push({ wall, color: p.name, workerMs: g.ms, pass: true })
    }
  }
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(results, null, 2))
  return results
}
if (process.argv[1]?.endsWith('round3-checks.mjs')) console.log(checkRound3(path.resolve(process.argv[2] ?? 'out-codex-3')))
