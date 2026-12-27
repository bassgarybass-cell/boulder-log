import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Pt } from '../../src/lib/types'
import { apexFacets } from '../../src/lib/geo/facets'
import { volumeGeometry } from '../../src/lib/geo/volumes'
import { lstar, polyArea, rasterPoly } from '../../src/lib/geo/raster'

// Analytic scenes deliberately vary face count, colour, rotation, apex position,
// and shadow direction. They have no geometric relation to the real fixture.
function pyramid(n: number, angle: number, shadow: boolean, flat = false) {
  const w = 340, h = 330, rgba = new Uint8ClampedArray(w * h * 4)
  const outline: Pt[] = Array.from({ length: n }, (_, i) =>
    [170 + 138 * Math.cos(angle + i * 2 * Math.PI / n), 165 + 130 * Math.sin(angle + i * 2 * Math.PI / n)])
  const apex: Pt = [170 + 31 * Math.cos(angle + .6), 165 + 38 * Math.sin(angle + .6)]
  const faces = outline.map((v, i) => rasterPoly([v, outline[(i + 1) % n], apex], w, h))
  const mask = rasterPoly(outline, w, h), ignore = new Uint8Array(w * h), L = new Float32Array(w * h)
  const colors = n % 2 ? [200, 187, 169] : [80, 165, 200]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, face = faces.findIndex(f => f[i])
    let light = flat || face < 0 ? .8 : [.92, .65, .85, .48, .72, .55][face]
    // Strong, soft, achromatic cast shadow, crossing multiple physical faces.
    if (shadow) light *= .53 + .47 / (1 + Math.exp((x * Math.cos(angle + .4) + y * Math.sin(angle + .4) - 190) / 8))
    // A continuing bolt pattern cannot supply a coherent ridge.
    if (mask[i] && ((x + 9) % 27 - 13) ** 2 + ((y + 7) % 29 - 14) ** 2 < 4) light *= .45
    const rgb = colors.map(v => Math.round(v * light))
    rgba.set([...rgb, 255], i * 4); L[i] = lstar(...rgb as [number, number, number])
  }
  return { w, h, rgba, L, ignore, outline, apex }
}

test('vertex-connected ridge models recover different pyramids through crossing cast shadows', () => {
  for (const n of [3, 4, 5, 6]) for (const angle of [.17, 1.6, 3.4]) {
    const im = pyramid(n, angle, true), fit = apexFacets(im, im.outline)
    assert(fit, `${n} faces at ${angle}`)
    assert.equal(fit.faces.length, n)
    assert(Math.hypot(fit.apex[0] - im.apex[0], fit.apex[1] - im.apex[1]) < 4, `${n}/${angle}: apex ${fit.apex}`)
    assert(Math.abs(fit.faces.reduce((s, f) => s + polyArea(f), 0) - polyArea(im.outline)) < .01)
  }
})

test('a continuing dot lattice and a soft shadow on a flat polygon do not fabricate an apex', () => {
  for (const n of [3, 5, 6]) for (const angle of [.3, 2.5]) {
    const im = pyramid(n, angle, true, true)
    assert.equal(apexFacets(im, im.outline), null, `${n}/${angle}: shadow-only surface`)
  }
})

test('integration recovers five faces under changes in location, exposure and occlusion', () => {
  for (const angle of [.4, 2.2]) {
    const im = pyramid(5, angle, true)
    const occluder: Pt[] = [[im.apex[0] - 10, im.apex[1] - 28], [im.apex[0] + 17, im.apex[1] - 28],
      [im.apex[0] + 17, im.apex[1] + 8], [im.apex[0] - 10, im.apex[1] + 8]]
    const mask = rasterPoly(occluder, im.w, im.h)
    for (let i = 0; i < mask.length; i++) if (mask[i]) im.rgba.set([240, 120, 20, 255], i * 4)
    const result = volumeGeometry(im, im.outline, 'synthetic', 'support', false, [occluder])
    assert.equal(result.shapes.length, 1)
    assert.equal(result.shapes[0].structure?.method, 'apex')
    assert.equal(result.shapes[0].regions.length, 5)
    const p = result.shapes[0].structure!.apex!
    assert(Math.hypot(p[0] - im.apex[0], p[1] - im.apex[1]) < 5)
  }
})
