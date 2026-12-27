// In-app selection editor mockup (direction C treatment) rendered from the real scene data
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const DIR = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.resolve(DIR, '../artifacts/concept-v1')
const S = JSON.parse(fs.readFileSync(path.join(DIR, 'data/scene.json')))
const b64 = (f) => 'data:image/' + (f.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(DIR, 'data', f)).toString('base64')
const f1 = (n) => Math.round(n * 10) / 10
function smoothPath(pts) { const n = pts.length; let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`
  for (let i = 0; i < n; i++) { const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)},${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)},${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])},${f1(p2[1])}` }
  return d + 'Z' }
const Yc = '#F3B71B'
const holds = S.route.filter((r) => r.kind === 'hold'), vols = S.route.filter((r) => r.kind === 'volume')
const top = S.route.find((r) => r.role === 'top')
const bb = (p) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]
const tb = bb(top.pts), tc = [(tb[0] + tb[2]) / 2, (tb[1] + tb[3]) / 2], tr = Math.max(tb[2] - tb[0], tb[3] - tb[1]) / 2
// screen in CSS px (393 x 852 @3x = 1179 x 2556)
const SW = 393, SH = 852
const crop = [100, 250, 1030, 1440] // image px shown in the editor viewport (zoomed in slightly)
const vpTop = 104, vpH = 476
const s = Math.max(SW / (crop[2] - crop[0]), vpH / (crop[3] - crop[1]))
const ix = -crop[0] * s, iy = vpTop + vpH / 2 - 830 * s
const ns = 'vector-effect="non-scaling-stroke"'
const holdMask = S.route.filter((r) => r.kind === 'hold').map((r) => `<path d="${smoothPath(r.pts)}" fill="#fff"/>`).join('')
const palette = [['黄', '#E2AE17', 9, true], ['绿', '#2F5E2C', 3], ['青', '#68B7B6', 2], ['黑', '#433D38', 2], ['蓝', '#0B4A86', 1], ['粉', '#FC4D7C', 1]]
const svg = `<svg width="${SW}" height="${SH}" viewBox="0 0 ${SW} ${SH}" style="position:absolute;left:0;top:0">
  <defs><mask id="hm" maskUnits="userSpaceOnUse"><g transform="translate(${ix},${iy}) scale(${s})">${holdMask}</g></mask>
  <clipPath id="vp"><rect x="0" y="${vpTop}" width="${SW}" height="${vpH}"/></clipPath></defs>
  <g clip-path="url(#vp)">
   <image href="${b64('photo_dim.jpg')}" x="${ix}" y="${iy}" width="${S.W * s}" height="${S.H * s}"/>
   <image href="${b64('photo.jpg')}" x="${ix}" y="${iy}" width="${S.W * s}" height="${S.H * s}" mask="url(#hm)"/>
   <g transform="translate(${ix},${iy}) scale(${s})">
    ${vols.map((v) => `<path d="${smoothPath(v.raw)}" fill="${Yc}" fill-opacity=".22" stroke="${Yc}" stroke-width="2" stroke-dasharray="0" stroke-linejoin="round" ${ns}/>`).join('')}
    ${holds.map((h) => `<path d="${smoothPath(h.pts)}" fill="none" stroke="#fff" stroke-width="1.6" ${ns}/>`).join('')}
   </g>
   <circle cx="${ix + tc[0] * s}" cy="${iy + tc[1] * s}" r="${tr * s + 7}" fill="none" stroke="#fff" stroke-width="1.6"/>
   <circle cx="${ix + tc[0] * s}" cy="${iy + tc[1] * s}" r="${tr * s + 11}" fill="none" stroke="#fff" stroke-width=".8"/>
   <text x="${ix + tc[0] * s + tr * s + 17}" y="${iy + tc[1] * s + 4.5}" font-size="12" font-weight="700" fill="#fff">顶</text>
   ${(() => { const lv = vols.reduce((a, b) => (a.c[0] < b.c[0] ? a : b)); const bl = lv.pts.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a)); const x = ix + bl[0] * s - 8, y = iy + bl[1] * s + 8
     return `<g transform="translate(${x},${y}) rotate(-4)"><path d="M-15,-9L15,-9L17,-6L15,-3L17,0L15,3L17,6L15,9L-15,9L-17,6L-15,3L-17,0L-15,-3L-17,-6Z" fill="#fff"/><text x="0" y="4.2" text-anchor="middle" font-size="12" font-weight="700" fill="#16181B">起</text></g>` })()}
  </g>
  <rect x="0" y="${vpTop}" width="${SW}" height="44" fill="url(#tg)"/>
</svg>`
const chip = ([n, c, k, on]) => `<div class="pc${on ? ' on' : ''}"><span class="dot" style="background:${c}"></span><span class="pn">${n}</span><span class="pk num">${k}</span></div>`
const screen = `
<div class="sb"><span class="num">9:41</span><span class="sbr"><i class="sig"><b></b><b></b><b></b><b></b></i><i class="bat"><b></b></i></span></div>
<div class="nav"><span class="back"><svg width="10" height="17" viewBox="0 0 10 17"><path d="M8.5 1.5L2 8.5l6.5 7" fill="none" stroke="#EEEBE4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="nt">选线</span><span class="step num">2 / 3</span></div>
${svg}

<div class="sheet">
  <div class="grab"></div>
  <div class="row1"><div><div class="h">黄 <span class="hs">· <span class="num">9</span> 个岩点 + <span class="num">2</span> 个造型</span></div></div>
    <div class="tog"><span>含造型</span><span class="sw on"><b></b></span></div></div>
  <div class="pal">${palette.map(chip).join('')}</div>
  <div class="seg"><span class="on">标起 / 顶</span><span>补点</span><span>删点</span><span>吸色</span></div>
  <div class="cta">下一步</div>
  <div class="home"></div>
</div>`
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:${SW + 2 * 22}px;height:${SH + 2 * 22}px;background:transparent;font-family:'Noto Sans CJK SC','Geist',sans-serif;-webkit-font-smoothing:antialiased}
.num{font-family:'Geist',sans-serif;font-feature-settings:'tnum' 1}
.frame{position:absolute;inset:0;border-radius:68px;background:#0c0d0f;box-shadow:inset 0 0 0 2px #2a2c30,inset 0 0 0 5px #0c0d0f,inset 0 0 0 6px #1d1f22}
.scr{position:absolute;left:22px;top:22px;width:${SW}px;height:${SH}px;border-radius:50px;overflow:hidden;background:#16181B;color:#EEEBE4}
.island{position:absolute;left:50%;top:11px;width:124px;height:36px;margin-left:-62px;background:#000;border-radius:20px;z-index:5}
.sb{position:absolute;top:0;left:0;right:0;height:54px;display:flex;justify-content:space-between;align-items:center;padding:6px 34px 0 46px;font-size:16px;font-weight:600;z-index:4}
.sbr{display:flex;gap:7px;align-items:center}
.sig{display:flex;gap:2px;align-items:flex-end;height:11px}.sig b{width:3px;background:#EEEBE4;border-radius:1px}.sig b:nth-child(1){height:4px}.sig b:nth-child(2){height:6px}.sig b:nth-child(3){height:8.5px}.sig b:nth-child(4){height:11px}
.bat{width:25px;height:12px;border:1.2px solid rgba(238,235,228,.45);border-radius:4px;padding:1.5px}.bat b{display:block;height:100%;width:78%;background:#EEEBE4;border-radius:2px}
.nav{position:absolute;top:54px;left:0;right:0;height:50px;display:flex;align-items:center;justify-content:center}
.back{position:absolute;left:20px;top:16px}
.nt{font-size:17px;font-weight:700;letter-spacing:.04em}
.step{position:absolute;right:20px;font-size:13px;color:rgba(238,235,228,.5);letter-spacing:.08em}
.zoom{position:absolute;right:14px;top:${vpTop + 12}px;font-size:11px;padding:4px 8px;border-radius:999px;background:rgba(22,24,27,.7);color:rgba(238,235,228,.75);letter-spacing:.04em}
.sheet{position:absolute;left:0;right:0;top:${vpTop + vpH - 16}px;bottom:0;background:#16181B;border-radius:22px 22px 0 0;padding:10px 20px 0}
.grab{width:36px;height:4px;border-radius:2px;background:rgba(238,235,228,.18);margin:0 auto 12px}
.row1{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}
.h{font-size:20px;font-weight:700}.hs{font-size:14px;font-weight:500;color:rgba(238,235,228,.56)}
.tog{display:flex;align-items:center;gap:8px;font-size:13px;color:rgba(238,235,228,.75)}
.sw{width:38px;height:22px;border-radius:11px;background:#3a3d42;position:relative}.sw.on{background:${Yc}}.sw b{position:absolute;top:2px;left:18px;width:18px;height:18px;border-radius:50%;background:#16181B}
.pal{display:flex;gap:8px;margin-bottom:14px}
.pc{flex:1;height:58px;border-radius:12px;background:#1F2226;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;position:relative}
.pc.on{background:#26292e;box-shadow:inset 0 0 0 1.5px ${Yc}}
.dot{width:16px;height:16px;border-radius:50%;box-shadow:0 0 0 1px rgba(255,255,255,.08)}
.pn{font-size:12px;font-weight:500;color:rgba(238,235,228,.8);line-height:1}
.pk{position:absolute;top:5px;right:7px;font-size:9.5px;color:rgba(238,235,228,.42)}
.seg{display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr;background:#1F2226;border-radius:11px;padding:3px;margin-bottom:14px}
.seg span{text-align:center;font-size:13px;font-weight:500;padding:8px 0;border-radius:8px;color:rgba(238,235,228,.62)}
.seg span.on{background:#33363b;color:#EEEBE4;font-weight:700}
.cta{height:50px;border-radius:14px;background:${Yc};color:#16181B;font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center;letter-spacing:.12em}
.home{position:absolute;bottom:8px;left:50%;width:134px;margin-left:-67px;height:5px;border-radius:3px;background:rgba(238,235,228,.85)}
</style></head><body><div class="frame"></div><div class="scr"><div class="island"></div>${screen}</div></body></html>`
fs.writeFileSync(path.join(DIR, 'out-app.html'), html)
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: SW + 44, height: SH + 44 }, deviceScaleFactor: 3 })
await page.setContent(html, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: path.join(OUT, 'D-app-editor-phone.png'), omitBackground: true })
await page.locator('.scr').screenshot({ path: path.join(OUT, 'D-app-editor-screen.png') })
await browser.close(); console.log('ok')
