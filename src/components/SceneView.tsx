import { useEffect, useRef } from 'react'
import type { Problem } from '../lib/types'
import { drawScene, renderSceneCanvas, routeCrop } from '../lib/render'
import { blobToImg } from '../lib/image'
import { accentOf } from '../lib/colors'

/** Full corrected photo with route overlay, rendered once to a canvas. */
export default function SceneView({ p, className, max = 1600, onCanvas, fit, cropAspect }: { p: Problem; className?: string; max?: number; onCanvas?: (c: HTMLCanvasElement) => void; fit?: boolean; cropAspect?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    blobToImg(p.photo).then((img) => {
      if (!alive || !ref.current) return
      let c: HTMLCanvasElement
      if (cropAspect) {
        const cr = routeCrop(p.holds, p.imgW, p.imgH, cropAspect, 0.14)
        const s = Math.min(max / cr.w, max / cr.h)
        c = document.createElement('canvas')
        c.width = Math.round(cr.w * s)
        c.height = Math.round(cr.h * s)
        const ctx = c.getContext('2d')!
        ctx.setTransform(s, 0, 0, s, -cr.x * s, -cr.y * s)
        drawScene(ctx, img, p.imgW, p.imgH, p.holds, { ui: Math.max(0.8, Math.min(2.2, cr.w / p.imgW / 0.55)), accent: accentOf(p) })
      } else c = renderSceneCanvas(img, p.imgW, p.imgH, p.holds, max, { accent: accentOf(p) })
      c.className = fit ? 'max-w-full max-h-full w-auto h-auto block rounded-2xl' : 'w-full h-auto block'
      c.dataset.testid = 'scene-canvas'
      ref.current.replaceChildren(c)
      onCanvas?.(c)
    })
    return () => { alive = false }
  }, [p.photo, p.holds, p.imgW, p.imgH, max, cropAspect, p.color])
  if (fit) return <div ref={ref} className={`flex items-center justify-center ${className ?? ''}`} />
  return <div ref={ref} className={className} style={{ aspectRatio: `${p.imgW} / ${p.imgH}` }} />
}
