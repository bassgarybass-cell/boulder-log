// Deterministic contact sheets and review triptychs from real pipeline artifacts.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { browserOptions } from './browser.mjs'
const out = path.resolve(process.argv[2] ?? 'out-codex-3')
const batch = JSON.parse(fs.readFileSync(path.join(out, 'batch.json')))
const report = batch.report
const dataUrl = file => 'data:image/png;base64,' + fs.readFileSync(file).toString('base64')
const browser = await chromium.launch(browserOptions)
try {
  const page = await browser.newPage()
  const rows = report.map(r => ({ ...r,
    card: path.join(out, r.wall, r.color, 'share-charcoal-9x16.png'),
    structure: path.join(out, r.wall, r.color, fs.existsSync(path.join(out, r.wall, r.color, 'structure-original.png')) ? 'structure-original.png' : 'qa-overlay.png'),
    qa: path.join(out, r.wall, r.color, fs.existsSync(path.join(out, r.wall, r.color, 'qa-structure.png')) ? 'qa-structure.png' : 'qa-overlay.png'),
  }))
  for (const [filename, group, cols] of [
    ['overview.png', rows, 4],
    ...[...new Set(rows.map(r => r.wall))].map(wall => [wall + '/overview.png', rows.filter(r => r.wall === wall), 3]),
  ]) {
    await page.evaluate(({ count, cols, baseline, round }) => {
      const c = document.createElement('canvas'); window.sheet = c; c.width = 20 + cols * 440; c.height = 88 + Math.ceil(count / cols) * 370
      const ctx = c.getContext('2d'); ctx.fillStyle = '#26292d'; ctx.fillRect(0, 0, c.width, c.height)
      ctx.fillStyle = '#f3eee2'; ctx.font = 'bold 27px sans-serif'; ctx.fillText(baseline ? `ROUND ${round} · DETECTOR-ONLY BASELINE · BEFORE FIXES` : `ROUND ${round} · AUTOMATIC ROUTE / ORIGINAL-ANGLE STRUCTURE`, 20, 36)
      ctx.fillStyle = '#abb2bb'; ctx.font = '16px sans-serif'; ctx.fillText(baseline ? 'SAM disabled. Each pair: old share card · photo QA overlay. This baseline did not produce structural line-work.' : 'Each pair: charcoal share card · structural line view. All source pixels and route selections are automatic.', 20, 64)
    }, { count: group.length, cols, baseline: !batch.sam, round: process.env.ROUND ?? '3' })
    // Send one pair at a time: repeated full-resolution photos can otherwise
    // exceed Chromium's single-message memory limit on a large contact sheet.
    for (let i = 0; i < group.length; i++) {
      const r = group[i]
      await page.evaluate(async ({ r, i, cols }) => {
        const ctx = window.sheet.getContext('2d'), x = 20 + i % cols * 440, y = 90 + Math.floor(i / cols) * 370
        const draw = async (src, x, y, w, h) => { const img = new Image(); img.src = src; await img.decode(); const s = Math.min(w / img.width, h / img.height); ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s) }
        ctx.fillStyle = '#f3eee2'; ctx.font = 'bold 16px sans-serif'; ctx.fillText(`${r.wall} · ${r.color} · ${r.workerMs} ms`, x, y + 16)
        await draw(r.card, x, y + 28, 180, 320); await draw(r.structure, x + 185, y + 28, 240, 320)
      }, { r: { ...r, card: dataUrl(r.card), structure: dataUrl(r.structure) }, i, cols })
    }
    const png = await page.evaluate(() => window.sheet.toDataURL('image/png').split(',')[1])
    fs.writeFileSync(path.join(out, filename), Buffer.from(png, 'base64'))
  }
  for (const r of rows) {
    const png = await page.evaluate(async r => {
      const c = document.createElement('canvas'); c.width = 1800; c.height = 1080
      const ctx = c.getContext('2d'); ctx.fillStyle = '#26292d'; ctx.fillRect(0, 0, c.width, c.height)
      ctx.fillStyle = '#f3eee2'; ctx.font = 'bold 28px sans-serif'; ctx.fillText(`${r.wall} / ${r.color}`, 24, 40)
      ctx.font = '18px sans-serif'; ctx.fillText('Photo overlay (route: yellow · context: cyan)', 24, 76); ctx.fillText('Charcoal share', 940, 76); ctx.fillText('Original-angle structure', 1360, 76)
      const draw = async (src, x, y, w, h) => { const img = new Image(); img.src = src; await img.decode(); const s = Math.min(w / img.width, h / img.height); ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s) }
      await draw(r.qa, 20, 95, 900, 960); await draw(r.card, 940, 95, 405, 960); await draw(r.structure, 1360, 95, 420, 960)
      return c.toDataURL('image/png').split(',')[1]
    }, { ...r, card: dataUrl(r.card), structure: dataUrl(r.structure), qa: dataUrl(r.qa) })
    fs.writeFileSync(path.join(out, r.wall, r.color, 'audit.png'), Buffer.from(png, 'base64'))
  }
  console.log(`Wrote overview, wall sheets and ${rows.length} review triptychs to ${out}`)
} finally { await browser.close() }
