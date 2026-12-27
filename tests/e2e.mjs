// End-to-end flow at a phone viewport. Usage: node tests/e2e.mjs [stage]
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = path.resolve(process.env.OUT ?? 'artifacts')
const STAGE = process.argv[2] ?? 'full'
fs.mkdirSync(OUT, { recursive: true })
const report = { base: BASE, timings: {}, checks: {}, console: [] }
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (k, v) => { report.checks[k] = v; console.log(v ? '✔' : '✘', k) }

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--enable-features=SharedArrayBuffer'] })
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  locale: 'zh-CN', acceptDownloads: true,
})
const page = await ctx.newPage()
page.on('console', (m) => { const t = m.text(); if (/perf|sam|error|Error/i.test(t)) report.console.push(`[${m.type()}] ${t}`) })
page.on('pageerror', (e) => report.console.push('[pageerror] ' + e.message))

process.on('uncaughtException', async (e) => {
  console.log('FAILED:', e.message)
  console.log(report.console.join('\n'))
  try { await shot(page, 'zz-failure') } catch {}
  fs.writeFileSync(path.join(OUT, 'report-failed.json'), JSON.stringify(report, null, 2))
  process.exit(1)
})
await page.goto(BASE + '/#/')
await page.waitForSelector('[data-testid=add]')
report.checks.crossOriginIsolated = await page.evaluate(() => crossOriginIsolated)
await shot(page, '01-home-empty')

// ---- 1. photo
await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/wall.jpg')
await page.waitForSelector('[data-testid=corner-editor] canvas')
await sleep(300)
await shot(page, '02-correct-default')

// ---- 2. perspective: drag handles onto the wall plane (coords in the 1920x1280 source)
const target = JSON.parse(fs.readFileSync('tests/quad.json', 'utf8'))
const canvasBox = await page.locator('[data-testid=corner-editor] canvas').first().boundingBox()
const k = canvasBox.width / 1920
const toScr = ([x, y]) => [canvasBox.x + x * k, canvasBox.y + y * k]
for (const [h, pt] of Object.entries(target)) {
  const hb = await page.locator(`[data-handle=${h}]`).boundingBox()
  const [sx, sy] = [hb.x + hb.width / 2, hb.y + hb.height / 2]
  const [tx, ty] = toScr(pt)
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(tx, ty, { steps: 10 })
  if (h === 'tr') await shot(page, '03-correct-dragging-loupe')
  await page.mouse.up()
}
await shot(page, '04-correct-adjusted')
await page.click('[data-testid=apply-correction]')
await page.waitForSelector('[data-testid=zoompan] img')
const warp = await page.evaluate(() => window.__lastWarp)
report.timings.warp = warp
ok('warp under 1s', warp.ms < 1000)
// dump corrected image for inspection
const corrected = await page.evaluate(async () => {
  const img = document.querySelector('[data-testid=zoompan] img')
  const b = await fetch(img.src).then((r) => r.blob())
  return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) })
})
fs.writeFileSync(path.join(OUT, '05-corrected-full.jpg'), Buffer.from(corrected.split(',')[1], 'base64'))
await sleep(150)
await shot(page, '06-holds-loading')
if (STAGE === 'correct') { await done(); }

// ---- 3. SAM tap-to-select
const tModel0 = Date.now()
await page.waitForFunction(() => window.__perf?.['sam.embed']?.length > 0, null, { timeout: 180000 })
report.timings.samLoadMs = await page.evaluate(() => window.__perf['sam.load'])
report.timings.samEmbedMs = await page.evaluate(() => window.__perf['sam.embed'])
report.timings.waitAfterCorrectionMs = Date.now() - tModel0
const taps = JSON.parse(fs.readFileSync('tests/taps.json', 'utf8')) // [{x,y,role}] normalised on corrected image
const imgBox = async () => page.locator('[data-testid=zoompan] img').boundingBox()
const tapLat = []
for (const t of taps) {
  const b = await imgBox()
  const n0 = await page.locator('[data-hold]').count()
  const t0 = Date.now()
  await page.mouse.click(b.x + t.x * b.width, b.y + t.y * b.height)
  await page.waitForFunction((n) => document.querySelectorAll('[data-hold]').length > n, n0, { timeout: 20000 })
  tapLat.push(Date.now() - t0)
  if (t.role && t.role !== 'hand') {
    if (t.cycle) {
      // tap the same spot again to cycle roles: start -> hand -> foot -> top
      const order = ['start', 'hand', 'foot', 'top']
      let cur = 'hand'
      while (cur !== t.role) {
        await page.mouse.click(b.x + t.x * b.width, b.y + t.y * b.height)
        cur = order[(order.indexOf(cur) + 1) % 4]
        await sleep(60)
      }
    } else await page.click(`[data-role-btn=${t.role}]`)
  }
}
report.timings.tapToOutlineMs = tapLat
report.timings.samDecodeMs = await page.evaluate(() => window.__perf['sam.decode'])
const kinds = await page.evaluate(() => [...document.querySelectorAll('[data-hold]')].map((g) => g.getAttribute('data-role')))
report.checks.holdRoles = kinds
ok('all taps produced holds', kinds.length === taps.length)
const rolesOk = taps.every((t, i) => (t.role ?? 'hand') === kinds[i])
ok('roles applied (incl. tap-cycle)', rolesOk)
await page.mouse.click(5, 5) // nothing
await shot(page, '07-holds-tagged')

// manual ellipse: add then delete
await page.click('[data-testid=zoompan]', { position: { x: 5, y: 5 } }).catch(() => {})
const act = await page.locator('[data-testid=hold-toolbar]').count()
if (act) await page.click('text=完成这个点')
await page.click('[data-testid=mode-manual]')
const nBefore = await page.locator('[data-hold]').count()
{ const b = await imgBox(); await page.mouse.click(b.x + 0.80 * b.width, b.y + 0.55 * b.height) }
await page.waitForSelector('[data-testid=hold-toolbar]')
await shot(page, '08-manual-ellipse')
await page.click('[data-testid=delete-hold]')
ok('manual ellipse add+delete', (await page.locator('[data-hold]').count()) === nBefore)
await page.click('[data-testid=mode-smart]')

// zoom check: wheel zoom then screenshot
{ const b = await page.locator('[data-testid=zoompan]').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.wheel(0, -500); await sleep(200); await shot(page, '09-holds-zoomed'); await page.click('text=适配').catch(() => {}) }

// ---- 4. metadata
await page.click('[data-testid=to-meta]')
await page.fill('[data-testid=name]', '红色三角 · 蓝点')
await page.click('[data-grade=V4]')
await page.click('[data-angle="30"]')
await page.click('[data-status=project]')
await page.click('[data-testid=attempts-plus]'); await page.click('[data-testid=attempts-plus]'); await page.click('[data-testid=attempts-plus]')
await page.fill('input[list=gyms]', 'BlocHaus Marrickville')
await page.fill('[data-testid=notes]', '第三手交叉够顶点前的大手点，右脚要踩高一点。下次试试换左手先拿。')
await shot(page, '10-meta')
await page.click('[data-testid=save]')
await page.waitForSelector('[data-testid=detail-name]')
await page.waitForSelector('[data-testid=scene-canvas]')
await sleep(300)
await shot(page, '11-detail')
ok('saved + detail shows name', (await page.textContent('[data-testid=detail-name]')).includes('红色三角'))

// ---- 5. share export
await page.click('[data-testid=open-share]')
await page.waitForSelector('[data-testid=share-preview]')
const savePreview = async (name) => {
  const d = await page.evaluate(async () => {
    const b = await fetch(document.querySelector('[data-testid=share-preview]').src).then((r) => r.blob())
    return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) })
  })
  fs.writeFileSync(path.join(OUT, name), Buffer.from(d.split(',')[1], 'base64'))
}
await savePreview('share-4x5.png')
await shot(page, '12-share-sheet')
await page.click('[data-fmt="9:16"]')
await page.waitForSelector('[data-testid=share-preview]')
await savePreview('share-9x16.png')
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), page.click('[data-testid=share-go]')])
if (dl) { await dl.saveAs(path.join(OUT, 'share-download-' + dl.suggestedFilename())); ok('download fallback works', true) } else ok('download fallback works', false)
report.timings.shareRenderMs = await page.evaluate(() => window.__perf['share.render'])
await page.mouse.click(195, 100)

// ---- 6. tilt view
await page.click('[data-testid=open-tilt]')
await page.waitForSelector('[data-testid=scene-canvas]')
await sleep(400)
await shot(page, '13-tilt')
{ const b = await page.locator('[data-testid=tilt-stage]').boundingBox(); await page.mouse.move(b.x + 200, b.y + 300); await page.mouse.down(); await page.mouse.move(b.x + 330, b.y + 280, { steps: 8 }); await page.mouse.up(); await sleep(200); await shot(page, '14-tilt-dragged') }
await page.click('[data-testid=back]')
await page.click('[data-testid=back]')
await page.waitForSelector('[data-testid=problem-list]')

// ---- 7. second problem: no correction, manual ellipses, sent
await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/wall2.jpg')
await page.waitForSelector('[data-testid=skip-correction]')
await page.click('[data-testid=skip-correction]')
await page.waitForSelector('[data-testid=zoompan] img')
await page.click('[data-testid=mode-manual]')
for (const [x, y, r] of [[0.43, 0.65, 'start'], [0.56, 0.5, 'hand'], [0.65, 0.405, 'hand'], [0.69, 0.18, 'top']]) {
  const b = await imgBox(); await page.mouse.click(b.x + x * b.width, b.y + y * b.height)
  if (r !== 'hand') await page.click(`[data-role-btn=${r}]`)
}
await page.click('[data-testid=to-meta]')
await page.fill('[data-testid=name]', '白色热身线')
await page.click('[data-grade=V1]')
await page.click('[data-angle="0"]')
await page.click('[data-status=sent]')
await page.click('[data-testid=save]')
await page.waitForSelector('[data-testid=detail-name]')
await page.click('[data-testid=back]')

// kinked wall: split into two stacked panels, then cancel
await page.waitForSelector('[data-testid=problem-list]')
await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/wall2.jpg')
await page.waitForSelector('[data-testid=toggle-split]')
await page.click('[data-testid=toggle-split]')
await sleep(200)
await shot(page, '15a-correct-split-mode')
await page.click('[data-testid=apply-correction]')
await page.waitForSelector('[data-testid=zoompan] img')
report.timings.warpSplit = await page.evaluate(() => window.__lastWarp)
ok('split warp under 1s', report.timings.warpSplit.ms < 1000)
await sleep(200)
await shot(page, '15b-split-corrected')
await page.click('[data-testid=back]'); await page.click('[data-testid=back]'); await page.click('[data-testid=back]')
await page.waitForSelector('[data-testid=problem-list]')
await shot(page, '15-list-today')
await page.click('[data-tab=项目]')
await sleep(200)
await shot(page, '16-list-projects')
await page.click('[data-tab=已完攀]')
await sleep(200)
await shot(page, '17-list-sent')
ok('lists filter', (await page.locator('[data-testid=problem-card]').count()) === 1)

// ---- 8. review mode
await page.click('[data-tab=复盘]')
await page.waitForSelector('[data-testid=review-slide] [data-testid=scene-canvas]')
await sleep(300)
await shot(page, '18-review')

// ---- 9. persistence after reload + edit (model from cache)
await page.reload()
await page.goto(BASE + '/#/projects')
await page.waitForSelector('[data-testid=problem-card]')
ok('persists after reload', (await page.locator('[data-testid=problem-card]').count()) >= 1)
await page.locator('[data-testid=problem-card]').first().click()
await page.click('[data-testid=edit]')
const t1 = Date.now()
await page.waitForFunction(() => window.__perf?.['sam.embed']?.length > 0, null, { timeout: 120000 })
report.timings.samWarmReloadMs = Date.now() - t1
report.timings.samLoadCachedMs = await page.evaluate(() => window.__perf['sam.load'])
await shot(page, '19-edit-existing')

await done()

async function done() {
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report.timings, null, 1))
  await browser.close()
  process.exit(0)
}
