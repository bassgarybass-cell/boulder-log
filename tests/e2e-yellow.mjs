// real gym photo (yellow route): correct → palette → yellow (+volumes) → refine → save
// → vector route (detail, list, share F1/F2 in 9:16 + 4:5, photo style) → edit: tag 起/顶 → marked card.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
import { checkGreyRidges } from './geo/ridge-check.mjs'
const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = path.resolve(process.env.OUT ?? 'artifacts/v4-geo')
fs.mkdirSync(OUT, { recursive: true })
const R = { base: BASE, timings: {}, checks: {}, notes: {}, console: [] }
const shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (k, v) => { R.checks[k] = !!v; console.log(v ? '✔' : '✘', k) }
const browser = await chromium.launch(browserOptions)
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', locale: 'zh-CN' })
const page = await ctx.newPage()
page.on('dialog', (d) => d.accept())
page.on('pageerror', (e) => R.console.push('[pageerror] ' + e.message))
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') R.console.push(`[${m.type()}] ` + m.text()) })
process.on('uncaughtException', async (e) => {
  console.log('FAILED:', e.message, R.console.join('\n'))
  try { await shot(page, 'zz-failure') } catch {}
  fs.writeFileSync(path.join(OUT, 'report-yellow-failed.json'), JSON.stringify(R, null, 2)); process.exit(1)
})
const imgBox = () => page.locator('[data-testid=zoompan] img').boundingBox()
const holds = () => page.evaluate(() => window.__holds)
const meta = () => page.evaluate(() => { const i = document.querySelector('[data-testid=zoompan] img'); return { w: i.width, h: i.height } })
async function tapImg(x, y) { const b = await imgBox(); const m = await meta(); await page.mouse.click(b.x + (x / m.w) * b.width, b.y + (y / m.h) * b.height) }
const centroid = (h) => h.kind === 'ellipse' ? [h.cx, h.cy] : [h.pts.reduce((a, p) => a + p[0], 0) / h.pts.length, h.pts.reduce((a, p) => a + p[1], 0) / h.pts.length]
const pt = (h) => h.seed ?? centroid(h)
const savePreview = async (name) => {
  const style = name.includes('structure') ? 'structure' : name.includes('photo') ? 'photo' : 'geo'
  const fmt = name.includes('9x16') ? '9:16' : '4:5'
  const bg = name.includes('paper') ? 'paper' : style === 'photo' ? null : 'charcoal'
  const selector = `[data-testid=share-preview][data-style=${style}][data-fmt-shown="${fmt}"]${bg ? `[data-bg=${bg}]` : ''}`
  let d
  for (let attempt = 0; attempt < 20 && !d; attempt++) {
    await page.waitForSelector(selector, { timeout: 30000 })
    d = await page.evaluate(async selector => {
      const img = document.querySelector(selector)
      try {
        await img.decode()
        if (!img.isConnected || !img.matches(selector)) return null
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
        canvas.getContext('2d').drawImage(img, 0, 0)
        return canvas.toDataURL('image/png')
      } catch { return null } // a persisted background update may replace/revoke this preview
    }, selector)
    if (!d) await sleep(100)
  }
  if (!d) throw new Error('Share preview did not settle')
  fs.writeFileSync(path.join(OUT, name), Buffer.from(d.split(',')[1], 'base64'))
  return d.length
}
const perf = (k) => page.evaluate((k) => window.__perf?.[k], k)

await page.goto(BASE + '/#/')
await primeModelCache(page)
R.notes.browser = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2')
  const ext = gl?.getExtension('WEBGL_debug_renderer_info')
  return { userAgent: navigator.userAgent, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null }
})
await page.waitForSelector('[data-testid=add]')
await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/yellow-real.png')
await page.waitForSelector('[data-testid=corner-editor] canvas')
await sleep(300)
// wall corners in original-photo px (1206x2622): roof edge on top, mat line at bottom
const target = { tl: [12, 672], tr: [1204, 724], br: [1204, 2250], bl: [12, 2188] }
const cb = await page.locator('[data-testid=corner-editor] canvas').first().boundingBox()
const k = cb.width / 1206
for (const [h, [x, y]] of Object.entries(target)) {
  const hb = await page.locator(`[data-handle=${h}]`).boundingBox()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down()
  await page.mouse.move(cb.x + x * k, cb.y + y * k, { steps: 8 }); await page.mouse.up()
}
const tC = Date.now()
await page.click('[data-testid=apply-correction]')
await page.waitForSelector('[data-color]', { timeout: 20000 })
R.timings.correctionToPaletteMs = Date.now() - tC
const det = await page.evaluate(() => window.__det)
R.notes.palette = det.palette.map((p) => `${p.name}:${p.count}${p.volumes ? '+' + p.volumes + 'vol' : ''}`)
await page.click('[data-color=yellow]')
await page.waitForFunction(() => window.__holds.length > 0)
await sleep(400)
if (await page.locator('[data-testid=toggle-volumes]').count()) { await page.click('[data-testid=toggle-volumes]'); await sleep(400) }
R.notes.selectedWithVol = (await holds()).length
await page.waitForFunction(() => window.__perf?.['sam.embed']?.length > 0, null, { timeout: 180000 })
await page.waitForFunction(() => !(document.querySelector('[data-testid=sam-status]')?.textContent ?? '').includes('精修'), null, { timeout: 120000 })
// No per-photo hold taps: colour selection already contains both support holds
// in a connected mask. The worker must separate the material from white tape.
ok('route selection is automatic without manual hold taps', (await holds()).every(h => h.src === 'color'))
R.notes.holdsBeforeSave = (await holds()).length
const rolesBefore = (await holds()).map((h) => h.role)
ok('no start/top assigned automatically', rolesBefore.every((r) => r === 'route'))
await shot(page, '01-yellow-selected')
await page.click('[data-testid=to-meta]')
ok('meta: title prefilled with colour name (editable)', (await page.inputValue('[data-testid=name]')) === '黄线')
await page.click('[data-grade=V3]')
const tS = Date.now()
await page.click('[data-testid=save]')
await page.waitForSelector('[data-testid=geo-view] svg', { timeout: 30000 })
R.timings.saveToDetailGeoMs = Date.now() - tS
R.timings.saveGeo = { saveGeo: await perf('save.geo'), supports: await perf('geo.supports'), worker: await perf('geo.worker'), total: await perf('geo.total') }
R.notes.lastGeo = await page.evaluate(() => window.__lastGeo)
R.notes.supportsDbg = await page.evaluate(() => window.__supportsDbg)
ok('route geometry built at save', R.notes.lastGeo && R.notes.lastGeo.shapes >= 7)
ok('supporting volume found for the holds on the grey triangle', R.notes.lastGeo?.supports >= 1)
ok('t-nut lattice found', R.notes.lastGeo?.lattice)
await sleep(300)
await shot(page, '05-detail-geo')
const pid = await page.evaluate(() => location.hash.split('/').pop())
// Save the actual app inputs for deterministic geometry-only regression and visual QA.
const saved = await page.evaluate(async (id) => {
  const databases = await indexedDB.databases()
  for (const { name } of databases) {
    const database = await new Promise((resolve) => {
      const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result)
    })
    if (!database.objectStoreNames.contains('problems')) { database.close(); continue }
    const problem = await new Promise((resolve) => {
      const request = database.transaction('problems').objectStore('problems').get(id)
      request.onsuccess = () => resolve(request.result)
    })
    database.close()
    if (!problem) continue
    const photo = await new Promise((resolve) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(problem.photo)
    })
    return { photo, holds: problem.holds, supports: problem.supports, w: problem.imgW, h: problem.imgH, geo: problem.geo }
  }
}, pid)
ok('saved geometry available for regression capture', !!saved?.geo)
if (saved) {
  fs.writeFileSync(path.join(OUT, 'geo-input.json'), JSON.stringify({ ...saved, photo: undefined, geo: undefined }))
  fs.writeFileSync(path.join(OUT, 'geo-output.json'), JSON.stringify(saved.geo))
  fs.writeFileSync(path.join(OUT, 'rectified-photo.jpg'), Buffer.from(saved.photo.split(',')[1], 'base64'))
  const volumes = saved.geo.shapes.filter(s => s.kind === 'vol')
  const support = saved.geo.shapes.find(s => s.kind === 'support')
  const mounted = saved.geo.shapes.filter(s => s.kind === 'hold' && support &&
    (s.bb[0] + s.bb[2]) / 2 > support.bb[0] && (s.bb[0] + s.bb[2]) / 2 < support.bb[2] &&
    (s.bb[1] + s.bb[3]) / 2 > support.bb[1] && (s.bb[1] + s.bb[3]) / 2 < support.bb[3])
  ok('two distinct six-sided yellow volumes', volumes.length === 2 && volumes.every(s => s.structure?.outline.length === 6))
  ok('both volumes have fitted inset faces and bevels', volumes.every(s => s.structure?.method === 'pocket' && s.structure.floor?.length === 6))
  ok('four yellow holds recovered on the volumes', saved.geo.shapes.filter(s => s.id.includes(':knob')).length === 4)
  // Full-resolution orig.png and yellow-real.png are identical and show TWO,
  // not three, yellow holds here. Keep this assertion tied to the photo audit.
  ok('both photographed yellow holds on the grey support', mounted.length === 2)
  const knobs = saved.geo.shapes.filter(s => s.id.includes(':knob'))
  ok('each yellow volume carries two knobs', volumes.every(v => knobs.filter(s => s.id.startsWith(v.id + ':knob')).length === 2))
  const wallHolds = saved.geo.shapes.filter(s => s.kind === 'hold' && !mounted.includes(s) && !knobs.includes(s))
  ok('all six small wall holds remain separate', wallHolds.length === 6)
  ok('exactly twelve real yellow holds, with no duplicates', saved.geo.shapes.filter(s => s.kind === 'hold').length === 12)
  R.notes.holdInventory = { wall: wallHolds.length, greySupport: mounted.length, volumeKnobs: knobs.length }
  R.notes.greyRidges = checkGreyRidges(support)
  ok('grey support has five faces matching the user annotation', R.notes.greyRidges.faces === 5)
  R.notes.volumeGeometry = volumes.map(s => ({ id: s.id, outline: s.structure.outline, facets: s.regions.length, confidence: s.structure.confidence }))
}
// main-thread benchmark: normal + CPU throttled 4x
R.timings.bench = await page.evaluate((id) => window.__geoBench(id), pid)
const cdp = await ctx.newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
R.timings.bench4x = await page.evaluate((id) => window.__geoBench(id), pid)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
console.log('bench', R.timings.bench, '4x', R.timings.bench4x)
await page.click('[data-view=photo]'); await page.waitForSelector('[data-testid=scene-canvas]'); await sleep(300)
await shot(page, '05b-detail-photo')
await page.click('[data-view=geo]'); await page.waitForSelector('[data-testid=geo-view] svg')
await page.click('[data-view=structure]')
await page.waitForSelector('[data-testid=geo-view] svg')
ok('wall structure view is available after correction', await page.locator('[data-view=structure]').textContent() === '墙体')
await shot(page, '05c-detail-structure')
await page.click('[data-view=geo]')
// share: geo (auto bg = charcoal for yellow) 4:5 + 9:16, then paper, then the old photo style
await page.click('[data-testid=open-share]')
const t0 = Date.now(); await savePreview('share-yellow-charcoal-4x5.png'); R.timings.firstShareMs = Date.now() - t0
ok('auto background for yellow = charcoal', (await page.getAttribute('[data-testid=share-preview]', 'data-bg')) === 'charcoal')
await shot(page, '06-share-sheet')
await page.click('[data-fmt="9:16"]'); await sleep(200); await savePreview('share-yellow-charcoal-9x16.png')
await page.click('[data-style-btn=structure]')
await page.waitForSelector('[data-testid=share-preview][data-style=structure]')
await savePreview('share-yellow-structure-9x16.png')
ok('structural share exports with current style', await page.getAttribute('[data-testid=share-preview]', 'data-style') === 'structure')
ok('structural export contains new pixels rather than the previous route card',
  !fs.readFileSync(path.join(OUT, 'share-yellow-structure-9x16.png')).equals(
    fs.readFileSync(path.join(OUT, 'share-yellow-charcoal-9x16.png'))))
await page.click('[data-style-btn=geo]')
await page.waitForSelector('[data-testid=share-preview][data-style=geo]')
await page.click('[data-bg-btn=paper]'); await sleep(200); await savePreview('share-yellow-paper-9x16.png')
await page.click('[data-fmt="4:5"]'); await sleep(200); await savePreview('share-yellow-paper-4x5.png')
await page.click('[data-style-btn=photo]'); await sleep(200); await savePreview('share-yellow-photo-4x5.png')
R.timings.shareGeoMs = await perf('share.render.geo')
R.timings.sharePhotoMs = await perf('share.render')
// back to charcoal for the rest
await page.click('[data-style-btn=geo]'); await sleep(200)
await page.click('[data-bg-btn=charcoal]'); await sleep(300)
await page.mouse.click(195, 60)
await page.waitForSelector('[data-testid=share-sheet]', { state: 'detached' }).catch(() => {})
await page.click('[data-testid=back]')
await page.waitForSelector('[data-testid=problem-card]')
await sleep(700)
await shot(page, '07-list')
// edit: manually tag 起 (lowest hold) and 顶 (highest hold) – optional markers
await page.click('[data-testid=problem-card]')
await page.waitForSelector('[data-testid=geo-view] svg')
await page.click('[data-testid=edit]')
await page.waitForSelector('[data-color]', { timeout: 20000 })
await sleep(500)
R.notes.editHolds = (await holds()).length
ok('edit keeps saved holds', R.notes.editHolds === R.notes.holdsBeforeSave)
await page.click('[data-testid=mode-tag]')
await page.click('[data-testid=fit]').catch(() => {})
await sleep(300)
const hs = (await holds()).filter((h) => !h.vol).map((h) => ({ id: h.id, c: pt(h) })).sort((a, b) => b.c[1] - a.c[1])
await tapImg(...hs[0].c)
await tapImg(...hs[hs.length - 1].c); await sleep(150); await tapImg(...hs[hs.length - 1].c)
await sleep(300)
R.notes.roles = (await holds()).reduce((a, h) => ((a[h.role] = (a[h.role] ?? 0) + 1), a), {})
await shot(page, '08-edit-tagged')
await page.click('[data-testid=to-meta]')
await page.click('[data-testid=save]')
await page.waitForSelector('[data-testid=geo-view] svg', { timeout: 30000 })
await sleep(300)
await shot(page, '09-detail-geo-markers')
await page.click('[data-testid=open-share]')
await page.click('[data-fmt="9:16"]'); await sleep(200)
await savePreview('share-yellow-charcoal-9x16-markers.png')
R.timings.shareGeoMs = await perf('share.render.geo')
fs.writeFileSync(path.join(OUT, 'report-yellow.json'), JSON.stringify(R, null, 2))
console.log(JSON.stringify({ timings: R.timings, checks: R.checks, notes: { ...R.notes, supportsDbg: undefined }, console: R.console }, null, 1))
await browser.close()
process.exit(Object.values(R.checks).every(Boolean) ? 0 : 1)
