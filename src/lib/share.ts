import { COLOR_INFO, onColor } from './colors'
import type { Problem } from './types'
import { ROLE_COLOR, ROLE_LABEL, STATUS_COLOR, STATUS_LABEL } from './types'
import { drawScene, roundRect, routeCrop } from './render'
import { angleLabel, fmtDate } from './util'
import { blobToImg, canvasToBlob } from './image'

const FONT = `-apple-system, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif`

export type ShareFormat = '4:5' | '9:16'

/** Wall side-profile glyph: floor + wall leaning by `angle` (positive = overhang). */
export function drawWallProfile(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number, color = '#e5e7eb') {
  const a = (Math.max(-30, Math.min(80, angle)) * Math.PI) / 180
  const fx = x + size * 0.28, fy = y + size
  const len = size * 0.95
  const tx = fx + Math.sin(a) * len, ty = fy - Math.cos(a) * len
  ctx.save()
  ctx.lineCap = 'round'
  // floor
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'
  ctx.lineWidth = size * 0.06
  ctx.beginPath(); ctx.moveTo(x, fy); ctx.lineTo(x + size * 1.15, fy); ctx.stroke()
  // vertical reference
  ctx.setLineDash([size * 0.06, size * 0.08])
  ctx.lineWidth = size * 0.035
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - len); ctx.stroke()
  ctx.setLineDash([])
  // angle arc
  if (Math.abs(angle) > 0.5) {
    ctx.strokeStyle = '#fbbf24'
    ctx.lineWidth = size * 0.045
    ctx.beginPath()
    const r = size * 0.42
    const start = -Math.PI / 2
    ctx.arc(fx, fy, r, Math.min(start, start + a), Math.max(start, start + a))
    ctx.stroke()
  }
  // wall
  ctx.strokeStyle = color
  ctx.lineWidth = size * 0.11
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke()
  ctx.restore()
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fs: number, bg: string, fg: string, align: 'left' | 'right' = 'left') {
  ctx.font = `700 ${fs}px ${FONT}`
  const w = ctx.measureText(text).width + fs * 1.1
  const h = fs * 1.7
  const left = align === 'left' ? x : x - w
  ctx.fillStyle = bg
  roundRect(ctx, left, y, w, h, h / 2)
  ctx.fill()
  ctx.fillStyle = fg
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(text, left + w / 2, y + h / 2 + fs * 0.05)
  ctx.textAlign = 'left'
  return w
}

function ellipsize(ctx: CanvasRenderingContext2D, t: string, max: number) {
  if (ctx.measureText(t).width <= max) return t
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1)
  return t + '…'
}

function wrapLines(ctx: CanvasRenderingContext2D, t: string, max: number, maxLines: number) {
  const out: string[] = []
  let line = ''
  for (const ch of t.replace(/\s+/g, ' ')) {
    if (ctx.measureText(line + ch).width > max) {
      out.push(line)
      line = ch
      if (out.length === maxLines) break
    } else line += ch
  }
  if (out.length < maxLines && line) out.push(line)
  if (out.length === maxLines && out.join('').length < t.length) out[maxLines - 1] = ellipsize(ctx, out[maxLines - 1] + '…', max)
  return out
}

export async function renderShare(p: Problem, fmt: ShareFormat, photo?: CanvasImageSource): Promise<HTMLCanvasElement> {
  const W = 1080, H = fmt === '4:5' ? 1350 : 1920
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const img = photo ?? (await blobToImg(p.photo))

  // background
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#11151b')
  g.addColorStop(1, '#07090c')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  const ci = p.color ? COLOR_INFO[p.color] : null
  const M = 56
  const tall = fmt === '9:16'
  const headerH = tall ? 250 : 236
  const footerH = tall ? 330 : 190
  // ---- header
  let y = tall ? 110 : 64
  ctx.fillStyle = '#f8fafc'
  ctx.font = `800 64px ${FONT}`
  ctx.textBaseline = 'alphabetic'
  const gradeW = (() => {
    ctx.font = `800 52px ${FONT}`
    return ctx.measureText(p.grade).width + 40
  })()
  ctx.font = `800 64px ${FONT}`
  ctx.fillText(ellipsize(ctx, p.name || '未命名线路', W - M * 2 - gradeW - 24), M, y + 58)
  // grade badge at right
  ctx.font = `800 52px ${FONT}`
  ctx.fillStyle = ci ? ci.hex : '#f8fafc'
  roundRect(ctx, W - M - gradeW, y, gradeW, 76, 20)
  ctx.fill()
  if (ci && (p.color === 'black' || p.color === 'grey')) { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3; ctx.stroke() }
  ctx.fillStyle = ci ? onColor(ci.hex) : '#0b0d10'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(p.grade, W - M - gradeW / 2, y + 40)
  ctx.textAlign = 'left'
  y += 96
  // sub line
  let x = M
  x += pill(ctx, STATUS_LABEL[p.status], x, y, 26, STATUS_COLOR[p.status], '#0b0d10') + 14
  ctx.font = `500 28px ${FONT}`
  ctx.fillStyle = 'rgba(226,232,240,0.72)'
  ctx.textBaseline = 'middle'
  const sub = [fmtDate(p.date), p.gym].filter(Boolean).join('  ·  ')
  ctx.fillText(ellipsize(ctx, sub, W - x - M), x, y + 23)

  // ---- photo
  const top = headerH + (tall ? 30 : 0)
  const ah = H - top - footerH
  const aw = W - M * 2
  const crop = routeCrop(p.holds, p.imgW, p.imgH, aw / ah)
  const s = Math.min(aw / crop.w, ah / crop.h)
  const dw = crop.w * s, dh = crop.h * s
  const dx = M + (aw - dw) / 2, dy = top + (ah - dh) / 2
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.6)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 14
  ctx.fillStyle = '#000'
  roundRect(ctx, dx, dy, dw, dh, 28)
  ctx.fill()
  ctx.restore()
  ctx.save()
  roundRect(ctx, dx, dy, dw, dh, 28)
  ctx.clip()
  ctx.setTransform(s, 0, 0, s, dx - crop.x * s, dy - crop.y * s)
  // make strokes read well at share size regardless of crop
  const ui = Math.max(0.8, Math.min(2.2, crop.w / p.imgW / 0.55))
  drawScene(ctx, img, p.imgW, p.imgH, p.holds, { ui, accent: ci?.stroke })
  ctx.restore()
  ctx.save()
  roundRect(ctx, dx, dy, dw, dh, 28)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()

  // ---- footer
  const fy = H - footerH + (tall ? 50 : 34)
  drawWallProfile(ctx, M, fy, 84, p.angle)
  ctx.fillStyle = '#f8fafc'
  ctx.font = `800 40px ${FONT}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(angleLabel(p.angle), M + 120, fy + 44)
  ctx.font = `500 26px ${FONT}`
  ctx.fillStyle = 'rgba(226,232,240,0.65)'
  const att = p.status === 'sent' ? `${p.attempts || 1} 次完攀` : `已尝试 ${p.attempts} 次`
  ctx.fillText(att, M + 120, fy + 84)
  // legend
  let lx = W - M
  ctx.font = `600 24px ${FONT}`
  ctx.textBaseline = 'middle'
  ;(['route', 'top', 'foot', 'hand', 'start'] as const).forEach((r) => {
    if (!p.holds.some((h) => h.role === r)) return
    const t = r === 'route' ? `共 ${p.holds.length} 个点` : ROLE_LABEL[r]
    const tw = ctx.measureText(t).width
    ctx.fillStyle = 'rgba(226,232,240,0.8)'
    ctx.fillText(t, lx - tw, fy + 30)
    ctx.fillStyle = r === 'route' ? ci?.stroke ?? '#ffffff' : ROLE_COLOR[r]
    ctx.beginPath()
    ctx.arc(lx - tw - 18, fy + 30, 9, 0, Math.PI * 2)
    ctx.fill()
    lx -= tw + 52
  })
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'right'
  ctx.font = `600 22px ${FONT}`
  ctx.fillStyle = 'rgba(148,163,184,0.55)'
  ctx.fillText('抱石日志 · BOULDER LOG', W - M, fy + 84)
  ctx.textAlign = 'left'
  if (tall && p.notes.trim()) {
    ctx.font = `500 28px ${FONT}`
    ctx.fillStyle = 'rgba(226,232,240,0.78)'
    wrapLines(ctx, p.notes.trim(), W - M * 2, 3).forEach((l, i) => ctx.fillText(l, M, fy + 150 + i * 42))
  }
  return c
}

export async function shareOrDownload(p: Problem, fmt: ShareFormat, rendered?: Blob): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = rendered ?? (await canvasToBlob(await renderShare(p, fmt), 'image/png'))
  const fname = `${(p.name || 'boulder').replace(/[\\/:*?"<>|\s]+/g, '_')}-${p.date}-${fmt.replace(':', 'x')}.png`
  const file = new File([blob], fname, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: p.name || '抱石线路', text: `${p.name} ${p.grade} · ${angleLabel(p.angle)}` })
      return 'shared'
    } catch (e: any) {
      if (e?.name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fname
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return 'downloaded'
}
