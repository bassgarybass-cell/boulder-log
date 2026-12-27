// F-series cards: vector art SVG (from gen_f.py) + same header/footer typography system as A/B/C/E
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const DIR = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.resolve(DIR, '../artifacts/concept-v3'); fs.mkdirSync(OUT, { recursive: true })
const YB = '#F7B925'
const DK = { ink: '#EEEBE4', sub: 'rgba(238,235,228,.56)', rule: 'rgba(238,235,228,.24)' }
const LT = { ink: '#1B1C1E', sub: 'rgba(27,28,30,.58)', rule: 'rgba(27,28,30,.24)' }
const TH = { F1: { bg: '#16181B', ...DK }, F2: { bg: '#EEEBE4', ...LT }, F3: { bg: '#E9E5DE', ...LT }, F4: { bg: '#EEEBE4', ...LT } }
function tape(x, y, w, h, rot, fill, text, txtFill, fs = 24) {
  const t = 4.5, n = Math.round(h / 7); let pts = [[0, 0], [w, 0]]
  for (let i = 1; i <= n; i++) pts.push([w + (i % 2 ? t : 0), (h * i) / n])
  pts.push([0, h]); for (let i = n - 1; i >= 1; i--) pts.push([(i % 2 ? -t : 0), (h * i) / n])
  return `<g transform="translate(${x},${y}) rotate(${rot}) translate(${-w / 2},${-h / 2})"><path d="M${pts.map((p) => p.join(',')).join('L')}Z" fill="${fill}"/>
    <text x="${w / 2}" y="${h / 2 + fs * 0.36}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${txtFill}" letter-spacing="0.06em" font-family="Noto Sans CJK SC">${text}</text></g>`
}
function card(key, svgFile, marks, modeLabel) {
  const v = TH[key], Wd = 1080, Ht = 1920, M = 72, dark = v.ink === DK.ink
  let svg = fs.readFileSync(path.join(DIR, 'data/f_svg', svgFile), 'utf8')
  if (marks) svg = svg.replace(/<\/svg>$/, marks(v) + '</svg>')
  const sw = `<span class="sw"></span>`
  const header = `
    <div class="over" style="top:${M + 8}px"><span>BOULDER LOG</span><span>${modeLabel ? modeLabel + '&ensp;·&ensp;' : ''}2026.10.20</span></div>
    <div class="rule" style="top:${M + 58}px"></div>
    <div class="title" style="top:${M + 104}px">黄线</div>
    <div class="chip" style="top:${M + 140}px">在磨</div>
    <div class="spec" style="top:${M + 284}px">
      <div><label>等级</label><b class="num">V3</b></div>
      <div><label>墙角</label><b><span class="num">15°</span>&thinsp;仰角</b></div>
      <div><label>颜色</label><b>${sw}黄</b></div>
    </div>`
  const footer = `<div class="rule" style="top:${Ht - 124}px"></div>
    <div class="foot" style="top:${Ht - 92}px"><span class="brand"><svg width="30" height="14" viewBox="-3 0 36 14"><path d="M0,0L30,0L33,3.5L30,7L33,10.5L30,14L0,14L-3,10.5L0,7L-3,3.5Z" fill="${dark ? YB : v.ink}"/></svg>BOULDER LOG</span><span>抱石日志</span></div>`
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${Wd}px;height:${Ht}px;background:${v.bg};color:${v.ink};font-family:'Noto Sans CJK SC','Geist',sans-serif;position:relative;overflow:hidden;-webkit-font-smoothing:antialiased}
  .num{font-family:'Geist',sans-serif;font-feature-settings:'tnum' 1,'ss01' 1;letter-spacing:-0.01em}
  .over{position:absolute;left:${M}px;right:${M}px;display:flex;justify-content:space-between;font:500 22px/1 'Geist Mono','Noto Sans CJK SC',monospace;letter-spacing:.18em;color:${v.sub}}
  .rule{position:absolute;left:${M}px;right:${M}px;height:0;border-top:1.5px solid ${v.rule}}
  .title{position:absolute;left:${M - 6}px;font-weight:700;font-size:132px;line-height:1;letter-spacing:.02em}
  .sw{display:inline-block;width:22px;height:22px;border-radius:50%;background:${YB};margin-right:14px;vertical-align:-2px;${dark ? '' : 'box-shadow:0 0 0 1.5px rgba(0,0,0,.12)'}}
  .chip{position:absolute;right:${M}px;font-size:32px;font-weight:700;line-height:1;padding:16px 30px;border:2.5px solid ${v.ink};border-radius:999px;letter-spacing:.08em}
  .spec{position:absolute;left:${M}px;right:${M}px;display:grid;grid-template-columns:1fr 1fr 1fr;border-top:1.5px solid ${v.rule};padding-top:22px}
  .spec div{display:flex;flex-direction:column;gap:14px}
  .spec label{font-size:22px;font-weight:500;color:${v.sub};letter-spacing:.12em}
  .spec b{font-size:44px;font-weight:700;line-height:1;display:flex;align-items:center}
  .foot{position:absolute;left:${M}px;right:${M}px;display:flex;justify-content:space-between;align-items:center;font:500 20px/1 'Geist Mono','Noto Sans CJK SC',monospace;letter-spacing:.2em;color:${v.sub}}
  .brand{display:flex;align-items:center;gap:16px}
  body>svg.art{position:absolute;left:0;top:0}
  </style></head><body>${svg.replace('<svg ', '<svg class="art" ')}${header}${footer}</body></html>`
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const jobs = JSON.parse(process.argv[2])
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.w || 1080, height: j.h || 1920 } })
  if (j.sticker) {
    await page.setContent(`<html><body style="margin:0;background:transparent">${fs.readFileSync(path.join(DIR, 'data/f_svg', j.svg), 'utf8')}</body></html>`)
    await page.screenshot({ path: path.join(OUT, j.out), omitBackground: true })
  } else {
    const marks = j.marks ? (v) => { const m = j.marks; return `<circle cx="${m.top[0]}" cy="${m.top[1]}" r="${m.top[2] + 16}" fill="none" stroke="${v.ink}" stroke-width="2.4"/><circle cx="${m.top[0]}" cy="${m.top[1]}" r="${m.top[2] + 25}" fill="none" stroke="${v.ink}" stroke-width="1.2"/><text x="${m.top[0] + m.top[2] + 38}" y="${m.top[1] + 9}" font-size="26" font-weight="700" fill="${v.ink}" font-family="Noto Sans CJK SC">顶</text>` + tape(m.start[0], m.start[1], 64, 38, -4, v.ink, '起', v.bg, 24) } : null
    await page.setContent(card(j.key, j.svg, marks, j.label), { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: path.join(OUT, j.out) })
  }
  await page.close(); console.log(j.out)
}
await browser.close()
