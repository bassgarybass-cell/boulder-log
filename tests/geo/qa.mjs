// Geometry QA only: all annotations are drawn from computed paths, never fed back to the app.
// node tests/geo/qa.mjs [capture-directory] [output-directory] [geometry-json]
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { browserOptions } from '../browser.mjs'

const input = path.resolve(process.argv[2] ?? 'out-codex-2/after')
const output = path.resolve(process.argv[3] ?? 'out-codex-2')
const geo = JSON.parse(fs.readFileSync(process.argv[4] ?? path.join(input, 'geo-output.json'), 'utf8'))
const photo = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(input, 'rectified-photo.jpg')).toString('base64')
fs.mkdirSync(output, { recursive: true })
const browser = await chromium.launch(browserOptions)
try {
  const page = await browser.newPage()
  const bounds = shapes => [
    Math.min(...shapes.map(s => s.bb[0])) - 20, Math.min(...shapes.map(s => s.bb[1])) - 20,
    Math.max(...shapes.map(s => s.bb[2])) + 20, Math.max(...shapes.map(s => s.bb[3])) + 20,
  ]
  const body = (overlay = true) => `<image href="${photo}" width="${geo.w}" height="${geo.h}"/>` +
    (overlay ? geo.shapes.map(s => {
      const color = s.kind === 'hold' ? '#42ffc1' : s.kind === 'support' ? '#00e6ff' : '#ff48ed'
      return `<g fill="none" stroke="${color}" stroke-width="1.1" stroke-linejoin="round">
        ${s.kind === 'hold' ? '' : s.regions.map(r => `<path d="${r.d}"/>`).join('')}<path d="${s.d}"/></g>`
    }).join('') : '')
  const svg = (bb, overlay = true) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bb[0]} ${bb[1]} ${bb[2] - bb[0]} ${bb[3] - bb[1]}" width="100%" height="100%">${body(overlay)}</svg>`
  // Same saved geometry paths and ramps as the cards, enlarged without UI furniture.
  let uid = 0
  const flat = (g, bb) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bb[0]} ${bb[1]} ${bb[2] - bb[0]} ${bb[3] - bb[1]}" width="100%" height="100%">` +
    g.shapes.map(s => {
      const colors = s.kind === 'support' ? ['#7A7E85', '#62666C', '#51555A', '#3F4247'] : ['#FFD54A', '#F7B925', '#E29C14', '#BB780B']
      const id = `qa${uid++}`
      return `<clipPath id="${id}"><path d="${s.d}"/></clipPath><path d="${s.d}" fill="${colors[1]}"/>
        <g clip-path="url(#${id})">${s.regions.map(r => `<path d="${r.d}" fill="${colors[r.t]}"/>`).join('')}</g>
        ${s.bolts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#3A2804"/>`).join('')}
        <path d="${s.d}" fill="none" stroke="#9A6107" stroke-opacity=".25" stroke-width=".7"/>`
    }).join('') + '</svg>'
  async function shot(name, content, width, height) {
    await page.setViewportSize({ width, height })
    await page.setContent(`<html style="height:100%"><body style="margin:0;height:100%;overflow:hidden;background:#16181b;color:#eee;font:20px system-ui">${content}</body></html>`)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.screenshot({ path: path.join(output, name) })
  }
  await shot('QA-automatic-over-photo.png', svg([0, 0, geo.w, geo.h]), geo.w, geo.h)
  const volBox = bounds(geo.shapes.filter(s => s.kind !== 'hold'))
  const height = Math.round(1200 * (volBox[3] - volBox[1]) / (volBox[2] - volBox[0]))
  await shot('QA-volume-overlay.png', svg(volBox), 1200, height)
  const support = geo.shapes.find(s => s.kind === 'support')
  if (support) {
    const bb = bounds([support])
    const h = Math.round(480 * (bb[3] - bb[1]) / (bb[2] - bb[0]))
    await shot('grey-support-closeup.png',
      `<div style="display:flex;height:44px">${['Photograph: 2 yellow holds', 'Computed outlines and facets', 'Round 2 geometry'].map(t => `<div style="width:480px">${t}</div>`).join('')}</div>
       <div style="display:flex;height:${h}px">${[svg(bb, false), svg(bb), flat(geo, bb)].map(s => `<div style="width:480px">${s}</div>`).join('')}</div>`, 1440, h + 44)
  }
  const mounted = s => support && (s.bb[0] + s.bb[2]) / 2 > support.bb[0] && (s.bb[0] + s.bb[2]) / 2 < support.bb[2] &&
    (s.bb[1] + s.bb[3]) / 2 > support.bb[1] && (s.bb[1] + s.bb[3]) / 2 < support.bb[3]
  const wallHolds = geo.shapes.filter(s => s.kind === 'hold' && !s.id.includes(':knob') && !mounted(s)).sort((a, b) => a.bb[1] - b.bb[1])
  const rows = wallHolds.map((s, i) => {
    const bb = bounds([s]), cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, r = Math.max(bb[2] - bb[0], bb[3] - bb[1]) / 2
    const square = [cx - r, cy - r, cx + r, cy + r]
    return `<div style="display:flex;height:240px;border-top:1px solid #555"><div style="width:60px;padding-top:10px">${i + 1}</div>
      ${[svg(square, false), svg(square), flat(geo, square)].map(v => `<div style="width:240px">${v}</div>`).join('')}</div>`
  })
  await shot('wall-hold-audit.png', `<div style="height:44px;padding-left:60px">Photograph　　　　　 Overlay　　　　　 Geometry</div>${rows.join('')}`, 780, 44 + rows.length * 241)
  const beforeFile = 'out-codex/after/geo-output.json'
  if (fs.existsSync(beforeFile)) {
    const before = JSON.parse(fs.readFileSync(beforeFile, 'utf8'))
    const h = Math.round(600 * (volBox[3] - volBox[1]) / (volBox[2] - volBox[0]))
    await shot('compare-volume-details.png',
      `<div style="height:44px;display:flex"><div style="width:600px">Round 1</div><div>Round 2</div></div>
       <div style="height:${h}px;display:flex"><div style="width:600px">${flat(before, volBox)}</div><div style="width:600px">${flat(geo, volBox)}</div></div>`, 1200, h + 44)
  }
  const beforeCard = 'out-codex/share-yellow-charcoal-9x16.png', afterCard = path.join(input, 'share-yellow-charcoal-9x16.png')
  if (fs.existsSync(beforeCard) && fs.existsSync(afterCard)) {
    const cards = [beforeCard, afterCard].map(f => `<img width="540" height="960" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`)
    await shot('compare-before-after.png',
      `<div style="height:44px;display:flex"><div style="width:540px">Round 1 · 3b2afd2</div><div>Round 2</div></div><div style="display:flex">${cards.join('')}</div>`, 1080, 1004)
    for (const bg of ['charcoal', 'paper']) fs.copyFileSync(path.join(input, `share-yellow-${bg}-9x16.png`), path.join(output, `share-yellow-${bg}-9x16.png`))
  }
} finally {
  await browser.close()
}
