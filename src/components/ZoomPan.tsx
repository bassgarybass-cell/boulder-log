import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  w: number
  h: number
  children: ReactNode
  onTap?: (x: number, y: number) => void
  /** return true to capture a drag starting at image point */
  onDragStart?: (x: number, y: number) => boolean
  onDrag?: (x: number, y: number) => void
  onDragEnd?: () => void
  className?: string
  onScale?: (s: number) => void
  /** zoom to this rect (image px) whenever `key` changes */
  focus?: { rect: [number, number, number, number]; key: number } | null
}

/** Pinch/pan/wheel zoom container. Children are laid out in image px (w x h). */
export default function ZoomPan({ w, h, children, onTap, onDragStart, onDrag, onDragEnd, className, onScale, focus }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const tr = useRef(t)
  tr.current = t
  const fit = useRef(1)
  const ptrs = useRef(new Map<number, { x: number; y: number }>())
  const g = useRef<any>({})

  const clamp = useCallback((n: { s: number; x: number; y: number }) => {
    const el = box.current
    if (!el) return n
    const bw = el.clientWidth, bh = el.clientHeight
    const s = Math.max(fit.current, Math.min(fit.current * 10, n.s))
    const cw = w * s, ch = h * s
    const x = cw <= bw ? (bw - cw) / 2 : Math.min(0, Math.max(bw - cw, n.x))
    const y = ch <= bh ? (bh - ch) / 2 : Math.min(0, Math.max(bh - ch, n.y))
    return { s, x, y }
  }, [w, h])

  const reset = useCallback(() => {
    const el = box.current
    if (!el) return
    fit.current = Math.min(el.clientWidth / w, el.clientHeight / h)
    setT(clamp({ s: fit.current, x: 0, y: 0 }))
  }, [w, h, clamp])

  const zoomTo = useCallback((r: [number, number, number, number], pad = 1.3) => {
    const el = box.current
    if (!el) return
    const bw = el.clientWidth, bh = el.clientHeight
    const rw = Math.max(1, r[2] - r[0]) * pad, rh = Math.max(1, r[3] - r[1]) * pad
    const s = Math.max(fit.current, Math.min(fit.current * 2.6, bw / rw, bh / rh))
    const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2
    setT(clamp({ s, x: bw / 2 - cx * s, y: bh / 2 - cy * s }))
  }, [clamp])

  /** first view: landscape photos on a portrait phone get zoomed in so holds are tappable */
  const initial = useCallback(() => {
    const el = box.current
    if (!el) return
    fit.current = Math.min(el.clientWidth / w, el.clientHeight / h)
    const cover = Math.max(el.clientWidth / w, el.clientHeight / h)
    const s = Math.min(cover, fit.current * 2.2)
    setT(clamp({ s, x: el.clientWidth / 2 - (w / 2) * s, y: el.clientHeight / 2 - (h / 2) * s }))
  }, [w, h, clamp])

  useLayoutEffect(() => {
    initial()
    const ro = new ResizeObserver(() => {
      const el = box.current
      if (el) fit.current = Math.min(el.clientWidth / w, el.clientHeight / h)
      setT((o) => clamp(o))
    })
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [initial, w, h, clamp])

  useEffect(() => { if (focus) zoomTo(focus.rect) }, [focus?.key])

  useEffect(() => { onScale?.(t.s) }, [t.s, onScale])

  const toImg = (cx: number, cy: number) => {
    const r = box.current!.getBoundingClientRect()
    const { s, x, y } = tr.current
    return [(cx - r.left - x) / s, (cy - r.top - y) / s] as const
  }

  const down = (e: React.PointerEvent) => {
    box.current!.setPointerCapture(e.pointerId)
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const P = [...ptrs.current.values()]
    if (P.length === 1) {
      const [ix, iy] = toImg(e.clientX, e.clientY)
      g.current = { mode: onDragStart?.(ix, iy) ? 'drag' : 'pan', sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, multi: false }
    } else if (P.length === 2) {
      if (g.current.mode === 'drag') onDragEnd?.()
      const d = Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y)
      const mx = (P[0].x + P[1].x) / 2, my = (P[0].y + P[1].y) / 2
      g.current = { mode: 'pinch', d0: d, t0: { ...tr.current }, m0: toImg(mx, my), multi: true, moved: true }
    }
  }
  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const st = g.current
    const P = [...ptrs.current.values()]
    if (st.mode === 'pinch' && P.length >= 2) {
      const d = Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y)
      const s = st.t0.s * (d / st.d0)
      const r = box.current!.getBoundingClientRect()
      const mx = (P[0].x + P[1].x) / 2 - r.left, my = (P[0].y + P[1].y) / 2 - r.top
      setT(clamp({ s, x: mx - st.m0[0] * s, y: my - st.m0[1] * s }))
      return
    }
    if (P.length !== 1) return
    if (!st.moved && Math.hypot(e.clientX - st.sx, e.clientY - st.sy) > 7) st.moved = true
    if (st.mode === 'drag') {
      const [ix, iy] = toImg(e.clientX, e.clientY)
      onDrag?.(ix, iy)
    } else if (st.mode === 'pan' && st.moved) {
      const dx = e.clientX - st.lx, dy = e.clientY - st.ly
      setT((o) => clamp({ ...o, x: o.x + dx, y: o.y + dy }))
    }
    st.lx = e.clientX
    st.ly = e.clientY
  }
  const up = (e: React.PointerEvent) => {
    const st = g.current
    ptrs.current.delete(e.pointerId)
    if (ptrs.current.size > 0) return
    if (st.mode === 'drag') onDragEnd?.()
    if (!st.moved && !st.multi) {
      const [ix, iy] = toImg(e.clientX, e.clientY)
      if (ix >= 0 && iy >= 0 && ix <= w && iy <= h) onTap?.(ix, iy)
    }
    g.current = {}
  }
  const wheel = (e: React.WheelEvent) => {
    const r = box.current!.getBoundingClientRect()
    const [ix, iy] = toImg(e.clientX, e.clientY)
    const s = tr.current.s * Math.exp(-e.deltaY * 0.0015)
    setT(clamp({ s, x: e.clientX - r.left - ix * s, y: e.clientY - r.top - iy * s }))
  }

  return (
    <div
      ref={box}
      className={`relative overflow-hidden touch-none select-none ${className ?? ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={wheel}
      onDoubleClick={reset}
      data-testid="zoompan"
    >
      <div style={{ width: w, height: h, transform: `translate(${t.x}px,${t.y}px) scale(${t.s})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }}>
        {children}
      </div>
      {t.s > fit.current * 1.05 && (
        <button data-testid="fit" className="absolute right-3 top-3 chip bg-black/60 backdrop-blur" onPointerDown={(e) => e.stopPropagation()} onClick={reset}>
          适配
        </button>
      )}
    </div>
  )
}
