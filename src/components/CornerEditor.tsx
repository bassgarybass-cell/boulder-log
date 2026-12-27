import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Pt } from '../lib/types'
import { applyH, defaultQuad, homography, isConvex } from '../lib/homography'

interface Props {
  src: HTMLCanvasElement
  quad: Pt[]
  mid: Pt[] | null
  onChange: (quad: Pt[], mid: Pt[] | null) => void
}

const LOUPE = 128
const ZOOM = 3

/** Drag 4 (or 6 for kinked walls) corner handles over the photo, with a magnifier loupe. */
export default function CornerEditor({ src, quad, mid, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLCanvasElement>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const [lay, setLay] = useState({ s: 1, ox: 0, oy: 0, bw: 0 })
  const [drag, setDrag] = useState<{ which: string; pt: Pt } | null>(null)
  const grab = useRef<{ id: number; which: string; off: Pt } | null>(null)

  useLayoutEffect(() => {
    const el = box.current!
    const fit = () => {
      const bw = el.clientWidth, bh = el.clientHeight
      const pad = 22
      const s = Math.min((bw - pad * 2) / src.width, (bh - pad * 2) / src.height)
      const ox = (bw - src.width * s) / 2, oy = (bh - src.height * s) / 2
      setLay({ s, ox, oy, bw })
      const c = view.current!
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(src.width * s * dpr)
      c.height = Math.round(src.height * s * dpr)
      c.style.width = `${src.width * s}px`
      c.style.height = `${src.height * s}px`
      const ctx = c.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(src, 0, 0, c.width, c.height)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [src])

  const toScreen = (p: Pt): Pt => [lay.ox + p[0] * lay.s, lay.oy + p[1] * lay.s]
  const toImg = (cx: number, cy: number): Pt => {
    const r = box.current!.getBoundingClientRect()
    return [(cx - r.left - lay.ox) / lay.s, (cy - r.top - lay.oy) / lay.s]
  }

  const all: Record<string, Pt> = { tl: quad[0], tr: quad[1], br: quad[2], bl: quad[3] }
  if (mid) { all.ml = mid[0]; all.mr = mid[1] }

  const setPoint = (which: string, p: Pt) => {
    p = [Math.max(0, Math.min(src.width, p[0])), Math.max(0, Math.min(src.height, p[1]))]
    const q = [...quad] as Pt[]
    const m = mid ? ([...mid] as Pt[]) : null
    const idx: Record<string, number> = { tl: 0, tr: 1, br: 2, bl: 3 }
    if (which in idx) q[idx[which]] = p
    else if (m) m[which === 'ml' ? 0 : 1] = p
    const ok = m ? isConvex([q[0], q[1], m[1], m[0]]) && isConvex([m[0], m[1], q[2], q[3]]) : isConvex(q)
    if (ok) onChange(q, m)
    setDrag({ which, pt: p })
  }

  const onDown = (which: string) => (e: React.PointerEvent) => {
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const p = toImg(e.clientX, e.clientY)
    const h = all[which]
    grab.current = { id: e.pointerId, which, off: [h[0] - p[0], h[1] - p[1]] }
    setDrag({ which, pt: h })
  }
  const onMove = (e: React.PointerEvent) => {
    const g = grab.current
    if (!g || g.id !== e.pointerId) return
    const p = toImg(e.clientX, e.clientY)
    setPoint(g.which, [p[0] + g.off[0], p[1] + g.off[1]])
  }
  const onUp = () => {
    grab.current = null
    setDrag(null)
  }

  // loupe rendering
  useEffect(() => {
    if (!drag || !loupe.current) return
    const c = loupe.current
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = LOUPE * dpr
    c.height = LOUPE * dpr
    const ctx = c.getContext('2d')!
    const r = LOUPE / 2 / (ZOOM * lay.s) // source radius in image px
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(src, drag.pt[0] - r, drag.pt[1] - r, r * 2, r * 2, 0, 0, c.width, c.height)
    ctx.strokeStyle = '#34d399'
    ctx.lineWidth = 1.5 * dpr
    const m = c.width / 2
    ctx.beginPath()
    ctx.moveTo(m, m - 14 * dpr); ctx.lineTo(m, m + 14 * dpr)
    ctx.moveTo(m - 14 * dpr, m); ctx.lineTo(m + 14 * dpr, m)
    ctx.stroke()
  }, [drag, lay.s, src])

  // projected grid inside the quad(s) helps alignment with panel seams
  const grid: string[] = []
  const panels: Pt[][] = mid ? [[quad[0], quad[1], mid[1], mid[0]], [mid[0], mid[1], quad[2], quad[3]]] : [quad]
  for (const q of panels) {
    try {
      const H = homography([[0, 0], [1, 0], [1, 1], [0, 1]], q)
      for (let i = 1; i < 4; i++) {
        const a = toScreen(applyH(H, i / 4, 0)), b = toScreen(applyH(H, i / 4, 1))
        const c = toScreen(applyH(H, 0, i / 4)), d = toScreen(applyH(H, 1, i / 4))
        grid.push(`M${a}L${b}`, `M${c}L${d}`)
      }
    } catch { /* degenerate */ }
  }
  const outline = [quad[0], quad[1], quad[2], quad[3]].map(toScreen)
  const loupeLeft = drag ? toScreen(drag.pt)[0] > lay.bw / 2 : false

  return (
    <div ref={box} className="relative flex-1 overflow-hidden touch-none select-none bg-black" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} data-testid="corner-editor">
      <canvas ref={view} className="absolute" style={{ left: lay.ox, top: lay.oy }} />
      <svg className="absolute inset-0 w-full h-full">
        <defs>
          <mask id="qmask">
            <rect width="100%" height="100%" fill="white" />
            <polygon points={outline.map((p) => p.join(',')).join(' ')} fill="black" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(0,0,0,.5)" mask="url(#qmask)" />
        <path d={grid.join('')} stroke="rgba(255,255,255,.35)" strokeWidth={1} fill="none" />
        <polygon points={outline.map((p) => p.join(',')).join(' ')} fill="none" stroke="#34d399" strokeWidth={2} />
        {mid && <line x1={toScreen(mid[0])[0]} y1={toScreen(mid[0])[1]} x2={toScreen(mid[1])[0]} y2={toScreen(mid[1])[1]} stroke="#fbbf24" strokeWidth={2} strokeDasharray="6 5" />}
        {Object.entries(all).map(([k, p]) => {
          const [x, y] = toScreen(p)
          const isMid = k === 'ml' || k === 'mr'
          return (
            <g key={k} onPointerDown={onDown(k)} style={{ cursor: 'grab' }} data-handle={k}>
              <circle cx={x} cy={y} r={26} fill="transparent" />
              <circle cx={x} cy={y} r={drag?.which === k ? 7 : 11} fill={isMid ? 'rgba(251,191,36,.25)' : 'rgba(52,211,153,.25)'} stroke={isMid ? '#fbbf24' : '#34d399'} strokeWidth={2.5} />
            </g>
          )
        })}
      </svg>
      {drag && (
        <canvas ref={loupe} className="absolute top-3 rounded-full border-2 border-emerald-400 shadow-2xl pointer-events-none"
          style={{ width: LOUPE, height: LOUPE, [loupeLeft ? 'left' : 'right']: 12 }} />
      )}
    </div>
  )
}

export function initialQuad(w: number, h: number) {
  return defaultQuad(w, h, 0.07)
}
