// Replay the real pixels and selections captured by e2e-yellow, without downloading SlimSAM.
// node tests/geo/replay.mjs [input-directory] [output-directory]
import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { browserOptions } from '../browser.mjs'

const input = path.resolve(process.argv[2] ?? 'out-codex/after')
const output = path.resolve(process.argv[3] ?? 'out-codex/replay')
const data = JSON.parse(fs.readFileSync(path.join(input, 'geo-input.json'), 'utf8'))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boulder-geo-'))
const browser = await chromium.launch(browserOptions)
try {
  fs.mkdirSync(output, { recursive: true })
  const page = await browser.newPage()
  const pixels = await page.evaluate(async ({ image, w, h }) => {
    const img = new Image()
    img.src = image
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, w, h)
    const bytes = ctx.getImageData(0, 0, w, h).data
    return new Promise(resolve => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.readAsDataURL(new Blob([bytes]))
    })
  }, { image: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(input, 'rectified-photo.jpg')).toString('base64'), w: data.w, h: data.h })
  fs.writeFileSync(path.join(tmp, 'photo.rgba'), Buffer.from(pixels, 'base64'))
  fs.writeFileSync(path.join(tmp, 'holds.json'), JSON.stringify(data.holds))
  fs.writeFileSync(path.join(tmp, 'supports.json'), JSON.stringify(data.supports))
  execFileSync('npx', ['tsx', 'tests/geo/geo-node.ts', path.join(tmp, 'photo.rgba'), String(data.w), String(data.h),
    path.join(tmp, 'holds.json'), path.join(tmp, 'supports.json'), path.join(output, 'replay')], { stdio: 'inherit' })
  for (const name of fs.readdirSync(output).filter(f => f.endsWith('.svg'))) {
    const svg = fs.readFileSync(path.join(output, name), 'utf8')
    const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/)
    await page.setViewportSize({ width: +w, height: +h })
    await page.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.screenshot({ path: path.join(output, name.replace('.svg', '.png')) })
  }
} finally {
  await browser.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}
