/** F-series vector rendering of a GeoRoute: art block (dot grid + flat tonal shapes) and the share card. */
import { COLOR_INFO, type ColorKey } from '../colors'
import type { Hold, Problem } from '../types'
import { STATUS_LABEL } from '../types'
import { fitAspect } from '../render'
import { fmtDate } from '../util'
import type { GeoRoute, GeoShape } from './types'

export type Bg = 'charcoal' | 'paper'
export interface Ramp { hi: string; base: string; mid: string; deep: string; edge: string; bolt: string }

/** hand-tuned single-hue ramps per gym colour (highlight / base / shade / deep) */
export const RAMPS: Record<ColorKey, Ramp> = {
  yellow: { hi: '#FFD54A', base: '#F7B925', mid: '#E29C14', deep: '#BB780B', edge: '#9A6107', bolt: '#3A2804' },
  orange: { hi: '#FFAE6B', base: '#F78A33', mid: '#DE6C1C', deep: '#B5510F', edge: '#8C3D09', bolt: '#361503' },
  red: { hi: '#FF8679', base: '#EE5245', mid: '#D2392D', deep: '#A8281F', edge: '#7E1C16', bolt: '#300806' },
  pink: { hi: '#FFA3CB', base: '#F273AA', mid: '#D9548E', deep: '#B13A70', edge: '#872A54', bolt: '#3A0B1E' },
  purple: { hi: '#CBA6FF', base: '#A57AF2', mid: '#875CD6', deep: '#6A44AF', edge: '#503286', bolt: '#1E0F38' },
  blue: { hi: '#86BDFF', base: '#5394F3', mid: '#3874D3', deep: '#2759AA', edge: '#1C4282', bolt: '#0A1833' },
  teal: { hi: '#7CE6D8', base: '#36C4B3', mid: '#20A394', deep: '#157E73', edge: '#0E5E56', bolt: '#04211E' },
  green: { hi: '#8AE596', base: '#4FC864', mid: '#35A54C', deep: '#257F39', edge: '#1A5F2A', bolt: '#08240E' },
  white: { hi: '#FFFFFF', base: '#ECEAE5', mid: '#D3D0C9', deep: '#B5B1A9', edge: '#8F8B83', bolt: '#3A3833' },
  black: { hi: '#62666E', base: '#41454C', mid: '#2F3238', deep: '#202226', edge: '#121315', bolt: '#000000' },
  grey: { hi: '#CDD1D8', base: '#AAAFB8', mid: '#8E939C', deep: '#71767F', edge: '#53575E', bolt: '#23252A' },
}
const GREY_D: Ramp = { hi: '#7A7E85', base: '#62666C', mid: '#51555A', deep: '#3F4247', edge: '#2C2E32', bolt: '#2A2C30' }
const GREY_L: Ramp = { hi: '#E3E1DC', base: '#CFCCC6', mid: '#B9B6B0', deep: '#9D9A94', edge: '#77746E', bolt: '#5E5B56' }

export interface Theme { bg: string; ink: string; sub: string; rule: string; dots: string; frame: string; shadow: [string, number]; grey: Ramp; dark: boolean }
export const THEMES: Record<Bg, Theme> = {
  charcoal: { bg: '#16181B', ink: '#EEEBE4', sub: 'rgba(238,235,228,.56)', rule: 'rgba(238,235,228,.24)', dots: 'rgba(238,235,228,.17)', frame: 'rgba(238,235,228,.30)', shadow: ['#000000', 0.42], grey: GREY_D, dark: true },
  paper: { bg: '#EEEBE4', ink: '#1B1C1E', sub: 'rgba(27,28,30,.58)', rule: 'rgba(27,28,30,.24)', dots: 'rgba(27,28,30,.21)', frame: 'rgba(27,28,30,.30)', shadow: ['#3A2E1C', 0.16], grey: GREY_L, dark: false },
}

const relLum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
/** light / bright route colours sit on charcoal (F1), dark ones (black, blue, purple, red) on paper (F2) */
export function autoBg(color?: ColorKey): Bg {
  if (!color) return 'charcoal'
  return relLum(COLOR_INFO[color].hex) < 0.25 ? 'paper' : 'charcoal'
}
export const rampOf = (color?: ColorKey) => RAMPS[color ?? 'white']

export const SANS = `-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif`
export const NUM = `'SF Pro Display', -apple-system, BlinkMacSystemFont, 'Geist', 'Helvetica Neue', 'PingFang SC', 'Noto Sans CJK SC', sans-serif`
export const MONO = `'SF Mono', ui-monospace, 'Geist Mono', Menlo, 'PingFang SC', 'Noto Sans CJK SC', monospace`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const r1 = (n: number) => (Math.round(n * 10) / 10).toString()

export interface Box { x: number; y: number; w: number; h: number }
export interface ArtOpts {
  box: Box
  bg: Bg
  color?: ColorKey
  holds?: Hold[]
  /** draw the optional manual 起 / 顶 markers (only if the user tagged them) */
  markers?: boolean
  /** draw the rectified image border as a hairline (wall edges) */
  frame?: boolean
  /** fade the dot grid at the top and bottom of the box */
  fade?: boolean
  /** extra margin factor around the route */
  margin?: number
  uid?: string
  structural?: boolean
  cutoutSupports?: 'photo' | 'lines'
}

/** crop rect (image px) around the route shapes matching the box aspect */
export function geoCrop(g: GeoRoute, aspect: number, margin = 0.16) {
  if (!g.shapes.length) return fitAspect(0, 0, g.w, g.h, g.w, g.h, aspect)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const s of g.shapes) { x0 = Math.min(x0, s.bb[0]); y0 = Math.min(y0, s.bb[1]); x1 = Math.max(x1, s.bb[2]); y1 = Math.max(y1, s.bb[3]) }
  const m = Math.max(x1 - x0, y1 - y0) * margin + Math.max(g.w, g.h) * 0.035
  return fitAspect(x0 - m, y0 - m, x1 + m, y1 + m, g.w, g.h, aspect)
}

function shapeSvg(s: GeoShape, ramp: Ramp, k: number, uid: string, i: number) {
  const id = `c${uid}${i}`
  const isHold = s.kind === 'hold' || s.structure?.method === 'curved' || s.structure?.method === 'soft'
  const tone = [ramp.hi, ramp.base, ramp.mid, ramp.deep]
  let o = `<clipPath id="${id}"><path d="${s.d}"/></clipPath><path d="${s.d}" fill="${ramp.base}"/><g clip-path="url(#${id})">`
  for (const r of s.regions) o += `<path d="${r.d}" fill="${tone[r.t]}"${isHold ? '' : ` stroke="${ramp.edge}" stroke-opacity=".32" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke"`}/>`
  o += '</g>'
  for (const [x, y, r] of s.bolts) o += `<circle cx="${x}" cy="${y}" r="${r1(Math.max(r * 1.05, 2.1 / k))}" fill="${ramp.bolt}"/>`
  o += `<path d="${s.d}" fill="none" stroke="${ramp.edge}" stroke-opacity="${isHold ? 0.55 : 0.7}" stroke-width="${isHold ? 1.1 : 1.3}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
  return o
}

/** markers: tape for 起 (start), double ring for 顶 (top) — card px */
function tape(x: number, y: number, w: number, h: number, rot: number, fill: string, text: string, txt: string, fs: number) {
  const t = 4.5, n = Math.max(2, Math.round(h / 7))
  const pts: number[][] = [[0, 0], [w, 0]]
  for (let i = 1; i <= n; i++) pts.push([w + (i % 2 ? t : 0), (h * i) / n])
  pts.push([0, h])
  for (let i = n - 1; i >= 1; i--) pts.push([i % 2 ? -t : 0, (h * i) / n])
  return `<g transform="translate(${r1(x)},${r1(y)}) rotate(${rot}) translate(${-w / 2},${-h / 2})"><path d="M${pts.map((p) => p.map(r1).join(',')).join('L')}Z" fill="${fill}"/><text x="${w / 2}" y="${r1(h / 2 + fs * 0.36)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${txt}" font-family="${SANS}">${esc(text)}</text></g>`
}

/** the art block: returns SVG markup (no <svg> wrapper) drawn into o.box */
export function artSvg(g: GeoRoute, o: ArtOpts) {
  const th = THEMES[o.bg]
  const ramp = rampOf(o.color)
  const uid = o.uid ?? 'a'
  const { box } = o
  const cr = o.structural ? { x: -g.w * .025, y: -g.h * .025, w: g.w * 1.05, h: g.h * 1.05 } : geoCrop(g, box.w / box.h, o.margin ?? 0.16)
  const k = Math.min(box.w / cr.w, box.h / cr.h)
  const tx = box.x + (box.w - cr.w * k) / 2 - cr.x * k, ty = box.y + (box.h - cr.h * k) / 2 - cr.y * k
  const ks = (Math.round(k * 10000) / 10000).toString()
  const T = `matrix(${ks} 0 0 ${ks} ${r1(tx)} ${r1(ty)})`
  let s = `<defs><clipPath id="box${uid}"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/></clipPath>`
  if (o.fade !== false) {
    s += `<linearGradient id="fv${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".08" stop-color="#fff"/><stop offset=".92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`
    s += `<mask id="mv${uid}" maskUnits="userSpaceOnUse"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="url(#fv${uid})"/></mask>`
  }
  s += `</defs><g clip-path="url(#box${uid})">`
  // ---- context layer: t-nut dot grid + wall edge hairline
  let ctx = ''
  if (g.dots.length && !o.structural) {
    const r = r1(2.3 / k)
    let c = ''
    for (let i = 0; i < g.dots.length; i += 2) {
      const x = g.dots[i], y = g.dots[i + 1]
      if (x < cr.x - 4 || x > cr.x + cr.w + 4 || y < cr.y - 4 || y > cr.y + cr.h + 4) continue
      c += `<circle cx="${x}" cy="${y}" r="${r}"/>`
    }
    ctx += `<g fill="${th.dots}">${c}</g>`
  }
  if (o.frame && !o.structural) ctx += `<rect x="0" y="0" width="${g.w}" height="${g.h}" fill="none" stroke="${th.frame}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
  if (o.structural && g.wall) {
    for (const l of g.wall.lines) ctx += `<path d="M${l.a.map(r1).join(',')}L${l.b.map(r1).join(',')}" fill="none" stroke="${th.ink}" stroke-opacity="${l.kind === 'floor' ? '.48' : '.32'}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
    const structures = [...g.wall.volumes, ...g.shapes.filter(v => v.kind === 'support' && !v.routeColor && (!g.cutout || o.cutoutSupports === 'lines'))]
    for (const v of structures) {
      ctx += `<path d="${v.d}" fill="${th.ink}" fill-opacity=".025" stroke="${th.ink}" stroke-opacity=".45" stroke-width="1.3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
      if (!['curved', 'soft'].includes(v.structure?.method ?? '')) for (const r of v.regions) ctx += `<path d="${r.d}" fill="none" stroke="${th.ink}" stroke-opacity=".2" stroke-width=".8" vector-effect="non-scaling-stroke"/>`
    }
  }
  if (ctx) s += `<g${o.fade !== false ? ` mask="url(#mv${uid})"` : ''}><g transform="${T}">${ctx}</g></g>`
  // ---- route layer
  s += `<g transform="${T}">`
  const [sc, so] = th.shadow
  const routeShapes = o.structural ? g.shapes.filter(x => x.kind !== 'support' || x.routeColor) : g.shapes
  if (g.cutout) {
    const layers = g.cutout.layers.filter(x => o.cutoutSupports !== 'lines' || x.kind !== 'support' || x.routeColor)
    const effect = `${uid}-cutout-edge`
    // Both effects use SourceAlpha, never the old vector silhouette.
    s += `<defs><filter id="${effect}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="${r1(2 / k)}" result="blur"/><feOffset in="blur" dx="${r1(1 / k)}" dy="${r1(3 / k)}" result="offset"/><feFlood flood-color="#000" flood-opacity=".25"/><feComposite in2="offset" operator="in" result="shadow"/><feMorphology in="SourceAlpha" operator="dilate" radius="${r1(.65 / k)}" result="dilated"/><feComposite in="dilated" in2="SourceAlpha" operator="out" result="rim"/><feFlood flood-color="#eee9dd" flood-opacity=".30"/><feComposite in2="rim" operator="in" result="outline"/><feMerge><feMergeNode in="shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
    for (const layer of layers) s += `<image data-cutout-id="${esc(layer.id)}" x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${layer.h}" filter="url(#${effect})" href="${layer.png}"/>`
    if (!o.structural && o.cutoutSupports === 'lines') for (const support of g.shapes.filter(x => x.kind === 'support' && !x.routeColor)) {
      s += `<path d="${support.d}" fill="none" stroke="${th.ink}" stroke-opacity=".4" stroke-width="1.3" vector-effect="non-scaling-stroke"/>`
      for (const r of support.regions) s += `<path d="${r.d}" fill="none" stroke="${th.ink}" stroke-opacity=".18" stroke-width=".8" vector-effect="non-scaling-stroke"/>`
    }
  } else {
    if (!o.structural) s += `<g fill="${sc}" fill-opacity="${so}" transform="translate(${r1(5 / k)},${r1(9 / k)})">${routeShapes.map((x) => `<path d="${x.d}"/>`).join('')}</g>`
    routeShapes.forEach((x, i) => {
      const rp = x.kind === 'support' && !x.routeColor ? th.grey : ramp
      s += shapeSvg(x, rp, k, uid, i)
    })
  }
  s += '</g>'
  // ---- optional manual markers (F1 style, single ink colour)
  if (o.markers && o.holds) {
    const byId = new Map(g.shapes.map((x) => [x.id, x]))
    for (const h of o.holds) {
      if (h.role !== 'start' && h.role !== 'top') continue
      const sh = byId.get(h.id)
      if (!sh) continue
      const [bx0, by0, bx1, by1] = sh.bb.map((v, i) => (i % 2 ? v * k + ty : v * k + tx))
      const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2
      if (h.role === 'top') {
        const R = Math.max(bx1 - bx0, by1 - by0) / 2
        const right = cx + R + 70 < box.x + box.w
        s += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(R + 14)}" fill="none" stroke="${th.ink}" stroke-width="2.4"/><circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(R + 23)}" fill="none" stroke="${th.ink}" stroke-width="1.2"/>`
        s += `<text x="${r1(right ? cx + R + 34 : cx - R - 34)}" y="${r1(cy + 9)}" text-anchor="${right ? 'start' : 'end'}" font-size="26" font-weight="700" fill="${th.ink}" font-family="${SANS}">顶</text>`
      } else {
        const below = by1 + 46 < box.y + box.h
        s += tape(cx, below ? by1 + 28 : by0 - 28, 64, 38, -4, th.ink, '起', th.bg, 24)
      }
    }
  }
  s += '</g>'
  return s
}

export type ShareFormat = '4:5' | '9:16'

let _mctx: CanvasRenderingContext2D | null = null
function measure(text: string, font: string) {
  if (typeof document === 'undefined') return text.length * parseFloat(font.split(' ')[1]) * 0.98
  if (!_mctx) _mctx = document.createElement('canvas').getContext('2d')!
  _mctx.font = font
  return _mctx.measureText(text).width
}

function angleParts(a: number): [string, string] {
  if (a > 0) return [`${a}°`, '仰角']
  if (a < 0) return [`${Math.abs(a)}°`, '斜板']
  return ['0°', '垂直']
}

/** full F1/F2 share card as a standalone SVG string */
export function cardSvg(p: Problem, g: GeoRoute, fmt: ShareFormat, bg: Bg, opt: { frame?: boolean; structural?: boolean; cutoutSupports?: 'photo' | 'lines' } = {}) {
  const th = THEMES[bg]
  const W = 1080, H = fmt === '9:16' ? 1920 : 1350
  const tall = fmt === '9:16'
  const M = tall ? 72 : 64
  const L = tall
    ? { over: 100, rule1: 130, titleFs: 132, titleBase: 292, chipTop: 212, spec: 356, art: [520, 1752], rule2: 1796, foot: 1846 }
    : { over: 82, rule1: 108, titleFs: 100, titleBase: 222, chipTop: 150, spec: 266, art: [400, 1236], rule2: 1262, foot: 1304 }
  const ci = p.color ? COLOR_INFO[p.color] : null
  const ramp = rampOf(p.color)
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${th.bg}"/>`
  // art first so the header always reads on top
  s += artSvg(g, { box: { x: 0, y: L.art[0], w: W, h: L.art[1] - L.art[0] }, bg, color: p.color, holds: p.holds, markers: true, frame: opt.frame, structural: opt.structural, cutoutSupports: opt.cutoutSupports, fade: !opt.structural, uid: 'k' })
  // ---- header
  const right = [p.gym?.trim(), fmtDate(p.date)].filter(Boolean).join(' · ')
  s += `<text x="${M}" y="${L.over}" font-family="${MONO}" font-size="22" font-weight="500" letter-spacing="3.9" fill="${th.sub}">BOULDER LOG</text>`
  s += `<text x="${W - M}" y="${L.over}" text-anchor="end" font-family="${MONO}" font-size="22" font-weight="500" letter-spacing="3.2" fill="${th.sub}">${esc(right)}</text>`
  s += `<line x1="${M}" x2="${W - M}" y1="${L.rule1}" y2="${L.rule1}" stroke="${th.rule}" stroke-width="1.5"/>`
  // status chip
  const st = STATUS_LABEL[p.status]
  const chipFs = tall ? 32 : 28
  const chipW = measure(st, `700 ${chipFs}px ${SANS}`) + chipFs * 0.08 * st.length + 60
  const chipH = chipFs + 34
  const sent = p.status === 'sent'
  s += `<rect x="${r1(W - M - chipW)}" y="${L.chipTop}" width="${r1(chipW)}" height="${chipH}" rx="${chipH / 2}" fill="${sent ? th.ink : 'none'}" stroke="${th.ink}" stroke-width="2.5"/>`
  s += `<text x="${r1(W - M - chipW / 2)}" y="${r1(L.chipTop + chipH / 2 + chipFs * 0.36)}" text-anchor="middle" font-family="${SANS}" font-size="${chipFs}" font-weight="700" letter-spacing="${r1(chipFs * 0.08)}" fill="${sent ? th.bg : th.ink}">${esc(st)}</text>`
  // title: shrink, then ellipsize
  let title = (p.name || (ci ? `${ci.zh}线` : '未命名线路')).trim()
  const maxW = W - M * 2 - chipW - 28
  let fs = L.titleFs
  const tw = (t: string, f: number) => measure(t, `700 ${f}px ${SANS}`) + t.length * f * 0.02
  while (fs > L.titleFs * 0.55 && tw(title, fs) > maxW) fs -= 4
  if (tw(title, fs) > maxW) { while (title.length > 1 && tw(title + '…', fs) > maxW) title = title.slice(0, -1); title += '…' }
  s += `<text x="${M - 4}" y="${L.titleBase - (L.titleFs - fs) * 0.42}" font-family="${SANS}" font-size="${fs}" font-weight="700" letter-spacing="${r1(fs * 0.02)}" fill="${th.ink}">${esc(title)}</text>`
  // spec row
  s += `<line x1="${M}" x2="${W - M}" y1="${L.spec}" y2="${L.spec}" stroke="${th.rule}" stroke-width="1.5"/>`
  const [an, aw] = angleParts(p.angle)
  const cols: { label: string; val: string }[] = []
  const vFs = tall ? 44 : 40
  const lab = L.spec + (tall ? 41 : 38), val = L.spec + (tall ? 96 : 88)
  cols.push({ label: '等级', val: `<tspan font-family="${NUM}">${esc(p.grade || '—')}</tspan>` })
  cols.push({ label: '墙角', val: `<tspan font-family="${NUM}">${an}</tspan><tspan dx="6">${aw}</tspan>` })
  if (ci) cols.push({ label: '颜色', val: `<tspan dx="36">${ci.zh}</tspan>` })
  if (p.attempts > 0) cols.push({ label: '尝试', val: `<tspan font-family="${NUM}">${p.attempts}</tspan><tspan dx="6">次</tspan>` })
  const cw = (W - M * 2) / Math.max(3, cols.length)
  cols.forEach((c, i) => {
    const x = M + cw * i
    s += `<text x="${r1(x)}" y="${lab}" font-family="${SANS}" font-size="22" font-weight="500" letter-spacing="2.6" fill="${th.sub}">${c.label}</text>`
    s += `<text x="${r1(x)}" y="${val}" font-family="${SANS}" font-size="${vFs}" font-weight="700" fill="${th.ink}">${c.val}</text>`
    if (c.label === '颜色') s += `<circle cx="${r1(x + 12)}" cy="${r1(val - vFs * 0.34)}" r="11" fill="${ramp.base}"${th.dark ? '' : ` stroke="rgba(0,0,0,.14)" stroke-width="1.5"`}/>`
  })
  // ---- footer
  s += `<line x1="${M}" x2="${W - M}" y1="${L.rule2}" y2="${L.rule2}" stroke="${th.rule}" stroke-width="1.5"/>`
  s += `<g transform="translate(${M + 3},${L.foot - 16})"><path d="M0,0L30,0L33,3.5L30,7L33,10.5L30,14L0,14L-3,10.5L0,7L-3,3.5Z" fill="${th.dark ? ramp.base : th.ink}"/></g>`
  s += `<text x="${M + 50}" y="${L.foot - 2}" font-family="${MONO}" font-size="20" font-weight="500" letter-spacing="4" fill="${th.sub}">BOULDER LOG</text>`
  s += `<text x="${W - M}" y="${L.foot - 2}" text-anchor="end" font-family="${SANS}" font-size="20" font-weight="500" letter-spacing="4" fill="${th.sub}">抱石日志</text>`
  return s + '</svg>'
}

/** standalone art-only SVG (detail page, thumbnails) */
export function artOnlySvg(p: Problem, g: GeoRoute, w: number, h: number, bg: Bg, opt: { markers?: boolean; frame?: boolean; margin?: number; fade?: boolean; structural?: boolean; cutoutSupports?: 'photo' | 'lines' } = {}) {
  const th = THEMES[bg]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${th.bg}"/>` +
    artSvg(g, { box: { x: 0, y: 0, w, h }, bg, color: p.color, holds: p.holds, markers: opt.markers ?? true, frame: opt.frame, margin: opt.margin, fade: opt.fade ?? false, structural: opt.structural, cutoutSupports: opt.cutoutSupports, uid: 'd' }) + '</svg>'
}

/** rasterise an SVG string to a canvas */
export function svgToCanvas(svg: string, w: number, h: number): Promise<HTMLCanvasElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      c.getContext('2d')!.drawImage(img, 0, 0, w, h)
      URL.revokeObjectURL(url)
      res(c)
    }
    img.onerror = (e) => { URL.revokeObjectURL(url); rej(e) }
    img.src = url
  })
}
