import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { browserOptions } from '../browser.mjs'
import { computeGeo } from '../../src/lib/geo/compute'
import type { GeoInput } from '../../src/lib/geo/types'
import { checkGreyRidges } from './ridge-check.mjs'

// These are captured app selections/pixels, not hand-traced production geometry.
const input = JSON.parse(fs.readFileSync('out-codex/after/geo-input.json', 'utf8'))

test('real yellow route retains its photographed hold inventory across pixel rounding and compression', async () => {
  const browser = await chromium.launch(browserOptions)
  const evidence: unknown[] = []
  try {
    const page = await browser.newPage()
    // tsx keeps function names with this helper; it is not part of browser code.
    await page.evaluate('globalThis.__name = (fn) => fn')
    const decoded = await page.evaluate(async ({ src, w, h }) => {
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const image = new Image(); image.src = src; await image.decode()
      ctx.drawImage(image, 0, 0)
      const encode = async () => {
        const bytes = ctx.getImageData(0, 0, w, h).data
        return await new Promise<string>(resolve => {
          const reader = new FileReader()
          reader.onload = () => resolve((reader.result as string).split(',')[1])
          reader.readAsDataURL(new Blob([bytes]))
        })
      }
      const original = await encode()
      image.src = canvas.toDataURL('image/jpeg', .85); await image.decode()
      ctx.drawImage(image, 0, 0)
      return { original, compressed: await encode() }
    }, { src: 'data:image/jpeg;base64,' + fs.readFileSync('out-codex/after/rectified-photo.jpg').toString('base64'), w: input.w, h: input.h })
    for (const [name, jitter, shift, source] of [
      ['original', 0, 0, 'original'],
      ['rounding-1', 1, 0, 'original'],
      ['rounding-2', 2, 0, 'original'],
      ['darker', 1, -3, 'original'],
      ['lighter', 1, 3, 'original'],
      ['jpeg-85', 0, 0, 'compressed'],
    ] as const) {
      const rgba = new Uint8ClampedArray(Buffer.from(decoded[source], 'base64'))
      for (let i = 0; i < rgba.length; i += 4) for (let k = 0; k < 3; k++)
        rgba[i + k] += shift + jitter * (((i * 1664525 + k * 1013904223) >>> 10) % 3 - 1)
      const g = computeGeo({ ...input, rgba, key: name } as GeoInput)
      const volumes = g.shapes.filter(s => s.kind === 'vol')
      const knobs = g.shapes.filter(s => s.id.includes(':knob'))
      assert.equal(volumes.length, 2, name)
      assert.equal(knobs.length, 4, name)
      for (const v of volumes) {
        assert.equal(knobs.filter(s => s.id.startsWith(v.id + ':knob')).length, 2, name)
        assert.equal(v.structure?.method, 'pocket', name)
        assert.equal(v.structure?.floor?.length, 6, name)
      }
      assert.equal(g.shapes.filter(s => s.kind === 'hold').length, 12, name)
      // Independent photo audit: 6 on the wall, 2 on the grey support, 4 on the yellow volumes.
      const support = g.shapes.find(s => s.kind === 'support')!
      const ridges = checkGreyRidges(support)
      const mounted = g.shapes.filter(s => s.kind === 'hold' &&
        (s.bb[0] + s.bb[2]) / 2 > support.bb[0] && (s.bb[0] + s.bb[2]) / 2 < support.bb[2] &&
        (s.bb[1] + s.bb[3]) / 2 > support.bb[1] && (s.bb[1] + s.bb[3]) / 2 < support.bb[3])
      assert.equal(mounted.length, 2, name)
      evidence.push({ name, knobs: knobs.length, holds: 12, supportHolds: mounted.length, ms: g.ms,
        ridges, knobBounds: knobs.map(s => s.bb.map(v => Math.round(v * 10) / 10)) })
    }
  } finally {
    await browser.close()
    if (process.env.GEO_ROBUST_OUT) fs.writeFileSync(process.env.GEO_ROBUST_OUT, JSON.stringify(evidence, null, 2))
  }
})
