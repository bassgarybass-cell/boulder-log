// Compare both algorithms on IDENTICAL pixels and masks, independently of SAM
// response ordering/timing in separate live browser runs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { computeGeo } from '../src/lib/geo/compute'
import { cardSvg } from '../src/lib/geo/svg'
import { checkGreyRidges } from './geo/ridge-check.mjs'
import type { GeoShape, GeoInput } from '../src/lib/geo/types'
import type { Problem } from '../src/lib/types'

const out = path.resolve(process.argv[2] ?? 'out-codex-4'), baselineCommit = 'c32aa7f'
const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boulder-r4-control-'))
const browser = await chromium.launch(browserOptions)
const sorted = (shapes: GeoShape[]) => shapes.map(s => {
  const copy = JSON.parse(JSON.stringify(s)); delete copy.id; return copy
}).sort((a, b) => a.d.localeCompare(b.d))
const rendered = (shapes: GeoShape[]) => sorted(shapes).map(s => {
  // Metadata confidence/apex floats can differ at 1e-14 across JS engines.
  // Paths/tones are exact; normalize sub-pixel float noise in bounds/bolts.
  delete s.structure
  return JSON.parse(JSON.stringify(s, (_, value) => typeof value === 'number' ? Math.round(value * 1e7) / 1e7 : value))
})
try {
  execFileSync('tar', ['-x', '-C', tmp], { input: execFileSync('git', ['archive', '--format=tar', baselineCommit, 'src']) })
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}')
  const previous = await import(pathToFileURL(path.join(tmp, 'src/lib/geo/compute.ts')).href)
  const page = await browser.newPage()
  await page.evaluate('globalThis.__name = fn => fn')
  const cache = new Map<string, Uint8ClampedArray>()
  async function pixels(file: string, w: number, h: number) {
    if (cache.has(file)) return cache.get(file)!
    const rgba = await page.evaluate(async ({ src, w, h, batchPhoto }) => {
      const image = new Image(); image.src = src; await image.decode()
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(image, 0, 0, w, h)
      // batch.ts stores a lossless analysis photo but renders the persisted
      // JPEG at quality .9. Reproduce that same browser encoding/readback.
      if (batchPhoto) {
        image.src = canvas.toDataURL('image/jpeg', .9); await image.decode()
        ctx.drawImage(image, 0, 0, w, h)
      }
      return await new Promise<string>(resolve => {
        const r = new FileReader(); r.onload = () => resolve((r.result as string).split(',')[1])
        r.readAsDataURL(new Blob([ctx.getImageData(0, 0, w, h).data]))
      })
    }, { src: `data:image/${file.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${fs.readFileSync(file).toString('base64')}`, w, h, batchPhoto: file.endsWith('.png') })
    const bytes = new Uint8ClampedArray(Buffer.from(rgba, 'base64')); cache.set(file, bytes); return bytes
  }
  const report: Record<string, unknown> = { baselineCommit, identicalPixelsAndSelections: true }
  const rows = [{ wall: 'corrected-yellow', color: 'yellow', dir: path.join(out, 'after'), photo: path.join(out, 'after/rectified-photo.jpg') },
    ...read(path.join(out, 'batch/batch.json')).report.map((r: { wall: string; color: string }) =>
      ({ ...r, dir: path.join(out, 'batch', r.wall, r.color), photo: path.join(out, 'batch', r.wall, 'photo.png') }))]
  const routes = []
  for (const row of rows) {
    const data = read(path.join(row.dir, 'geo-input.json'))
    const input: GeoInput = { ...data, rgba: await pixels(row.photo, data.w, data.h) }
    const before = previous.computeGeo(input), after = computeGeo(input)
    const live = read(path.join(row.dir, 'geo-output.json'))
    assert(isDeepStrictEqual(rendered(after.shapes), rendered(live.shapes)), `${row.wall}/${row.color}: replay matches live rendered shapes`)
    assert(isDeepStrictEqual(sorted(before.shapes.filter((s: GeoShape) => s.kind === 'hold')), sorted(after.shapes.filter(s => s.kind === 'hold'))),
      `${row.wall}/${row.color}: small holds exactly unchanged`)
    assert.deepEqual(before.shapes.map((s: GeoShape) => s.d).sort(), after.shapes.map(s => s.d).sort(), `${row.wall}/${row.color}: silhouettes unchanged`)
    assert.deepEqual(before.wall.lines, after.wall!.lines, `${row.wall}/${row.color}: wall lines unchanged`)
    routes.push({ wall: row.wall, color: row.color, workerMs: live.ms, holdsExactlyEqual: true, silhouettesExactlyEqual: true,
      wallLinesExactlyEqual: true, newApexShapes: after.shapes.filter(s => s.structure?.method === 'apex').length,
      changedFacetShapes: after.shapes.filter(s => !isDeepStrictEqual(s.regions, before.shapes.find((q: GeoShape) => q.d === s.d)?.regions)).length })
    if (row.wall !== 'corrected-yellow') continue
    report.correctedGrey = checkGreyRidges(after.shapes.find(s => s.kind === 'support'))
    assert(isDeepStrictEqual(sorted(before.shapes.filter((s: GeoShape) => s.kind !== 'support')), sorted(after.shapes.filter(s => s.kind !== 'support'))))
    report.correctedYellowNonSupportGeometryExactlyEqualToRound3 = true
    let oldFailure
    try { checkGreyRidges(before.shapes.find((s: GeoShape) => s.kind === 'support')) } catch (e) { oldFailure = (e as Error).message }
    assert(oldFailure, 'old algorithm fails the new annotated-ridge assertion')
    report.oldAssertionFailure = oldFailure
    fs.mkdirSync(path.join(out, 'before'), { recursive: true })
    fs.writeFileSync(path.join(out, 'before/geo-output.json'), JSON.stringify(before))
    const problem = { id: 'control', name: '黄线', grade: 'V3', angle: 15, date: '2026-10-21', status: 'project', color: 'yellow', holds: data.holds } as Problem
    const svg = cardSvg(problem, before, '9:16', 'charcoal', { frame: true })
    fs.writeFileSync(path.join(out, 'before/share-yellow-charcoal-9x16.svg'), svg)
    await page.setViewportSize({ width: 1080, height: 1920 })
    await page.setContent(`<body style="margin:0">${svg}</body>`)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.screenshot({ path: path.join(out, 'before/share-yellow-charcoal-9x16.png') })
  }
  report.routes = routes
  fs.writeFileSync(path.join(out, 'regression.json'), JSON.stringify(report, null, 2))
  console.log(`${routes.length} identical-input comparisons passed; old algorithm fails annotated-ridge assertion.`)
} finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
