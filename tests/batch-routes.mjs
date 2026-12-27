// Real application modules and workers, every detected colour. Run with a Vite server.
// BASE=http://localhost:4174 OUT=out-codex-3 node tests/batch-routes.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const BASE = process.env.BASE ?? 'http://localhost:4174'
const OUT = path.resolve(process.env.OUT ?? 'out-codex-3')
const walls = ['wall-banana.jpg', 'wall-red-blue.jpg', ...[1, 2, 3, 4].map(i => `wc-render-${i}.png`), 'yellow-real.png']
const browser = await chromium.launch(browserOptions)
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.text().startsWith('[batch]')) console.log(m.text()) })
page.on('requestfailed', r => { const u = new URL(r.url()); console.error('Request failed:', u.origin + u.pathname, r.failure()?.errorText) })
// A network/model failure must fail the run rather than leave an unattended job hanging.
const timeout = setTimeout(() => { console.error('Batch exceeded 12 minutes'); browser.close() }, 12 * 60 * 1000)
try {
  await page.goto(BASE + '/tests/batch.html')
  await primeModelCache(page)
  await page.waitForFunction(() => window.batch)
  const report = []
  for (const file of walls.filter(f => (process.env.FRONTAL_ONLY !== '1' || f !== 'wall-banana.jpg') && (!process.env.BOULDER_WALL || f.startsWith(process.env.BOULDER_WALL)))) {
    const wall = file.replace(/\.[^.]+$/, '')
    const dir = path.join(OUT, wall); fs.mkdirSync(dir, { recursive: true })
    const load = () => page.evaluate(({ url, wall, sam }) => window.batch.load(url, wall, sam),
      { url: `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,` + fs.readFileSync('tests/fixtures/' + file).toString('base64'), wall, sam: process.env.SAM !== '0' })
    let d
    try { d = await load() } catch (e) {
      if (!String(e).includes('context was destroyed')) throw e
      await page.waitForFunction(() => window.batch); d = await load()
    }
    fs.writeFileSync(path.join(dir, 'photo.png'), Buffer.from(d.photo, 'base64')); delete d.photo
    fs.writeFileSync(path.join(dir, 'detection.json'), JSON.stringify(d, null, 2))
    console.log(wall, d.palette.map(p => `${p.name}:${p.count}+${p.volumes}v`).join(' '))
    for (const p of d.palette.filter(p => (!process.env.BOULDER_COLOR || p.name === process.env.BOULDER_COLOR) && (wall !== 'yellow-real' || p.name === 'yellow'))) {
      const sub = path.join(dir, p.name); fs.mkdirSync(sub, { recursive: true })
      const r = await page.evaluate(color => window.batch.route(color), p.name)
      for (const [key, file] of [['card', 'share-charcoal-9x16.png'], ['qa', 'qa-overlay.png'], ['structure', 'structure-original.png'], ['qaStructure', 'qa-structure.png']])
        if (r[key]) fs.writeFileSync(path.join(sub, file), Buffer.from(r[key], 'base64'))
      fs.writeFileSync(path.join(sub, 'share.svg'), r.svg)
      fs.writeFileSync(path.join(sub, 'structure.svg'), r.structureSvg)
      fs.writeFileSync(path.join(sub, 'geo-output.json'), JSON.stringify(r.g))
      fs.writeFileSync(path.join(sub, 'geo-input.json'), JSON.stringify(r.input))
      fs.writeFileSync(path.join(sub, 'supports-debug.json'), JSON.stringify(r.supportsDebug, null, 2))
      const row = { wall, color: p.name, count: p.count, volumes: p.volumes, shapes: r.g.shapes.length,
        workerMs: r.g.ms, workerRoundTripMs: Math.round(r.workerRoundTripMs), structureMs: r.g.wall?.ms,
        refineMs: Math.round(r.refineMs), supportsMs: Math.round(r.supportsMs), crop: d.crop }
      report.push(row); console.log(' ', row.color, row.shapes, row.workerMs + 'ms')
    }
    fs.writeFileSync(path.join(OUT, 'batch.json'), JSON.stringify({ report, errors, sam: process.env.SAM !== '0',
      frontalOnly: process.env.FRONTAL_ONLY === '1', verifiedModelCache: !!process.env.BOULDER_MODEL_CACHE }, null, 2))
  }
} finally { clearTimeout(timeout); await browser.close() }
if (errors.length) throw new Error(errors.join('\n'))
