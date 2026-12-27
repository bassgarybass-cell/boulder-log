// Concept renderer: real scene data -> HTML/SVG -> PNG via headless Chrome
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const DIR = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.resolve(DIR, '../artifacts/concept-v2')
fs.mkdirSync(OUT, { recursive: true })
const S = JSON.parse(fs.readFileSync(path.join(DIR, 'data/scene.json')))
const b64 = (f) => 'data:image/' + (f.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(DIR, 'data', f)).toString('base64')

// ---------- palette ----------
const Y = { base: '#F3B71B', light: '#F8C93A', mid: '#E3A314', dark: '#C9870B', ink: '#5A3D00' }
const THEMES = {
  light: { bg: '#EEEBE4', ink: '#1B1C1E', sub: 'rgba(27,28,30,.56)', faint: 'rgba(27,28,30,.30)', hair: 'rgba(27,28,30,.16)', bolt: 'rgba(27,28,30,.30)', bolt2: 'rgba(27,28,30,.18)', vol: '#E3DFD6', holdStroke: '#1B1C1E' },
  dark: { bg: '#16181B', ink: '#EEEBE4', sub: 'rgba(238,235,228,.56)', faint: 'rgba(238,235,228,.30)', hair: 'rgba(238,235,228,.13)', bolt: 'rgba(238,235,228,.30)', bolt2: 'rgba(238,235,228,.17)', vol: '#1E2125', holdStroke: '#16181B' },
}

// ---------- geometry helpers ----------
const f1 = (n) => Math.round(n * 10) / 10
function smoothPath(pts) { // closed Catmull-Rom -> cubic bezier
  const n = pts.length; let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += `C${f1(c1[0])},${f1(c1[1])} ${f1(c2[0])},${f1(c2[1])} ${f1(p2[0])},${f1(p2[1])}`
  }
  return d + 'Z'
}
function roundedPoly(pts, r) { // straight edges with small rounded corners
  const n = pts.length; let d = ''
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n]
    const v0 = [p0[0] - p1[0], p0[1] - p1[1]], v2 = [p2[0] - p1[0], p2[1] - p1[1]]
    const l0 = Math.hypot(...v0), l2 = Math.hypot(...v2), rr = Math.min(r, l0 / 3, l2 / 3)
    const a = [p1[0] + v0[0] / l0 * rr, p1[1] + v0[1] / l0 * rr], b = [p1[0] + v2[0] / l2 * rr, p1[1] + v2[1] / l2 * rr]
    d += (i ? 'L' : 'M') + `${f1(a[0])},${f1(a[1])}Q${f1(p1[0])},${f1(p1[1])} ${f1(b[0])},${f1(b[1])}`
  }
  return d + 'Z'
}
const poly = (pts) => 'M' + pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join('L') + 'Z'
const line = (pts) => 'M' + pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join('L')
const bbox = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }

// ================= E series: real photo cutouts on designed backgrounds =================
const OUTE = path.resolve(DIR, '../artifacts/concept-v2'); fs.mkdirSync(OUTE, { recursive: true })
const META = JSON.parse(fs.readFileSync(path.join(DIR, 'data/e_meta.json')))
const route = S.route
{ const keep = []; for (const b of S.bolts.sort((a, c) => a[2] - c[2])) if (!keep.some((k) => Math.hypot(k[0] - b[0], k[1] - b[1]) < 16)) keep.push(b); S.bolts = keep }
const ROUTE_IMG = b64('e_route.png'), TRI_IMG = b64('e_tri.png')
const DK = { ink: '#EEEBE4', sub: 'rgba(238,235,228,.56)', rule: 'rgba(238,235,228,.24)' }
const LT = { ink: '#1B1C1E', sub: 'rgba(27,28,30,.58)', rule: 'rgba(27,28,30,.24)' }
const V = {
  E1: { name: 'charcoal-bolts', label: '炭黑 + 螺母孔', bg: '#16181B', ...DK, bolts: 'rgba(238,235,228,.20)', triB: 0.62, triLine: 'rgba(238,235,228,.30)', sh: [0, 0, 0, .55] },
  E2: { name: 'paper-bolts', label: '纸白 + 螺母孔', bg: '#EEEBE4', ...LT, bolts: 'rgba(27,28,30,.22)', triB: 1.0, triLine: 'rgba(27,28,30,.30)', sh: [40, 30, 15, .30] },
  E3: { name: 'concrete-grey', label: '混凝土灰', bg: '#85888B', ...LT, sub: 'rgba(20,21,23,.62)', rule: 'rgba(20,21,23,.26)', triB: 0.80, triLine: 'rgba(20,21,23,.42)', sh: [10, 12, 16, .45] },
  E4: { name: 'deep-indigo', label: '深靛蓝（黄的互补）', bg: '#1A1F33', ...DK, bolts: null, triB: 0.66, triLine: 'rgba(225,230,245,.30)', sh: [4, 6, 18, .60] },
  E5: { name: 'studio-seamless', label: '影棚无缝纸 + 接触阴影', bg: '#E7E3DC', grad: true, ...LT, triB: 0.98, triLine: 'rgba(27,28,30,.26)', sh: [55, 42, 25, .34], contact: true },
  E6: { name: 'clean-wall', label: '干净墙面 + 墙板线', bg: '#CDD0D2', ...LT, bolts: 'rgba(27,28,30,.30)', seams: 'rgba(27,28,30,.20)', vols: 'rgba(27,28,30,.24)', volFill: 'rgba(255,255,255,.22)', triB: 0.92, triLine: 'rgba(27,28,30,.36)', sh: [20, 24, 30, .34] },
}
function shadowFilter(id, v) {
  const [r, g, b, o] = v.sh, c = `rgb(${r},${g},${b})`
  if (v.contact) return `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="16" result="b1"/><feOffset in="b1" dx="9" dy="20" result="o1"/>
    <feFlood flood-color="${c}" flood-opacity="${o * 1.25}"/><feComposite in2="o1" operator="in" result="s1"/>
    <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="b2"/><feOffset in="b2" dx="1.5" dy="3" result="o2"/>
    <feFlood flood-color="${c}" flood-opacity="${Math.min(o * 1.7, .7)}"/><feComposite in2="o2" operator="in" result="s2"/>
    <feMerge><feMergeNode in="s1"/><feMergeNode in="s2"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
  return `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="5" result="b1"/><feOffset in="b1" dx="3" dy="7" result="o1"/>
    <feFlood flood-color="${c}" flood-opacity="${o}"/><feComposite in2="o1" operator="in" result="s1"/>
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="b2"/><feOffset in="b2" dx="0.6" dy="1.6" result="o2"/>
    <feFlood flood-color="${c}" flood-opacity="${o * 0.8}"/><feComposite in2="o2" operator="in" result="s2"/>
    <feMerge><feMergeNode in="s1"/><feMergeNode in="s2"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
}
function tape(x, y, w, h, rot, fill, text, txtFill, fs = 24) {
  const t = 4.5, n = Math.round(h / 7)
  let pts = [[0, 0], [w, 0]]
  for (let i = 1; i <= n; i++) pts.push([w + (i % 2 ? t : 0), (h * i) / n])
  pts.push([0, h]); for (let i = n - 1; i >= 1; i--) pts.push([(i % 2 ? -t : 0), (h * i) / n])
  return `<g transform="translate(${x},${y}) rotate(${rot}) translate(${-w / 2},${-h / 2})"><path d="${poly(pts)}" fill="${fill}"/>
    <text x="${w / 2}" y="${h / 2 + fs * 0.36}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${txtFill}" letter-spacing="0.06em" font-family="Noto Sans CJK SC">${text}</text></g>`
}
function card(key, fmt, withMarks = false) {
  const v = V[key], Wd = 1080, Ht = fmt === '9x16' ? 1920 : 1350, tall = fmt === '9x16', M = 72
  const top = tall ? 520 : 226, bottom = tall ? Ht - 168 : Ht - 120, availH = bottom - top
  const BB = [140, 345, 967, 1314], pad = tall ? 56 : 40
  const s = Math.min((Wd - 2 * 84) / (BB[2] - BB[0]), (availH - 2 * pad) / (BB[3] - BB[1]))
  const ix = Wd / 2 - ((BB[0] + BB[2]) / 2) * s, iy = top + availH / 2 - ((BB[1] + BB[3]) / 2) * s, iw = S.W * s, ih = S.H * s
  const g = `transform="translate(${ix},${iy}) scale(${s})"`, ns = 'vector-effect="non-scaling-stroke"'
  let defs = shadowFilter('sh', v) + shadowFilter('shT', { ...v, sh: [...v.sh.slice(0, 3), v.sh[3] * 0.7] }) +
    `<linearGradient id="fv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".08" stop-color="#fff"/><stop offset=".92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
     <linearGradient id="fh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".06" stop-color="#fff"/><stop offset=".94" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
     <mask id="mv" maskUnits="userSpaceOnUse"><rect x="0" y="${top}" width="${Wd}" height="${availH}" fill="url(#fv)"/></mask>
     <mask id="mh" maskUnits="userSpaceOnUse"><rect x="0" y="${top}" width="${Wd}" height="${availH}" fill="url(#fh)"/></mask>
     <filter id="triTone"><feComponentTransfer><feFuncR type="linear" slope="${v.triB}"/><feFuncG type="linear" slope="${v.triB}"/><feFuncB type="linear" slope="${v.triB}"/></feComponentTransfer></filter>
     <filter id="paperGrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .05 0"/></filter>
     <radialGradient id="studio" cx="50%" cy="46%" r="75%"><stop offset="0" stop-color="#F6F3EE"/><stop offset=".55" stop-color="#E9E5DE"/><stop offset="1" stop-color="#CFCAC1"/></radialGradient>
     <linearGradient id="sweep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".05"/><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".07"/></linearGradient>`
  let bg = v.grad ? `<rect width="${Wd}" height="${Ht}" fill="url(#studio)"/><rect width="${Wd}" height="${Ht}" fill="url(#sweep)"/>` : `<rect width="${Wd}" height="${Ht}" fill="${v.bg}"/>`
  if (key === 'E2' || key === 'E6' || key === 'E3') bg += `<rect width="${Wd}" height="${Ht}" filter="url(#paperGrain)"/>`
  let ctx = ''
  if (v.seams) {
    for (const sm of S.seams) ctx += `<path d="${line(sm.pts)}" fill="none" stroke="${v.seams}" stroke-width="${sm.k === 'floor' ? 1.8 : sm.k === 'arete' ? 1.4 : 1.1}" ${ns}/>`
    if (false) for (const gv of S.greyvols.slice(1)) ctx += `<path d="${roundedPoly(gv, 6)}" fill="${v.volFill}" stroke="${v.vols}" stroke-width="1.3" stroke-linejoin="round" ${ns}/>`
  }
  if (v.bolts) ctx += S.bolts.map((b) => `<circle cx="${b[0]}" cy="${b[1]}" r="${2.5 / s}" fill="${v.bolts}"/>`).join('')
  const triPath = roundedPoly(META.tri, 3)
  const art = `
    <g mask="url(#mv)"><g mask="url(#mh)"><g ${g}>${ctx}</g></g></g>
    <g filter="url(#shT)"><g filter="url(#triTone)"><image href="${TRI_IMG}" x="${ix}" y="${iy}" width="${iw}" height="${ih}"/></g></g>
    <g ${g}><path d="${triPath}" fill="none" stroke="${v.triLine}" stroke-width="1.4" stroke-linejoin="round" ${ns}/></g>
    <g filter="url(#sh)"><image href="${ROUTE_IMG}" x="${ix}" y="${iy}" width="${iw}" height="${ih}"/></g>`
  let marks = ''
  if (withMarks) { // manually placed by the user (optional feature) — demo positions
    const tx = (x) => ix + x * s, ty = (y) => iy + y * s
    const t = route.find((r) => r.c[1] < 400), bb = bbox(t.pts)
    const mx = tx((bb[0] + bb[2]) / 2), my = ty((bb[1] + bb[3]) / 2), r0 = (Math.max(bb[2] - bb[0], bb[3] - bb[1]) / 2) * s
    marks = `<circle cx="${mx}" cy="${my}" r="${r0 + 16}" fill="none" stroke="${v.ink}" stroke-width="2.4"/>
      <circle cx="${mx}" cy="${my}" r="${r0 + 25}" fill="none" stroke="${v.ink}" stroke-width="1.2"/>
      <text x="${mx + r0 + 38}" y="${my + 9}" font-size="26" font-weight="700" fill="${v.ink}" font-family="Noto Sans CJK SC">顶</text>`
    const lv = route.filter((r) => r.kind === 'volume').reduce((a, b) => (a.c[0] < b.c[0] ? a : b))
    const bl = lv.pts.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a))
    marks += tape(tx(bl[0]) - 22, ty(bl[1]) + 20, 64, 38, -4, v.ink, '起', v.bg === '#16181B' || v.ink === DK.ink ? v.bg : '#EEEBE4', 24)
  }
  const sw = `<span class="sw"></span>`
  const header = tall ? `
    <div class="over" style="top:${M + 8}px"><span>BOULDER LOG</span><span>2026.10.20</span></div>
    <div class="rule" style="top:${M + 58}px"></div>
    <div class="title" style="top:${M + 104}px">黄线</div>
    <div class="chip" style="top:${M + 140}px">在磨</div>
    <div class="spec" style="top:${M + 284}px">
      <div><label>等级</label><b class="num">V3</b></div>
      <div><label>墙角</label><b><span class="num">15°</span>&thinsp;仰角</b></div>
      <div><label>颜色</label><b>${sw}黄</b></div>
    </div>` : `
    <div class="title" style="top:${M - 10}px">黄线</div>
    <div class="meta" style="top:${M + 92}px">${sw}<span class="num" style="color:${v.ink};font-weight:700">V3</span><i>·</i><span class="num">15°</span>&thinsp;仰角<i>·</i><span class="num">2026.10.20</span></div>
    <div class="chip" style="top:${M + 8}px">在磨</div>`
  const dark = v.ink === DK.ink
  const footer = `<div class="rule" style="top:${Ht - (tall ? 124 : 96)}px"></div>
    <div class="foot" style="top:${Ht - (tall ? 92 : 70)}px"><span class="brand"><svg width="30" height="14" viewBox="-3 0 36 14"><path d="M0,0L30,0L33,3.5L30,7L33,10.5L30,14L0,14L-3,10.5L0,7L-3,3.5Z" fill="${dark ? Y.base : v.ink}"/></svg>BOULDER LOG</span><span>抱石日志</span></div>`
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${Wd}px;height:${Ht}px;background:${v.bg};color:${v.ink};font-family:'Noto Sans CJK SC','Geist',sans-serif;position:relative;overflow:hidden;-webkit-font-smoothing:antialiased}
  .num{font-family:'Geist',sans-serif;font-feature-settings:'tnum' 1,'ss01' 1;letter-spacing:-0.01em}
  .over{position:absolute;left:${M}px;right:${M}px;display:flex;justify-content:space-between;font:500 22px/1 'Geist Mono',monospace;letter-spacing:.18em;color:${v.sub}}
  .rule{position:absolute;left:${M}px;right:${M}px;height:0;border-top:1.5px solid ${v.rule}}
  .title{position:absolute;left:${M - 6}px;font-weight:700;font-size:${tall ? 132 : 88}px;line-height:1;letter-spacing:.02em}
  .meta{position:absolute;left:${M}px;font-size:30px;font-weight:500;color:${v.sub};display:flex;align-items:center}
  .meta i{font-style:normal;margin:0 16px;opacity:.7}
  .sw{display:inline-block;width:22px;height:22px;border-radius:50%;background:${Y.base};margin-right:14px;vertical-align:-2px;${dark ? '' : 'box-shadow:0 0 0 1.5px rgba(0,0,0,.12)'}}
  .chip{position:absolute;right:${M}px;font-size:${tall ? 32 : 28}px;font-weight:700;line-height:1;padding:${tall ? '16px 30px' : '14px 26px'};border:2.5px solid ${v.ink};border-radius:999px;letter-spacing:.08em}
  .spec{position:absolute;left:${M}px;right:${M}px;display:grid;grid-template-columns:1fr 1fr 1fr;border-top:1.5px solid ${v.rule};padding-top:22px}
  .spec div{display:flex;flex-direction:column;gap:14px}
  .spec label{font-size:22px;font-weight:500;color:${v.sub};letter-spacing:.12em}
  .spec b{font-size:44px;font-weight:700;line-height:1;display:flex;align-items:center}
  .foot{position:absolute;left:${M}px;right:${M}px;display:flex;justify-content:space-between;align-items:center;font:500 20px/1 'Geist Mono','Noto Sans CJK SC',monospace;letter-spacing:.2em;color:${v.sub}}
  .brand{display:flex;align-items:center;gap:16px}
  svg.art{position:absolute;left:0;top:0}
  </style></head><body>
  <svg class="art" width="${Wd}" height="${Ht}" viewBox="0 0 ${Wd} ${Ht}"><defs>${defs}</defs>${bg}${art}${marks}</svg>
  ${header}${footer}</body></html>`
  return { html, Wd, Ht }
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const args = (process.argv[2] ?? 'E1,E2,E3,E4,E5,E6:9x16').split(';')
for (const a of args) {
  const [keys, fmt, m] = a.split(':')
  for (const k of keys.split(',')) {
    const { html, Wd, Ht } = card(k, fmt, m === 'marks')
    const page = await browser.newPage({ viewport: { width: Wd, height: Ht } })
    await page.setContent(html, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
    const f = `${k}-${V[k].name}-${fmt}${m === 'marks' ? '-with-markers' : ''}.png`
    await page.screenshot({ path: path.join(OUTE, f) }); await page.close(); console.log(f)
  }
}
await browser.close()
