// Concept renderer: real scene data -> HTML/SVG -> PNG via headless Chrome
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const DIR = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.resolve(DIR, '../artifacts/concept-v1')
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

{ const keep = []; for (const b of S.bolts.sort((a, c) => a[2] - c[2])) if (!keep.some((k) => Math.hypot(k[0] - b[0], k[1] - b[1]) < 16)) keep.push(b); S.bolts = keep }
const route = S.route, holds = route.filter((r) => r.kind === 'hold'), vols = route.filter((r) => r.kind === 'volume')
const topHold = route.find((r) => r.role === 'top')

// tape graphic (torn ends), drawn in card px
function tape(x, y, w, h, rot, fill, text, txtFill, fs = 24) {
  const t = 4.5, n = Math.round(h / 7)
  let pts = [[0, 0], [w, 0]]
  for (let i = 1; i <= n; i++) pts.push([w + (i % 2 ? t : 0), (h * i) / n])
  pts.push([0, h])
  for (let i = n - 1; i >= 1; i--) pts.push([(i % 2 ? -t : 0), (h * i) / n])
  return `<g transform="translate(${x},${y}) rotate(${rot}) translate(${-w / 2},${-h / 2})">
    <path d="${poly(pts)}" fill="${fill}"/>
    ${text ? `<text x="${w / 2}" y="${h / 2 + fs * 0.36}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${txtFill}" letter-spacing="0.06em" font-family="Noto Sans CJK SC, Geist">${text}</text>` : ''}
  </g>`
}

// ---------- topo (vector) ----------
function topo({ theme, crop, s, ox, oy, mode }) {
  const T = THEMES[theme] ?? THEMES.dark
  const [x0, y0, x1, y1] = crop
  const tx = (x) => ox + (x - x0) * s, ty = (y) => oy + (y - y0) * s
  const g = `transform="translate(${ox},${oy}) scale(${s}) translate(${-x0},${-y0})"`
  const ns = 'vector-effect="non-scaling-stroke"'
  const cw = (x1 - x0) * s, ch = (y1 - y0) * s
  let defs = `
   <clipPath id="crop"><rect x="${ox}" y="${oy}" width="${cw}" height="${ch}"/></clipPath>
   <linearGradient id="fv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".10" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient>
   <linearGradient id="fh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".07" stop-color="#fff"/><stop offset=".93" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
   <mask id="mv" maskUnits="userSpaceOnUse"><rect x="${ox}" y="${oy}" width="${cw}" height="${ch}" fill="url(#fv)"/></mask>
   <mask id="mh" maskUnits="userSpaceOnUse"><rect x="${ox}" y="${oy}" width="${cw}" height="${ch}" fill="url(#fh)"/></mask>
   <filter id="grain" x="0" y="0" width="100%" height="100%" filterUnits="objectBoundingBox">
     <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="7" result="n"/>
     <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.22  0 0 0 0 0  0 0 0 -0.55 0.36" result="a"/>
     <feComposite in="a" in2="SourceAlpha" operator="in" result="g"/>
     <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="g"/></feMerge>
   </filter>`
  // context layer
  let ctx = ''
  if (mode !== 'photo') {
    ctx += S.bolts.map((b) => `<circle cx="${b[0]}" cy="${b[1]}" r="${2.6 / s}" fill="${b[2] ? T.bolt2 : T.bolt}"/>`).join('')
    for (const sm of S.seams) {
      const w = sm.k === 'floor' ? 2 : sm.k === 'arete' ? 1.5 : 1.1
      const c = sm.k === 'seam' ? T.hair : T.faint
      ctx += `<path d="${line(sm.pts)}" fill="none" stroke="${c}" stroke-width="${w}" ${ns}/>`
    }
    for (const v of S.greyvols) ctx += `<path d="${roundedPoly(v, 6)}" fill="${T.vol}" stroke="${T.faint}" stroke-width="1.4" stroke-linejoin="round" ${ns}/>`
    for (const c of S.context.filter((c) => { const b = bbox(c.pts); return b[0] > 8 && b[2] < S.W - 8 })) ctx += `<path d="${smoothPath(c.pts)}" fill="${T.vol}" stroke="${T.faint}" stroke-width="1.4" ${ns}/>`
  }
  // route layer
  let rt = ''
  const stroke = mode === 'photo' ? 'none' : T.holdStroke
  const sw = theme === 'light' ? 2.2 : 2.6
  const tone = (l) => (l >= 165 ? Y.light : l >= 145 ? Y.base : l >= 120 ? Y.mid : Y.dark)
  for (const v of vols) {
    const F = v.frustum
    rt += `<path d="${roundedPoly(v.pts, 8)}" fill="${Y.base}"/>`
    F.sides.forEach((sd, k) => { rt += `<path d="${poly(sd)}" fill="${tone(F.L[k + 1])}" stroke="${tone(F.L[k + 1])}" stroke-width="0.6" ${ns}/>` })
    rt += `<path d="${poly(F.inner)}" fill="${tone(F.L[0])}"/>`
    const edges = F.inner.map((p, k) => `M${v.pts[k][0]},${v.pts[k][1]}L${p[0]},${p[1]}`).join('') + poly(F.inner)
    rt += `<path d="${edges}" fill="none" stroke="${Y.ink}" stroke-opacity=".38" stroke-width="1" stroke-linejoin="round" ${ns}/>`
  }
  for (const [x, y, r] of S.screws.slice(0, 4)) rt += `<circle cx="${x}" cy="${y}" r="${r}" fill="${Y.light}" stroke="${Y.ink}" stroke-opacity=".55" stroke-width="1.3" ${ns}/>`
  for (const [x, y, r] of S.screws.slice(4)) rt += `<circle cx="${x}" cy="${y}" r="${r}" fill="${theme === 'light' ? '#F4F1EA' : '#D9D5CC'}" stroke="${Y.ink}" stroke-opacity=".55" stroke-width="1.3" ${ns}/>`
  for (const v of vols) rt += `<path d="${roundedPoly(v.pts, 10)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" ${ns}/>`
  for (const h of holds) rt += `<path d="${smoothPath(h.pts)}" fill="${Y.base}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" ${ns}/>`
  // markers (card px)
  const [bx0, by0, bx1, by1] = bbox(topHold.pts)
  const cx = tx((bx0 + bx1) / 2), cy = ty((by0 + by1) / 2), r0 = (Math.max(bx1 - bx0, by1 - by0) / 2) * s
  const mk = mode === 'photo' ? '#FFFFFF' : T.ink
  let marks = `<circle cx="${cx}" cy="${cy}" r="${r0 + 14}" fill="none" stroke="${mk}" stroke-width="2.4"/>
    <circle cx="${cx}" cy="${cy}" r="${r0 + 23}" fill="none" stroke="${mk}" stroke-width="1.2"/>
    <text x="${cx + r0 + 36}" y="${cy + 9}" font-size="26" font-weight="700" fill="${mk}" font-family="Noto Sans CJK SC">顶</text>`
  // start tape: under the left volume's lowest-left edge
  const lv = vols.reduce((a, b) => (a.c[0] < b.c[0] ? a : b))
  const bl = lv.pts.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a)) // bottom-left vertex
  const tX = tx(bl[0]) - 20, tY = ty(bl[1]) + 14
  marks += tape(tX, tY, 64, 38, -4, mode === 'photo' ? '#FFFFFF' : T.ink, '起', mode === 'photo' ? '#16181B' : T.bg, 24)
  return { defs, body: `
   <g clip-path="url(#crop)"><g mask="url(#mv)"><g mask="url(#mh)"><g ${g}>${ctx}</g></g></g>
   ${mode === 'photo' ? '' : `<g ${g}><g filter="url(#grain)">${rt}</g></g>`}</g>
   ${marks}` }
}

// ---------- card ----------
const FONTS = `font-family: 'Noto Sans CJK SC', 'Geist', sans-serif;`
function card({ dir, fmt }) {
  const Wd = 1080, Ht = fmt === '9x16' ? 1920 : 1350
  const theme = dir === 'A' ? 'light' : 'dark'
  const T = THEMES[theme]
  const M = 72
  const tall = fmt === '9x16'
  // topo frame
  const crop = dir === 'C' ? (tall ? [60, 0, 1140, 0] : [40, 0, 1165, 0]) : tall ? [60, 150, 1140, 1478] : [70, 262, 1140, 1478]
  const top = tall ? 520 : 226, bottom = tall ? Ht - 168 : Ht - 120
  const availW = dir === 'C' ? Wd : Wd - 2 * M, availH = bottom - top
  if (dir === 'C') { const sc = availW / (crop[2] - crop[0]); const hh = availH / sc; const cy = tall ? 846 : 816; crop[1] = cy - hh / 2; crop[3] = cy + hh / 2 }
  const s = Math.min(availW / (crop[2] - crop[0]), availH / (crop[3] - crop[1]))
  const cw = (crop[2] - crop[0]) * s, ch = (crop[3] - crop[1]) * s
  const ox = (Wd - cw) / 2, oy = top + (availH - ch) / 2
  const tp = topo({ theme, crop, s, ox, oy, mode: dir === 'C' ? 'photo' : 'vector' })
  let photo = ''
  if (dir === 'C') {
    const iw = S.W * s, ih = S.H * s, ix = ox - crop[0] * s, iy = oy - crop[1] * s
    photo = `<clipPath id="pc"><rect x="${ox}" y="${oy}" width="${cw}" height="${ch}"/></clipPath>
      <g clip-path="url(#pc)"><image href="${b64('photo_bg.jpg')}" x="${ix}" y="${iy}" width="${iw}" height="${ih}"/>
      <image href="${b64('route_cut.png')}" x="${ix}" y="${iy}" width="${iw}" height="${ih}"/>
      <g transform="translate(${ix},${iy}) scale(${s})">${route.map((r) => `<path d="${r.kind === 'hold' ? smoothPath(r.pts) : smoothPath(r.raw)}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`).join('')}</g></g>`
  }
  const swatch = `<span class="sw"></span>`
  const header = tall ? `
    <div class="over" style="top:${M + 8}px"><span>BOULDER LOG</span><span>2026.10.20</span></div>
    <div class="rule" style="top:${M + 58}px"></div>
    <div class="title" style="top:${M + 104}px">黄线</div>
    <div class="chip" style="top:${M + 140}px">在磨</div>
    <div class="spec" style="top:${M + 284}px">
      <div><label>等级</label><b class="num">V3</b></div>
      <div><label>墙角</label><b><span class="num">15°</span>&thinsp;仰角</b></div>
      <div><label>颜色</label><b>${swatch}黄</b></div>
    </div>` : `
    <div class="title" style="top:${M - 10}px">黄线</div>
    <div class="meta" style="top:${M + 92}px">${swatch}<span class="num" style="color:${T.ink};font-weight:700">V3</span><i>·</i><span class="num">15°</span>&thinsp;仰角<i>·</i><span class="num">2026.10.20</span></div>
    <div class="chip" style="top:${M + 8}px">在磨</div>`
  const footer = `
    <div class="rule" style="top:${Ht - (tall ? 124 : 96)}px"></div>
    <div class="foot" style="top:${Ht - (tall ? 92 : 70)}px"><span class="brand"><svg width="30" height="14" viewBox="-3 0 36 14"><path d="M0,0L30,0L33,3.5L30,7L33,10.5L30,14L0,14L-3,10.5L0,7L-3,3.5Z" fill="${dir === 'A' ? T.ink : Y.base}"/></svg>BOULDER LOG</span><span>抱石日志</span></div>`
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${Wd}px;height:${Ht}px;background:${T.bg};color:${T.ink};${FONTS};position:relative;overflow:hidden;-webkit-font-smoothing:antialiased}
  .num{font-family:'Geist',sans-serif;font-feature-settings:'tnum' 1,'ss01' 1;letter-spacing:-0.01em}
  .over{position:absolute;left:${M}px;right:${M}px;display:flex;justify-content:space-between;font:500 22px/1 'Geist Mono',monospace;letter-spacing:.18em;color:${T.sub}}
  .rule{position:absolute;left:${M}px;right:${M}px;height:0;border-top:1.5px solid ${T.hair.replace(/[\d.]+\)$/, '.28)')}}
  .title{position:absolute;left:${M - 6}px;font-weight:700;font-size:${tall ? 132 : 88}px;line-height:1;letter-spacing:.02em}
  .meta{position:absolute;left:${M}px;font-size:30px;font-weight:500;color:${T.sub};display:flex;align-items:center;gap:0}
  .meta i{font-style:normal;margin:0 16px;opacity:.7}
  .sw{display:inline-block;width:22px;height:22px;border-radius:50%;background:${Y.base};margin-right:14px;vertical-align:-2px}
  .chip{position:absolute;right:${M}px;font-size:${tall ? 32 : 28}px;font-weight:700;line-height:1;padding:${tall ? '16px 30px' : '14px 26px'};border:2.5px solid ${T.ink};border-radius:999px;letter-spacing:.08em}
  .spec{position:absolute;left:${M}px;right:${M}px;display:grid;grid-template-columns:1fr 1fr 1fr;border-top:1.5px solid ${T.hair.replace(/[\d.]+\)$/, '.28)')};padding-top:22px}
  .spec div{display:flex;flex-direction:column;gap:14px}
  .spec label{font-size:22px;font-weight:500;color:${T.sub};letter-spacing:.12em}
  .spec b{font-size:44px;font-weight:700;line-height:1;display:flex;align-items:center}
  .foot{position:absolute;left:${M}px;right:${M}px;display:flex;justify-content:space-between;align-items:center;font:500 20px/1 'Geist Mono','Noto Sans CJK SC',monospace;letter-spacing:.2em;color:${T.sub}}
  .brand{display:flex;align-items:center;gap:16px}
  svg.topo{position:absolute;left:0;top:0}
  </style></head><body>
  <svg class="topo" width="${Wd}" height="${Ht}" viewBox="0 0 ${Wd} ${Ht}"><defs>${tp.defs}</defs>${photo}${tp.body}</svg>
  ${header}${footer}
  </body></html>`
  return { html, Wd, Ht }
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const jobs = (process.argv[2] ?? 'A,B,C').split(',').flatMap((d) => ['4x5', '9x16'].map((fmt) => ({ dir: d, fmt })))
for (const j of jobs) {
  const { html, Wd, Ht } = card(j)
  const page = await browser.newPage({ viewport: { width: Wd, height: Ht }, deviceScaleFactor: 1 })
  fs.writeFileSync(path.join(DIR, `out-${j.dir}-${j.fmt}.html`), html)
  await page.setContent(html, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
  const names = { A: 'A-light-topo', B: 'B-dark-topo', C: 'C-photo-hybrid' }
  await page.screenshot({ path: path.join(OUT, `${names[j.dir]}-${j.fmt}.png`) })
  await page.close()
}
await browser.close()
console.log('ok')
