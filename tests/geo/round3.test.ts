import assert from 'node:assert/strict'
import { test } from 'node:test'
import { screenshotCrop } from '../../src/lib/photoCrop'
import { curvedOutline, volumeGeometry } from '../../src/lib/geo/volumes'
import { polyArea, rasterPoly } from '../../src/lib/geo/raster'
import { wallLines } from '../../src/lib/geo/structure'
import type { Pt } from '../../src/lib/types'

function image(w = 420, h = 360, grey = 180) {
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) rgba.set([grey, grey, grey, 255], i * 4)
  return { rgba, w, h }
}
test('phone chrome crop follows image boundaries across sizes; ordinary photos are untouched', () => {
  for (const [w, h, y0, y1] of [[200, 600, 110, 430], [350, 900, 150, 650]]) {
    const im = image(w, h, 24)
    for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) im.rgba.set([180, 185, 190, 255], (y * w + x) * 4)
    assert.deepEqual(screenshotCrop(im.rgba, w, h), { x: 0, y: y0, w, h: y1 - y0, method: 'dark-ui-bands' })
  }
  const photo = image()
  assert.equal(screenshotCrop(photo.rgba, photo.w, photo.h).method, 'none')
})

test('large rounded shells have a curved silhouette and smooth shading, without invented facets', () => {
  const im = image(), p: Pt[] = Array.from({ length: 120 }, (_, i) => [210 + 110 * Math.cos(i * Math.PI / 60), 180 + 135 * Math.sin(i * Math.PI / 60)])
  const mask = rasterPoly(p, im.w, im.h)
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) if (mask[y * im.w + x]) {
    const light = .72 + .25 * Math.sqrt(Math.max(0, 1 - ((x - 190) / 130) ** 2 - ((y - 150) / 165) ** 2))
    im.rgba.set([55 * light, 200 * light, 190 * light, 255], (y * im.w + x) * 4)
  }
  const g = volumeGeometry(im, p, 'round', 'vol')
  assert.equal(g.shapes.length, 1)
  assert.equal(g.shapes[0].structure?.method, 'curved')
  assert(g.shapes[0].d.includes('C'))
  assert.equal(g.details.length, 0)
})

test('pink mounted material and white lettering cannot replace a black supporting volume', () => {
  const im = image(), p: Pt[] = [[80, 60], [355, 95], [185, 310]], mask = rasterPoly(p, im.w, im.h)
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) if (mask[y * im.w + x]) {
    const g = x < 185 ? 32 : 52
    im.rgba.set([g, g, g, 255], (y * im.w + x) * 4)
    if ((x - 200) ** 2 + (y - 160) ** 2 < 12 ** 2) im.rgba.set([245, 60, 140, 255], (y * im.w + x) * 4)
    if (y > 110 && y < 116 && x > 130 && x < 245 && x % 9 < 5) im.rgba.set([220, 220, 220, 255], (y * im.w + x) * 4)
  }
  const g = volumeGeometry(im, p, 'black', 'vol')
  assert.equal(g.shapes.length, 1)
  assert(polyArea(g.shapes[0].structure!.outline) > polyArea(p) * .85)
  assert.notEqual(g.shapes[0].structure?.method, 'curved')
  assert.equal(g.details.length, 0, 'lettering is not recovered as knobs')
})

test('ragged occlusions in a triangular mask do not turn a planar wedge into a curved shell', () => {
  const triangle: Pt[] = [[30, 20], [320, 100], [90, 330]], p: Pt[] = []
  for (let side = 0; side < 3; side++) {
    const a = triangle[side], b = triangle[(side + 1) % 3]
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy)
    for (let i = 0; i < 80; i++) {
      const t = i / 80, notch = 24 * Math.max(0, Math.sin(t * Math.PI * 8)) ** 8
      p.push([a[0] + dx * t - dy / len * notch, a[1] + dy * t + dx / len * notch])
    }
  }
  assert.equal(curvedOutline(p), false)
})

test('structural lines follow a perspective crease and suppress a broad painted stripe', () => {
  const im = image()
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) {
    let g = x > 130 + y * .4 ? 155 : 195
    if (x > 40 && x < 70) g = 60
    im.rgba.set([g, g, g, 255], (y * im.w + x) * 4)
  }
  const lines = wallLines(im, [])
  assert(lines.length > 0 && lines.length <= 7)
  assert(lines.some(l => Math.abs((l.a[0] + l.b[0]) / 2 - 130 - (l.a[1] + l.b[1]) / 2 * .4) < 5), 'measured diagonal crease')
  assert(!lines.some(l => Math.abs(l.a[0] - l.b[0]) < 5 && l.a[0] > 30 && l.a[0] < 80), 'no paint stripe boundary')
})
