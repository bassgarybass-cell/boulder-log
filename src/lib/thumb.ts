import { COLOR_INFO } from './colors'
import type { Problem } from './types'
import { drawScene, routeCrop } from './render'
import { canvasToBlob } from './image'

export async function renderThumb(p: Problem, img: CanvasImageSource, size = 360) {
  const crop = routeCrop(p.holds, p.imgW, p.imgH, 1, 0.12)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#0b0d10'
  ctx.fillRect(0, 0, size, size)
  const s = Math.min(size / crop.w, size / crop.h)
  ctx.setTransform(s, 0, 0, s, (size - crop.w * s) / 2 - crop.x * s, (size - crop.h * s) / 2 - crop.y * s)
  drawScene(ctx, img, p.imgW, p.imgH, p.holds, { ui: Math.max(1, crop.w / p.imgW / 0.5), accent: p.color ? COLOR_INFO[p.color].stroke : undefined })
  return canvasToBlob(c, 'image/jpeg', 0.82)
}
