// real gym photo (yellow route): correct → palette → yellow (+volumes) → refine → tag → save → share
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = path.resolve(process.env.OUT ?? 'artifacts/concept-v1/extract')
fs.mkdirSync(OUT, { recursive: true })
const R = { base: BASE, timings: {}, notes: {}, console: [] }
const shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--enable-features=SharedArrayBuffer'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', locale: 'zh-CN' })
const page = await ctx.newPage()
page.on('dialog', (d) => d.accept())
page.on('pageerror', (e) => R.console.push('[pageerror] ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') R.console.push('[error] ' + m.text()) })
const imgBox = () => page.locator('[data-testid=zoompan] img').boundingBox()
const holds = () => page.evaluate(() => window.__holds)
const meta = () => page.evaluate(() => { const i = document.querySelector('[data-testid=zoompan] img'); return { w: i.width, h: i.height } })
async function tapImg(x, y) { const b = await imgBox(); const m = await meta(); await page.mouse.click(b.x + (x / m.w) * b.width, b.y + (y / m.h) * b.height) }
const centroid = (h) => h.kind === 'ellipse' ? [h.cx, h.cy] : [h.pts.reduce((a, p) => a + p[0], 0) / h.pts.length, h.pts.reduce((a, p) => a + p[1], 0) / h.pts.length]
const pt = (h) => h.seed ?? centroid(h)

await page.goto(BASE + '/#/')
await page.waitForSelector('[data-testid=add]')
const tUp = Date.now()
await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/yellow-real.png')
await page.waitForSelector('[data-testid=corner-editor] canvas')
R.timings.uploadToCornerEditorMs = Date.now() - tUp
await sleep(300)
await shot(page, '00-corners-default')
// wall corners in original-photo px (1206x2622): roof edge on top, mat line at bottom
const target = { tl: [12, 672], tr: [1204, 724], br: [1204, 2250], bl: [12, 2188] }
const cb = await page.locator('[data-testid=corner-editor] canvas').first().boundingBox()
const k = cb.width / 1206
for (const [h, [x, y]] of Object.entries(target)) {
  const hb = await page.locator(`[data-handle=${h}]`).boundingBox()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down()
  await page.mouse.move(cb.x + x * k, cb.y + y * k, { steps: 8 }); await page.mouse.up()
}
await sleep(200)
await shot(page, '00b-corners-set')
const tC = Date.now()
await page.click('[data-testid=apply-correction]')
await page.waitForSelector('[data-testid=zoompan] img')
R.timings.warp = await page.evaluate(() => window.__lastWarp)
await page.waitForSelector('[data-color]', { timeout: 20000 })
R.timings.correctionToPaletteMs = Date.now() - tC
R.timings.detect = await page.evaluate(() => ({ worker: window.__perf['color.detect.worker'], total: window.__perf['color.detect.total'] }))
const det = await page.evaluate(() => window.__det)
R.notes.palette = det.palette.map((p) => `${p.name}:${p.count}${p.volumes ? '+' + p.volumes + 'vol' : ''} ${p.hex}`)
R.notes.yellowBlobs = det.blobs.filter((b) => b.name === 'yellow').map((b) => ({ vol: b.volume, area: Math.round(b.area), seed: b.seed.map(Math.round) }))
R.notes.imgSize = await meta()
await sleep(300)
if (process.env.DUMP) {
  const d = await page.evaluate(async () => { const b = await fetch(document.querySelector('[data-testid=zoompan] img').src).then((r) => r.blob()); return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) }) })
  fs.writeFileSync('/workspace/app_warp.' + (d.startsWith('data:image/png') ? 'png' : 'jpg'), Buffer.from(d.split(',')[1], 'base64')); process.exit(0)
}
await shot(page, '01-palette')
const tP = Date.now()
await page.click('[data-color=yellow]')
await page.waitForFunction(() => window.__holds.length > 0)
R.timings.pickToSelectedMs = Date.now() - tP
await sleep(500)
R.notes.selectedNoVol = (await holds()).length
await shot(page, '02-yellow-selected')
if (await page.locator('[data-testid=toggle-volumes]').count()) {
  await page.click('[data-testid=toggle-volumes]'); await sleep(500)
  R.notes.selectedWithVol = (await holds()).length; R.pre = await holds()
  await shot(page, '02b-yellow-with-volumes')
}
const tR = Date.now()
await page.waitForFunction(() => window.__perf?.['sam.embed']?.length > 0, null, { timeout: 180000 })
await page.waitForFunction(() => !(document.querySelector('[data-testid=sam-status]')?.textContent ?? '').includes('精修'), null, { timeout: 120000 })
R.timings.samLoadMs = await page.evaluate(() => window.__perf['sam.load'])
R.timings.samEmbedMs = await page.evaluate(() => window.__perf['sam.embed'])
R.timings.refineWaitMs = Date.now() - tR
const ref = await holds(); R.post = ref
R.notes.refined = { total: ref.length, refined: ref.filter((h) => h.refined).length }
await sleep(300)
await shot(page, '03-refined')
// the small yellow pair on the grey volume is missed by colour detection -> add it by tapping (SlimSAM)
await page.click('[data-testid=mode-add]')
await page.click('[data-testid=fit]').catch(() => {})
await sleep(300)
{ const n = (await holds()).length; const t0 = Date.now(); await tapImg(248, 982)
  await page.waitForFunction((n) => window.__holds.length > n, n, { timeout: 20000 }).catch(() => {})
  R.timings.tapToOutlineMs = Date.now() - t0; R.notes.afterAdd = (await holds()).length }
await sleep(300)
await shot(page, '03b-added-missed')
await page.click('[data-testid=mode-tag]')
await page.click('[data-testid=fit]').catch(() => {})
await sleep(300)
const hs = (await holds()).map((h) => ({ id: h.id, c: pt(h), vol: h.volume })).sort((a, b) => b.c[1] - a.c[1])
for (const h of hs.slice(0, 2)) await tapImg(...h.c)
await tapImg(...hs[hs.length - 1].c)
await sleep(300)
R.notes.roles = (await holds()).reduce((a, h) => ((a[h.role] = (a[h.role] ?? 0) + 1), a), {})
await shot(page, '04-tagged')
{ const d = await page.evaluate(async () => { const b = await fetch(document.querySelector('[data-testid=zoompan] img').src).then((r) => r.blob()); return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) }) })
  fs.writeFileSync('concepts/data/warp.' + (d.startsWith('data:image/png') ? 'png' : 'jpg'), Buffer.from(d.split(',')[1], 'base64'))
  fs.writeFileSync('concepts/data/holds.json', JSON.stringify({ img: await meta(), holds: await holds(), det: await page.evaluate(() => window.__det) }))
  console.log('dumped'); await browser.close(); process.exit(0) }
await page.click('[data-testid=to-meta]')
await page.click('[data-grade=V3]')
await page.click('[data-testid=save]')
await page.waitForSelector('[data-testid=scene-canvas]')
await sleep(400)
R.notes.title = await page.textContent('[data-testid=detail-name]')
await shot(page, '05-detail')
await page.click('[data-testid=open-share]')
await page.waitForSelector('[data-testid=share-preview]')
await page.click('[data-fmt="9:16"]')
await sleep(400)
await page.waitForSelector('[data-testid=share-preview]')
const d = await page.evaluate(async () => {
  const b = await fetch(document.querySelector('[data-testid=share-preview]').src).then((r) => r.blob())
  return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) })
})
fs.writeFileSync(path.join(OUT, 'share-9x16.png'), Buffer.from(d.split(',')[1], 'base64'))
R.timings.shareRenderMs = await page.evaluate(() => window.__perf['share.render'])
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(R, null, 2))
console.log(JSON.stringify(R, null, 1))
await browser.close()
