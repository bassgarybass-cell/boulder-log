// Real screenshot import, volume-only selection, save and original-angle export.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { primeModelCache } from './model-cache.mjs'
const out = path.resolve(process.env.OUT ?? 'artifacts/structure')
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch(browserOptions)
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  page.on('pageerror', e => errors.push(e.message))
  await page.goto((process.env.BASE ?? 'http://localhost:4173') + '/#/')
  await primeModelCache(page)
  await page.setInputFiles('[data-testid=nav-file-input]', 'tests/fixtures/wc-render-3.png')
  await page.waitForSelector('[data-testid=skip-correction]')
  await page.click('[data-testid=skip-correction]')
  await page.waitForSelector('[data-color=green]')
  const size = await page.locator('[data-testid=zoompan] img').evaluate(i => [i.naturalWidth, i.naturalHeight])
  assert(size[0] > 0 && size[1] / size[0] < 1.2, 'phone UI was cropped from tall screenshot')
  await page.waitForFunction(() => window.__perf?.['sam.embed']?.length && window.__supportsDbg, null, { timeout: 180000 })
  const palette = await page.evaluate(() => window.__det.palette)
  const grey = palette.find(p => p.name === 'grey')
  assert.equal(grey.count, 0, 'fixture exercises a volume-only route')
  assert(grey.volumes >= 2)
  await page.click('[data-color=grey]')
  await page.waitForFunction(() => window.__holds.length > 0 && window.__holds.every(h => h.vol))
  await page.click('[data-testid=toggle-volumes]')
  await page.waitForFunction(() => window.__holds.length === 0)
  await page.click('[data-testid=toggle-volumes]')
  await page.waitForFunction(() => window.__holds.length > 0 && window.__holds.every(h => h.refined))
  await page.screenshot({ path: path.join(out, '01-volume-only.png') })
  await page.click('[data-testid=to-meta]')
  await page.click('[data-testid=save]')
  await page.waitForSelector('[data-testid=geo-view] svg')
  assert.equal(await page.locator('[data-view=structure]').textContent(), '原角度')
  await page.click('[data-view=structure]')
  await page.waitForSelector('[data-testid=geo-view] svg')
  await page.screenshot({ path: path.join(out, '02-original-angle.png') })
  await page.click('[data-testid=open-share]')
  await page.click('[data-style-btn=structure]')
  await page.click('[data-fmt="9:16"]')
  await page.waitForSelector('[data-testid=share-preview][data-style=structure][data-fmt-shown="9:16"]')
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-testid=share-preview][data-style=structure][data-fmt-shown="9:16"]')
    return img?.complete && img.naturalWidth === 1080 && img.naturalHeight === 1920
  })
  const preview = await page.evaluate(() => {
    const img = document.querySelector('[data-testid=share-preview]')
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
    canvas.getContext('2d').drawImage(img, 0, 0)
    return { w: img.naturalWidth, h: img.naturalHeight, data: canvas.toDataURL('image/png') }
  })
  assert.deepEqual([preview.w, preview.h], [1080, 1920])
  assert.deepEqual(errors, [])
  fs.writeFileSync(path.join(out, 'share-original-angle-9x16.png'), Buffer.from(preview.data.split(',')[1], 'base64'))
  await page.screenshot({ path: path.join(out, '03-share.png') })
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify({
    screenshotImported: true, volumeOnlySelected: true, volumeToggle: true,
    originalAngleLabel: true, export1080x1920: true, errors,
  }, null, 2))
  console.log('Structure UI: screenshot crop, volume-only toggle, original-angle view and export passed.')
} finally { await browser.close() }
