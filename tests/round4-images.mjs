// Evidence assembly only. The annotation and its coordinates never enter production.
// node tests/round4-images.mjs [out-codex-4]
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'

const out = path.resolve(process.argv[2] ?? 'out-codex-4')
const read = file => JSON.parse(fs.readFileSync(file))
const before = read(path.join(out, 'before/geo-output.json'))
const after = read(path.join(out, 'after/geo-output.json'))
const image = file => `data:image/${file.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${fs.readFileSync(file).toString('base64')}`
const photo = image(path.join(out, 'after/rectified-photo.jpg'))
const support = after.shapes.find(s => s.kind === 'support')
const bb = [support.bb[0] - 20, support.bb[1] - 20, support.bb[2] + 20, support.bb[3] + 20]
const svg = (g, bounds, overlay) => {
  const [x0, y0, x1, y1] = bounds
  const shapes = g.shapes.map((s, i) => {
    if (overlay) {
      const color = s.kind === 'hold' ? '#53ffbc' : s.kind === 'support' ? '#00e6ff' : '#ff52dd'
      return `<g fill="none" stroke="${color}" stroke-width="1.05">${s.kind === 'hold' ? '' : s.regions.map(r => `<path d="${r.d}"/>`).join('')}<path d="${s.d}"/></g>`
    }
    const colors = s.kind === 'support' ? ['#7A7E85', '#62666C', '#51555A', '#3F4247'] : ['#FFD54A', '#F7B925', '#E29C14', '#BB780B']
    return `<clipPath id="s${i}"><path d="${s.d}"/></clipPath><path d="${s.d}" fill="${colors[1]}"/>
      <g clip-path="url(#s${i})">${s.regions.map(r => `<path d="${r.d}" fill="${colors[r.t]}" ${s.kind === 'hold' ? '' : 'stroke="#22252a" stroke-width=".5" stroke-opacity=".38"'}/>`).join('')}</g>
      ${s.bolts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#3A2804"/>`).join('')}`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">${overlay ? `<image href="${photo}" width="${g.w}" height="${g.h}"/>` : ''}${shapes}</svg>`
}
const browser = await chromium.launch(browserOptions)
try {
  const page = await browser.newPage()
  async function shot(name, body, width, height) {
    await page.setViewportSize({ width, height })
    await page.setContent(`<html><body style="margin:0;background:#16181b;color:#eee;font:19px system-ui">${body}</body></html>`)
    await page.evaluate(async () => {
      await Promise.all([...document.images].map(i => i.decode()))
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    await page.screenshot({ path: path.join(out, name) })
  }
  const annotation = image('ref/grey-support-user-annotation.jpg')
  const annotated = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 44 458 454"><image href="${annotation}" width="1418" height="498"/></svg>`
  const labels = ['User annotation · five faces', 'Before · brightness cuts', 'After · five fitted faces', 'After · flat geometry']
  await shot('grey-support-before-after.png',
    `<div style="display:flex">${labels.map(t => `<div style="width:500px;height:45px;padding:8px;box-sizing:border-box">${t}</div>`).join('')}</div>
     <div style="display:flex;height:500px">${[annotated, svg(before, bb, true), svg(after, bb, true), svg(after, bb, false)].map(s => `<div style="width:500px">${s}</div>`).join('')}</div>`, 2000, 545)
  await shot('QA-automatic-over-photo.png', svg(after, [0, 0, after.w, after.h], true), after.w, after.h)
  const volumes = after.shapes.filter(s => s.kind !== 'hold')
  const vb = [Math.min(...volumes.map(s => s.bb[0])) - 20, Math.min(...volumes.map(s => s.bb[1])) - 20,
    Math.max(...volumes.map(s => s.bb[2])) + 20, Math.max(...volumes.map(s => s.bb[3])) + 20]
  const vh = Math.round(650 * (vb[3] - vb[1]) / (vb[2] - vb[0]))
  await shot('volume-before-after.png', `<div style="display:flex;height:44px"><div style="width:650px">Round 3</div><div>Round 4</div></div>
    <div style="display:flex;height:${vh}px"><div style="width:650px">${svg(before, vb, false)}</div><div style="width:650px">${svg(after, vb, false)}</div></div>`, 1300, vh + 44)
  for (const bg of ['charcoal', 'paper']) for (const fmt of ['9x16', '4x5']) {
    const file = `share-yellow-${bg}-${fmt}.png`
    fs.copyFileSync(path.join(out, 'after', file), path.join(out, file))
  }
  const cards = [path.join(out, 'before/share-yellow-charcoal-9x16.png'), path.join(out, 'share-yellow-charcoal-9x16.png')]
  await shot('share-before-after.png', `<div style="display:flex;height:44px"><div style="width:540px">Round 3</div><div>Round 4</div></div>
    <div style="display:flex">${cards.map(f => `<img width="540" height="960" src="${image(f)}">`).join('')}</div>`, 1080, 1004)
} finally { await browser.close() }

fs.copyFileSync(path.join(out, 'batch/overview.png'), path.join(out, 'overview.png'))
console.log('Wrote round 4 comparisons and copied share cards/overview.')
