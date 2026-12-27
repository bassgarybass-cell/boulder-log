import { chromium } from 'playwright'
import { browserOptions } from '../browser.mjs'
const b = await chromium.launch(browserOptions)
for (const f of process.argv.slice(2)) {
  const fs = await import('node:fs'); const svg = fs.readFileSync(f, 'utf8')
  const m = svg.match(/width="(\d+)" height="(\d+)"/)
  const p = await b.newPage({ viewport: { width: +m[1], height: +m[2] } })
  await p.setContent(`<html><body style="margin:0">${svg}</body></html>`)
  await p.screenshot({ path: f.replace(/\.svg$/, '.png') }); await p.close()
}
await b.close()
