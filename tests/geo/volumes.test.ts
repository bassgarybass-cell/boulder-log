import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Pt } from '../../src/lib/types'
import { volumeGeometry, holdMaterialPolygons } from '../../src/lib/geo/volumes'
import { components, polyArea, rasterPoly, traceComp } from '../../src/lib/geo/raster'

const W = 420, H = 360
const hex = (x: number, y: number, r: number, angle = 0): Pt[] =>
  Array.from({ length: 6 }, (_, i) => [x + r * Math.cos(angle + i * Math.PI / 3), y + r * Math.sin(angle + i * Math.PI / 3)])
const scene = () => {
  const rgba = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) rgba.set([155, 150, 145, 255], i * 4)
  return { rgba, w: W, h: H }
}
function paint(img: ReturnType<typeof scene>, poly: Pt[], rgb: number[]) {
  const mask = rasterPoly(poly, W, H)
  for (let i = 0; i < mask.length; i++) if (mask[i]) img.rgba.set([...rgb.map(v => Math.max(0, Math.min(255, v))), 255], i * 4)
}
function frustum(img: ReturnType<typeof scene>, outer: Pt[], rgb: number[]) {
  const c: Pt = [outer.reduce((s, p) => s + p[0], 0) / 6, outer.reduce((s, p) => s + p[1], 0) / 6]
  const inner = outer.map(([x, y]): Pt => [c[0] + (x - c[0]) * .6, c[1] + (y - c[1]) * .6])
  // Distinct flat planes, deliberately with no synthetic highlight lip.
  const values = [.57, .38, .65, .91, 1, .78]
  for (let i = 0; i < 6; i++) paint(img, [outer[i], outer[(i + 1) % 6], inner[(i + 1) % 6], inner[i]], rgb.map(v => v * values[i]))
  paint(img, inner, rgb.map(v => v * .82))
}
const pathPoints = (d: string): Pt[] => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m => [+m[1], +m[2]])
function validPartition(shapes: ReturnType<typeof volumeGeometry>['shapes']) {
  for (const shape of shapes) {
    assert(!/[CNQ]/.test(shape.d), 'straight volume outline')
    assert(shape.bb.every(Number.isFinite))
    const area = polyArea(pathPoints(shape.d))
    let faceArea = 0
    for (const face of shape.regions) {
      assert(!/[CNQ]/.test(face.d), 'straight facets')
      const p = pathPoints(face.d)
      assert(p.length >= 3 && p.every(v => v.every(Number.isFinite)))
      assert(polyArea(p) > .1, 'non-degenerate face')
      faceArea += polyArea(p)
    }
    assert(Math.abs(faceArea - area) < area * .012, 'faces tile the outline without gaps or overlap')
  }
}

for (const [name, rgb, angle] of [
  ['yellow', [235, 182, 35], .08],
  ['blue, rotated', [40, 130, 240], .63],
  ['red, rotated', [230, 45, 50], -.35],
  ['neutral grey', [190, 190, 190], .23],
] as [string, number[], number][]) {
  test(`recovers photo-driven inset geometry: ${name}`, () => {
    const img = scene(), p = hex(210, 180, 126, angle)
    frustum(img, p, rgb)
    const result = volumeGeometry(img, p, 'volume', 'vol')
    assert.equal(result.shapes.length, 1)
    assert.equal(result.shapes[0].structure?.outline.length, 6)
    assert.equal(result.shapes[0].structure?.method, 'pocket')
    assert(result.shapes[0].regions.length >= 7)
    validPartition(result.shapes)
  })
}

test('separates a merged selection into two substantial instances', () => {
  const img = scene(), a = hex(135, 150, 105, .1), b = hex(293, 204, 96, -.1)
  frustum(img, a, [230, 185, 35]); frustum(img, b, [230, 185, 35])
  const union = rasterPoly(a, W, H)
  rasterPoly(b, W, H, union)
  // Deliberately connect the selection, as low-resolution colour/SAM masks do.
  rasterPoly([[185, 155], [250, 165], [250, 195], [185, 185]], W, H, union)
  const cc = components(union, W, H), raw = traceComp(cc.lab, 1, W, H)
  const result = volumeGeometry(img, raw, 'merged', 'vol')
  assert.equal(result.shapes.length, 2)
  assert.equal(new Set(result.shapes.map(s => s.id)).size, 2)
  for (const shape of result.shapes) assert(polyArea(pathPoints(shape.d)) > 15000)
  validPartition(result.shapes)
})

test('flat and noisy materials use bounded broad planes, never a fabricated pocket', () => {
  for (const noise of [0, 5]) {
    const img = scene(), p = hex(210, 180, 120, .2)
    paint(img, p, [120, 125, 130])
    for (let i = 0; i < img.rgba.length; i += 4) {
      const n = (((i * 1103515245 + 12345) >>> 8) % 11 - 5) * noise / 5
      for (let k = 0; k < 3; k++) img.rgba[i + k] += n
    }
    const { shapes } = volumeGeometry(img, p, 'flat', 'support')
    assert.equal(shapes.length, 1)
    assert.notEqual(shapes[0].structure?.method, 'pocket')
    assert(shapes[0].regions.length >= 2 && shapes[0].regions.length <= 4)
    validPartition(shapes)
  }
})

test('grey supporting volumes keep a clean non-pocket partition', () => {
  const img = scene(), p: Pt[] = [[80, 80], [265, 55], [340, 205], [205, 305], [75, 235]]
  paint(img, p, [90, 95, 100])
  paint(img, [p[0], p[1], [245, 205], [190, 260]], [175, 180, 185])
  paint(img, [p[1], p[2], [245, 205]], [125, 130, 135])
  const { shapes } = volumeGeometry(img, p, 'support', 'support')
  assert.equal(shapes.length, 1)
  assert.equal(shapes[0].structure?.method, 'planes')
  assert(shapes[0].regions.length <= 4)
  validPartition(shapes)
})

test('separates mounted holds while excluding the tape between them', () => {
  const img = scene(), a = hex(160, 175, 24), b = hex(204, 195, 24)
  const mask: Pt[] = [[130, 145], [220, 145], [235, 230], [145, 230]]
  paint(img, mask, [225, 225, 220])
  paint(img, a, [235, 180, 30]); paint(img, b, [235, 180, 30])
  const p = holdMaterialPolygons(img, mask)
  assert.equal(p.length, 2)
  assert(p.every(v => polyArea(v) < 2500))
})

test('keeps three differently sized holds in a merged tape selection', () => {
  const img = scene(), holds = [hex(164, 172, 25), hex(206, 194, 20), hex(223, 222, 9)]
  const tape: Pt[] = [[145, 160], [182, 152], [243, 230], [209, 239]]
  paint(img, tape, [225, 225, 220])
  const union = rasterPoly(tape, W, H)
  for (const h of holds) { paint(img, h, [235, 180, 30]); rasterPoly(h, W, H, union) }
  const cc = components(union, W, H), mask = traceComp(cc.lab, 1, W, H)
  const result = holdMaterialPolygons(img, mask)
  assert.equal(result.length, 3, 'no two-hold assumption or largest-hold size cutoff')
  for (const expected of holds) {
    const c = expected.reduce((p, v) => [p[0] + v[0] / 6, p[1] + v[1] / 6], [0, 0])
    assert.equal(result.filter(p => rasterPoly(p, W, H)[Math.round(c[1]) * W + Math.round(c[0])]).length, 1)
  }
})

test('removes neutral cast shadow from a chromatic hold without losing its silhouette', () => {
  const img = scene(), selected = hex(208, 180, 50), actual = hex(223, 177, 32)
  paint(img, selected, [110, 105, 95])
  paint(img, actual, [235, 180, 30])
  const result = holdMaterialPolygons(img, selected, true)
  assert.equal(result.length, 1)
  assert(Math.abs(polyArea(result[0]) / polyArea(actual) - 1) < .12)
})

test('chalked edges of wall holds survive while dark cast shadows are removed', () => {
  const img = scene(), selected = hex(208, 180, 50), actual = hex(223, 177, 32)
  paint(img, selected, [110, 105, 95])
  paint(img, actual, [235, 180, 30])
  const m = rasterPoly(actual, W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (m[y * W + x] && x < 218 && y < 177) img.rgba.set([240, 235, 225, 255], (y * W + x) * 4)
  const result = holdMaterialPolygons(img, selected, true)
  assert.equal(result.length, 1)
  assert(Math.abs(polyArea(result[0]) / polyArea(actual) - 1) < .12)
})

function sphere(img: ReturnType<typeof scene>, cx: number, cy: number, radius: number, rgb: number[]) {
  for (let y = Math.floor(cy - radius - 1); y <= cy + radius + 1; y++)
    for (let x = Math.floor(cx - radius - 1); x <= cx + radius + 1; x++) {
      const dx = (x - cx) / radius, dy = (y - cy) / radius, r = Math.hypot(dx, dy)
      if (r > 1) continue
      const light = r > .88 ? .35 : .77 - (dx + dy) * .23
      img.rgba.set([...rgb.map(v => Math.round(v * light)), 255], (y * W + x) * 4)
    }
}

test('knobs require substantial circular evidence, rejecting tiny dots, bevels and neutral logos', () => {
  for (const noise of [0, 2]) {
    const img = scene(), p = hex(210, 180, 126, .08)
    frustum(img, p, [235, 182, 35])
    sphere(img, 190, 155, 15, [235, 182, 35])
    sphere(img, 233, 205, 13, [235, 182, 35])
    sphere(img, 165, 222, 8, [235, 182, 35])
    sphere(img, 251, 139, 11, [170, 170, 165])
    for (let i = 0; i < img.rgba.length; i += 4) for (let k = 0; k < 3; k++)
      img.rgba[i + k] += noise * (((i * 1664525 + k * 1013904223) >>> 10) % 3 - 1)
    const result = volumeGeometry(img, p, 'knobs', 'vol')
    assert.equal(result.details.length, 2)
    validPartition(result.shapes)
  }
})

test('a differently coloured mounted hold is not repainted as a same-colour knob', () => {
  const img = scene(), p = hex(210, 180, 126, .08)
  frustum(img, p, [235, 182, 35])
  sphere(img, 190, 155, 15, [235, 182, 35])
  sphere(img, 233, 205, 13, [35, 105, 235])
  const result = volumeGeometry(img, p, 'foreign-hold', 'vol')
  assert.equal(result.details.length, 1)
})

test('neutral selected holds survive material cleanup', () => {
  for (const rgb of [[215, 215, 210], [130, 130, 130], [40, 40, 40]]) {
    const img = scene(), p = hex(210, 180, 34)
    paint(img, p, rgb)
    const result = holdMaterialPolygons(img, p)
    assert.equal(result.length, 1)
    assert(Math.abs(polyArea(result[0]) / polyArea(p) - 1) < .1)
  }
})

test('invalid or empty polygons do not crash the worker', () => {
  for (const p of [[], [[0, 0]], [[NaN, 4], [50, 20], [20, 50]]] as Pt[][])
    assert.deepEqual(volumeGeometry(scene(), p, 'bad', 'vol').shapes, [])
})
