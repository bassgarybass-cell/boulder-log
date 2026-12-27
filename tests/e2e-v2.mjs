// v2 flow: colour palette → select route by colour → fix → start/top → save → share.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'

const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = path.resolve(process.env.OUT ?? 'artifacts/v2')
fs.mkdirSync(OUT, { recursive: true })
const report = { base: BASE, timings: {}, checks: {}, notes: {}, console: [] }
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (k, v) => { report.checks[k] = v; console.log(v ? '✔' : '✘', k) }

const browser = await chromium.launch(browserOptions)
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  locale: 'zh-CN', acceptDownloads: true,
})
const page = await ctx.newPage()
page.on('dialog', (d) => d.accept())
page.on('pageerror', (e) => report.console.push('[pageerror] ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') report.console.push('[error] ' + m.text()) })
process.on('uncaughtException', async (e) => {
  console.log('FAILED:', e.message, report.console.join('\n'))
  try { await shot(page, 'zz-failure') } catch {}
  fs.writeFileSync(path.join(OUT, 'report-failed.json'), JSON.stringify(report, null, 2))
  process.exit(1)
})

const imgBox = () => page.locator('[data-testid=zoompan] img').boundingBox()
const holds = () => page.evaluate(() => window.__holds)
const meta = () => page.evaluate(() => { const i = document.querySelector('[data-testid=zoompan] img'); return { w: i.width, h: i.height } })
async function tapImg(x, y) { // image px
  const b = await imgBox(); const m = await meta()
  await page.mouse.click(b.x + (x / m.w) * b.width, b.y + (y / m.h) * b.height)
}
const centroid = (h) => h.kind === 'ellipse' ? [h.cx, h.cy] : [h.pts.reduce((a, p) => a + p[0], 0) / h.pts.length, h.pts.reduce((a, p) => a + p[1], 0) / h.pts.length]
async function visible(x, y) {
  const b = await imgBox(); const m = await meta(); const z = await page.locator('[data-testid=zoompan]').boundingBox()
  const sx = b.x + (x / m.w) * b.width, sy = b.y + (y / m.h) * b.height
  return sx > z.x + 10 && sx < z.x + z.width - 10 && sy > z.y + 10 && sy < z.y + z.height - 10
}
const waitRefine = () => page.waitForFunction(() => !(document.querySelector('[data-testid=sam-status]')?.textContent ?? '').includes('精修'), null, { timeout: 120000 })

await page.goto(BASE + '/#/')
await primeModelCache(page)
await page.waitForSelector('[data-testid=add]')
report.checks.crossOriginIsolated = await page.evaluate(() => crossOriginIsolated)

// ---- photo 1: Bad Tölz wall, perspective corrected
await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/wall.jpg')
await page.waitForSelector('[data-testid=corner-editor] canvas')
await sleep(300)
const target = JSON.parse(fs.readFileSync('tests/quad.json', 'utf8'))
const cb = await page.locator('[data-testid=corner-editor] canvas').first().boundingBox()
const k = cb.width / 1920
for (const [h, [x, y]] of Object.entries(target)) {
  const hb = await page.locator(`[data-handle=${h}]`).boundingBox()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down()
  await page.mouse.move(cb.x + x * k, cb.y + y * k, { steps: 8 }); await page.mouse.up()
}
const tCorr = Date.now()
await page.click('[data-testid=apply-correction]')
await page.waitForSelector('[data-testid=zoompan] img')
report.timings.warp = await page.evaluate(() => window.__lastWarp)
await page.waitForSelector('[data-color]', { timeout: 15000 })
report.timings.correctionToPaletteMs = Date.now() - tCorr
report.timings.detect = await page.evaluate(() => ({ worker: window.__perf['color.detect.worker'], total: window.__perf['color.detect.total'] }))
ok('colour detection < 2s', report.timings.detect.total[0] < 2000)
const det = await page.evaluate(() => window.__det)
report.notes.palette1 = det.palette
// landscape auto-zoom: displayed image must be taller than plain "fit"
{
  const b = await imgBox(); const z = await page.locator('[data-testid=zoompan]').boundingBox(); const m = await meta()
  const fitH = Math.min(z.width / m.w, z.height / m.h) * m.h
  report.notes.landscapeZoom = { shownH: Math.round(b.height), fitH: Math.round(fitH), viewportH: Math.round(z.height) }
  ok('landscape photo auto-zoomed (> 1.5x fit)', b.height > fitH * 1.5)
}
await sleep(200)
await shot(page, '01-palette')

// eyedropper on a purple-ish / any non-top colour blob
const byCount = [...det.palette].sort((a, b) => b.count - a.count)
const routeColor = det.palette.find((p) => p.name === 'green') ? 'green' : byCount[0].name
const other = det.blobs.find((b) => !b.volume && b.name !== routeColor && b.name === (byCount.find((p) => p.name !== routeColor)?.name))
await page.click('[data-testid=eyedropper]')
await page.click('[data-testid=fit]').catch(() => {})
await sleep(250)
await tapImg(other.seed[0], other.seed[1])
await sleep(400)
const eh = await holds()
report.notes.eyedropper = { tapped: other.name, selected: eh.length }
ok('eyedropper selects several similar holds', eh.length >= 3)
await shot(page, '02-eyedropper-' + other.name)

// pick the route colour from the palette
const tPick = Date.now()
await page.click(`[data-color=${routeColor}]`)
await page.waitForFunction(() => window.__holds.length > 0)
report.timings.pickToSelectedMs = Date.now() - tPick
await sleep(400)
const sel = await holds()
// Palette count already excludes volumes; a volume-only route auto-includes them.
const routeEntry = det.palette.find(p => p.name === routeColor)
ok('palette tap selects all holds of that colour', sel.length === (routeEntry.count || routeEntry.volumes))
await shot(page, '03-color-selected-' + routeColor)
// wait for SAM embed + background refinement
const tR = Date.now()
await page.waitForFunction(() => window.__perf?.['sam.embed']?.length > 0, null, { timeout: 180000 })
await waitRefine()
report.timings.samLoadMs = await page.evaluate(() => window.__perf['sam.load'])
report.timings.samEmbedMs = await page.evaluate(() => window.__perf['sam.embed'])
report.timings.refineWaitMs = Date.now() - tR
const ref = await holds()
report.notes.refined = { total: ref.length, refined: ref.filter((h) => h.refined).length }
await sleep(300)
await shot(page, '04-refined-' + routeColor)

// remove one hold (as if wrong), then re-add it by tapping (a "missed" hold → SlimSAM)
await page.click('[data-testid=mode-remove]')
const n0 = (await holds()).length
let removedAt = null
for (const h of await holds()) { const c = centroid(h); if (await visible(...c)) { await tapImg(...c); removedAt = c; break } }
await sleep(200)
ok('tap removes a hold', (await holds()).length === n0 - 1)
await shot(page, '04b-removed-one')
await page.click('[data-testid=mode-add]')
let added = false
{
  const n1 = (await holds()).length; const t0 = Date.now()
  await tapImg(...removedAt)
  await page.waitForFunction((n) => window.__holds.length > n, n1, { timeout: 20000 })
  report.timings.tapToOutlineMs = Date.now() - t0
  added = (await holds()).some((h) => h.src === 'sam')
}
ok('tap adds missed hold via SAM', added)

// start (2 lowest) / top (highest)
await page.click('[data-testid=mode-tag]')
const hs = (await holds()).map((h) => ({ id: h.id, c: centroid(h) })).sort((a, b) => b.c[1] - a.c[1])
await page.click('[data-testid=fit]').catch(() => {})
await sleep(250)
for (const h of hs.slice(0, 2)) await tapImg(...h.c)
await tapImg(...hs[hs.length - 1].c) // route→(start full, skipped)→top
await sleep(200)
const roles = (await holds()).reduce((a, h) => ((a[h.role] = (a[h.role] ?? 0) + 1), a), {})
report.notes.roles = roles
ok('2 start + 1 top tagged', roles.start === 2 && roles.top === 1)
await shot(page, '05-tagged')

// meta + save
await page.click('[data-testid=to-meta]')
await page.click('[data-grade=V4]')
await page.click('[data-angle="30"]')
await page.click('[data-testid=attempts-plus]'); await page.click('[data-testid=attempts-plus]')
await page.fill('input[list=gyms]', 'BlocHaus Marrickville')
await page.fill('[data-testid=notes]', '起步两手捏小点，第三手动态到大圆包，最后顶点要双手。')
await shot(page, '06-meta')
await page.click('[data-testid=save]')
await page.waitForSelector('[data-testid=geo-view] svg', { timeout: 30000 })
ok('detail shows geometric route render', (await page.locator('[data-testid=geo-view] path').count()) > 5)
await sleep(300)
const zh = { green: '绿', yellow: '黄', purple: '紫', red: '红', black: '黑', blue: '蓝', white: '白', orange: '橙', pink: '粉', teal: '青', grey: '灰' }
ok('default title uses colour (e.g. 绿线)', (await page.textContent('[data-testid=detail-name]')).includes(zh[routeColor] + '线'))
await shot(page, '07-detail')

// share
await page.click('[data-testid=open-share]')
await page.waitForSelector('[data-testid=share-preview]')
const savePreview = async (name) => {
  const d = await page.evaluate(async () => {
    const b = await fetch(document.querySelector('[data-testid=share-preview]').src).then((r) => r.blob())
    return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) })
  })
  fs.writeFileSync(path.join(OUT, name), Buffer.from(d.split(',')[1], 'base64'))
}
await savePreview(`share-${routeColor}-4x5.png`)
await page.click('[data-fmt="9:16"]')
await sleep(300)
await page.waitForSelector('[data-testid=share-preview]')
await savePreview(`share-${routeColor}-9x16.png`)
ok('share card uses geometric style by default', (await page.getAttribute('[data-testid=share-preview]', 'data-style')) === 'geo')
const otherBg = (await page.getAttribute('[data-testid=share-preview]', 'data-bg')) === 'paper' ? 'charcoal' : 'paper'
await page.click(`[data-bg-btn=${otherBg}]`)
await page.waitForFunction((bg) => document.querySelector('[data-testid=share-preview]')?.getAttribute('data-bg') === bg, otherBg)
await sleep(300)
await savePreview(`share-${routeColor}-${otherBg}-9x16.png`)
report.timings.shareRenderMs = await page.evaluate(() => window.__perf['share.render.geo'])
await page.mouse.click(195, 100)
await page.click('[data-testid=back]')
await page.waitForSelector('[data-testid=problem-card]')
await shot(page, '08-list')

// ---- photos 2-4: palette quality on other walls (no correction)
// realistic routes on two other walls (the wide 'luch' shot is a palette-only check)
const SAVE_WALLS = { sportrock: 'green', isar: 'blue' }
for (const [f, tag] of [['wall3.jpg', 'luch'], ['wall4.jpg', 'sportrock'], ['wall2.jpg', 'isar']]) {
  await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/' + f)
  await page.waitForSelector('[data-testid=skip-correction]')
  await page.click('[data-testid=skip-correction]')
  const t0 = Date.now()
  await page.waitForSelector('[data-color]', { timeout: 15000 })
  const d = await page.evaluate(() => window.__det)
  report.notes['palette_' + tag] = { ms: d.ms, palette: d.palette.map((p) => `${p.name}:${p.count}${p.volumes ? '+' + p.volumes + 'vol' : ''}`).join(' '), wallMs: Date.now() - t0 }
  await sleep(200)
  await shot(page, `10-${tag}-palette`)
  const top = [...d.palette].sort((a, b) => b.count - a.count)
  for (const p of top.slice(0, 2)) {
    await page.click(`[data-color=${p.name}]`)
    await sleep(500)
    await shot(page, `11-${tag}-${p.name}`)
  }
  if (SAVE_WALLS[tag] && d.palette.some((p) => p.name === SAVE_WALLS[tag])) {
    // save a route and export its geometric share card
    const c = SAVE_WALLS[tag]
    await page.click(`[data-color=${c}]`); await sleep(400)
    await page.click('[data-testid=to-meta]')
    await page.click('[data-grade=V3]')
    const tS = Date.now()
    await page.click('[data-testid=save]')
    await page.waitForSelector('[data-testid=geo-view] svg', { timeout: 30000 })
    report.timings['saveToGeo_' + tag] = Date.now() - tS
    await sleep(300)
    await shot(page, `12-${tag}-detail`)
    await page.click('[data-testid=open-share]')
    await page.waitForSelector('[data-testid=share-preview]')
    await page.click('[data-fmt="9:16"]'); await sleep(300)
    await page.waitForFunction(() => document.querySelector('[data-testid=share-preview]')?.getAttribute('data-fmt-shown') === '9:16')
    await savePreview(`share-${tag}-${c}-9x16.png`)
    await page.click('[data-fmt="4:5"]'); await sleep(300)
    await page.waitForFunction(() => document.querySelector('[data-testid=share-preview]')?.getAttribute('data-fmt-shown') === '4:5')
    await savePreview(`share-${tag}-${c}-4x5.png`)
    report.notes['saved_' + tag] = { color: c, geo: await page.evaluate(() => window.__lastGeo ?? null), sup: await page.evaluate(() => JSON.stringify(window.__supportsDbg?.out ?? null)), shapes: await page.evaluate(() => window.__lastGeoShapes ?? null) }
    await page.mouse.click(195, 100)
    await page.click('[data-testid=back]')
    await page.waitForSelector('[data-testid=problem-list]')
    await sleep(400)
    continue
  }
  await page.click('[data-testid=back]'); await sleep(100)
  await page.click('[data-testid=back]'); await sleep(100)
  await page.click('[data-testid=back]').catch(() => {})
  await page.waitForSelector('[data-testid=problem-list]')
  await sleep(600)
}
report.timings.detectAll = await page.evaluate(() => window.__perf['color.detect.total'])
report.timings.adoptEncode = await page.evaluate(() => window.__perf['adopt.encode'])

fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ timings: report.timings, notes: report.notes, console: report.console }, null, 1))
await browser.close()
process.exit(Object.values(report.checks).every(Boolean) ? 0 : 1)
