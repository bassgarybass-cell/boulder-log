import type { Hold, Pt, Role } from './types'
import { ROLE_COLOR, ROLE_TAG } from './types'

/** Smooth closed path through polygon points (quadratic curves through midpoints). */
export function holdD(h: Hold): string {
  if (h.kind === 'ellipse') {
    const { cx, cy, rx, ry } = h
    return `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${rx * 2},0a${rx},${ry} 0 1,0 ${-rx * 2},0Z`
  }
  const p = h.pts
  if (p.length < 3) return ''
  const mid = (a: Pt, b: Pt) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const m0 = mid(p[p.length - 1], p[0])
  let d = `M${m0[0].toFixed(1)},${m0[1].toFixed(1)}`
  for (let i = 0; i < p.length; i++) {
    const a = p[i], m = mid(a, p[(i + 1) % p.length])
    d += `Q${a[0].toFixed(1)},${a[1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)}`
  }
  return d + 'Z'
}

export function holdBBox(h: Hold) {
  if (h.kind === 'ellipse') return { x0: h.cx - h.rx, y0: h.cy - h.ry, x1: h.cx + h.rx, y1: h.cy + h.ry }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of h.pts) {
    if (x < x0) x0 = x
    if (y < y0) y0 = y
    if (x > x1) x1 = x
    if (y > y1) y1 = y
  }
  return { x0, y0, x1, y1 }
}

export function holdsBBox(holds: Hold[]) {
  if (!holds.length) return null
  const bs = holds.map(holdBBox)
  return {
    x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)),
  }
}

/** Stroke width in image pixels, relative to image size so it reads at any resolution. */
export const strokeFor = (imgW: number, imgH: number) => Math.max(2, Math.max(imgW, imgH) * 0.0032)

const srcW = (img: CanvasImageSource) =>
  img instanceof HTMLImageElement ? img.naturalWidth : (img as HTMLCanvasElement).width

export interface SceneOpts {
  dim?: number
  activeId?: string | null
  /** extra scale multiplier for stroke & labels (e.g. when cropping in) */
  ui?: number
  /** outline colour for plain route holds (route colour) */
  accent?: string
}

export const strokeColor = (h: Hold, accent?: string) => (h.role === 'route' ? accent ?? '#ffffff' : ROLE_COLOR[h.role])

/**
 * Draw photo + route overlay. ctx transform must already map image px -> canvas px.
 * src rect clip handled by caller.
 */
export function drawScene(ctx: CanvasRenderingContext2D, img: CanvasImageSource, imgW: number, imgH: number, holds: Hold[], o: SceneOpts = {}) {
  const dim = o.dim ?? 0.42
  const ui = o.ui ?? 1
  const sw = strokeFor(imgW, imgH) * ui
  ctx.drawImage(img, 0, 0, imgW, imgH)
  if (!holds.length) return
  const paths = holds.map((h) => new Path2D(holdD(h)))
  // light dim everywhere except holds
  ctx.save()
  const all = new Path2D()
  all.rect(-10, -10, imgW + 20, imgH + 20)
  paths.forEach((p) => all.addPath(p))
  ctx.fillStyle = `rgba(6,8,12,${dim})`
  ctx.fill(all, 'evenodd')
  ctx.restore()
  // lift: soft drop shadow under each hold, then redraw the hold pixels on top
  holds.forEach((_, i) => {
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = sw * 3
    ctx.shadowOffsetY = sw * 1.2
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.fill(paths[i])
    ctx.restore()
    ctx.save()
    ctx.clip(paths[i])
    const b = holdBBox(holds[i])
    const bx = Math.max(0, Math.floor(b.x0) - 2), by = Math.max(0, Math.floor(b.y0) - 2)
    const bw = Math.min(imgW - bx, Math.ceil(b.x1 - b.x0) + 4), bh = Math.min(imgH - by, Math.ceil(b.y1 - b.y0) + 4)
    const sx = srcW(img) / imgW
    if (bw > 0 && bh > 0) ctx.drawImage(img, bx * sx, by * sx, bw * sx, bh * sx, bx, by, bw, bh)
    ctx.restore()
  })
  // glowing outlines
  holds.forEach((h, i) => {
    const c = strokeColor(h, o.accent)
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.shadowColor = c
    ctx.shadowBlur = sw * 4
    ctx.strokeStyle = c
    ctx.lineWidth = sw * (h.id === o.activeId ? 1.6 : 1.15)
    ctx.stroke(paths[i])
    ctx.shadowBlur = 0
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = sw * 0.35
    ctx.stroke(paths[i])
    ctx.restore()
  })
  holds.forEach((h) => drawTag(ctx, h, sw, imgW, imgH))
}

function drawTag(ctx: CanvasRenderingContext2D, h: Hold, sw: number, imgW: number, imgH: number) {
  const t = ROLE_TAG[h.role]
  if (!t) return
  const b = holdBBox(h)
  const fs = sw * 5.2
  const pad = fs * 0.35
  ctx.save()
  ctx.font = `700 ${fs}px -apple-system, "PingFang SC", "Noto Sans SC", "Noto Sans CJK SC", sans-serif`
  const tw = ctx.measureText(t).width
  const w = tw + pad * 2, hgt = fs * 1.35
  const { x, y } = tagPos(b, w, hgt, sw, imgH, imgW)
  ctx.fillStyle = ROLE_COLOR[h.role]
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = sw * 2
  roundRect(ctx, x, y, w, hgt, hgt / 2)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = '#0b0d10'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(t, x + w / 2, y + hgt / 2 + fs * 0.04)
  ctx.restore()
}

/** Above the hold if there's room, else beside it (right, or left near the edge). */
export function tagPos(b: { x0: number; y0: number; x1: number; y1: number }, w: number, h: number, sw: number, imgH: number, imgW = Infinity) {
  let x = (b.x0 + b.x1) / 2 - w / 2
  let y = b.y0 - h - sw * 1.5
  if (y < 0) {
    y = Math.max(0, (b.y0 + b.y1) / 2 - h / 2)
    x = b.x1 + sw * 1.5
    if (x + w > imgW) x = b.x0 - w - sw * 1.5
  }
  if (y + h > imgH) y = imgH - h
  return { x, y }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Crop rect (image px) around the route with margin, matching aspect `a` (w/h) when possible. */
export function routeCrop(holds: Hold[], imgW: number, imgH: number, a: number, margin = 0.16) {
  const bb = holdsBBox(holds)
  if (!bb) return fitAspect(0, 0, imgW, imgH, imgW, imgH, a)
  const m = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * margin + Math.max(imgW, imgH) * 0.04
  return fitAspect(bb.x0 - m, bb.y0 - m, bb.x1 + m, bb.y1 + m, imgW, imgH, a)
}

export function fitAspect(x0: number, y0: number, x1: number, y1: number, W: number, H: number, a: number) {
  const bw = Math.min(W, x1 - x0), bh = Math.min(H, y1 - y0)
  let w = bw, h = bh
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  if (w / h < a) w = h * a
  else h = w / a
  if (h > H) { h = H; w = Math.min(W, Math.max(bw, h * a)) }
  if (w > W) { w = W; h = Math.min(H, Math.max(bh, w / a)) }
  // never crop tighter than a third of the wall: keeps context for friends
  const minW = W * 0.33
  if (w < minW) { w = minW; h = Math.min(H, w / a) }
  let x = cx - w / 2, y = cy - h / 2
  x = Math.max(0, Math.min(W - w, x))
  y = Math.max(0, Math.min(H - h, y))
  return { x, y, w, h }
}

/** Render full image + overlay into a new canvas of max size. */
export function renderSceneCanvas(img: CanvasImageSource, imgW: number, imgH: number, holds: Hold[], max = 1400, o: SceneOpts = {}) {
  const s = Math.min(1, max / Math.max(imgW, imgH))
  const c = document.createElement('canvas')
  c.width = Math.round(imgW * s)
  c.height = Math.round(imgH * s)
  const ctx = c.getContext('2d')!
  ctx.scale(s, s)
  drawScene(ctx, img, imgW, imgH, holds, o)
  return c
}

export function roleCounts(holds: Hold[]) {
  const r: Record<Role, number> = { route: 0, start: 0, hand: 0, foot: 0, top: 0 }
  holds.forEach((h) => r[h.role]++)
  return r
}
