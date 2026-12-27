import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Hold, PolyHold, Role } from '../lib/types'
import { ROLE_COLOR, ROLE_LABEL } from '../lib/types'
import { holdBBox, holdD, holdsBBox } from '../lib/render'
import { sam, type SamState } from '../lib/sam'
import { uid } from '../lib/util'
import { detectColors, type Detection } from '../lib/colorClient'
import { similarBlobs, type ColorBlob } from '../lib/colorDetect'
import { COLOR_INFO, type ColorKey, nameColor, rgb2lab } from '../lib/colors'
import ZoomPan from './ZoomPan'
import RouteOverlay from './RouteOverlay'
import { blobToHold as makeHold, refinedPolygon } from '../lib/routeSelection'
import { enrichDetection } from '../lib/geo/enrich'

interface Props {
  imgUrl: string
  imgW: number
  imgH: number
  samKey: string
  samBlob: Blob | null
  source: (CanvasImageSource & { width: number; height: number }) | null
  holds: Hold[]
  setHolds: (f: (h: Hold[]) => Hold[]) => void
  color?: ColorKey
  setColor: (c: ColorKey | undefined) => void
  onDetect?: (d: Detection | null) => void
}

type Mode = 'add' | 'remove' | 'tag' | 'pick'
const MAX: Partial<Record<Role, number>> = { start: 2, top: 2 }
const TAG_CYCLE: Role[] = ['route', 'start', 'top']

export function nextTag(cur: Role, holds: Hold[], selfId: string): Role {
  let i = Math.max(0, TAG_CYCLE.indexOf(cur))
  for (let k = 0; k < 3; k++) {
    i = (i + 1) % 3
    const r = TAG_CYCLE[i]
    if (MAX[r] == null || holds.filter((h) => h.role === r && h.id !== selfId).length < MAX[r]!) return r
  }
  return 'route'
}

const blobToHold = (b: ColorBlob): PolyHold => makeHold(b, '-' + uid().slice(0, 4))

export default function HoldEditor({ imgUrl, imgW, imgH, samKey, samBlob, source, holds, setHolds, color, setColor, onDetect }: Props) {
  const [mode, setMode] = useState<Mode>('add')
  const [samState, setSamState] = useState<SamState>(sam.state)
  const [embedded, setEmbedded] = useState(sam.embeddedKey === samKey)
  const [embedErr, setEmbedErr] = useState('')
  const [det, setDet] = useState<Detection | null>(null)
  const [detErr, setDetErr] = useState('')
  const [withVol, setWithVol] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [pending, setPending] = useState<{ x: number; y: number; id: number }[]>([])
  const [toast, setToast] = useState('')
  const [refine, setRefine] = useState<{ done: number; total: number } | null>(null)
  const [focus, setFocus] = useState<{ rect: [number, number, number, number]; key: number } | null>(null)
  const queue = useRef<{ x: number; y: number; id: number }[]>([])
  const pid = useRef(0)
  const gen = useRef(0)
  const holdsRef = useRef(holds)
  holdsRef.current = holds
  ;(window as any).__holds = holds
  const dragOff = useRef<[number, number] | null>(null)
  const scaleRef = useRef(1)
  const enrichedKey = useRef('')
  const selection = useRef({ color, withVol })
  selection.current = { color, withVol }

  useEffect(() => sam.subscribe(setSamState), [])
  // SlimSAM embedding starts only after colour detection so the two don't fight for CPU
  const detDone = !!det || !!detErr
  useEffect(() => {
    if (!samBlob || !detDone) return
    let alive = true
    setEmbedErr('')
    sam.load()
      .then(() => sam.embed(samKey, samBlob))
      .then(() => alive && setEmbedded(true))
      .catch((e) => alive && setEmbedErr(String(e?.message ?? e)))
    return () => { alive = false }
  }, [samKey, samBlob, detDone])

  // colour detection on the corrected photo
  useEffect(() => {
    if (!source) return
    let alive = true
    setDet(null)
    detectColors(source, imgW)
      .then((d) => {
        if (!alive) return
        setDet(d)
        onDetect?.(d)
        ;(window as any).__det = { ms: d.ms, palette: d.palette, blobs: d.blobs.map((b) => ({ id: b.id, name: b.name, seed: b.seed, volume: b.volume, area: b.area })) }
      })
      .catch((e) => alive && setDetErr(String(e?.message ?? e)))
    return () => { alive = false }
  }, [source, imgW])

  useEffect(() => {
    if (!embedded || !det || enrichedKey.current === samKey) return
    enrichedKey.current = samKey
    let alive = true
    enrichDetection(det, imgW, imgH).then(d => {
      if (!alive) return
      setDet(d); onDetect?.(d)
      const selected = selection.current
      if (selected.color && ['black', 'grey', 'white'].includes(selected.color)) {
        const bs = d.blobs.filter(b => b.name === selected.color)
        const include = selected.withVol || !bs.some(b => !b.volume)
        if (include) setWithVol(true)
        const previous = det.blobs.filter(b => b.name === selected.color && (selected.withVol || !b.volume))
        // Only refresh an untouched palette selection. A deletion made while
        // support discovery is running must not be silently added back.
        setHolds(hs => hs.length === previous.length && hs.length > 0 && hs.every(h =>
          h.kind === 'poly' && h.src === 'color' && h.role === 'route' && previous.some(b => b.id === h.blobId))
          ? bs.filter(b => include || !b.volume).map(b => hs.find(h => h.kind === 'poly' && h.blobId === b.id) ?? blobToHold(b)) : hs)
      }
      ;(window as any).__det = { ms: d.ms, palette: d.palette, blobs: d.blobs.map(b => ({ id: b.id, name: b.name, seed: b.seed, volume: b.volume, area: b.area })) }
    }).catch(e => console.warn('support detection', e))
    return () => { alive = false }
  }, [embedded, samKey, !!det])

  const flash = (t: string) => {
    setToast(t)
    setTimeout(() => setToast((c) => (c === t ? '' : c)), 2400)
  }

  // ---- SAM refinement of colour-detected outlines (progressive, cancellable)
  const runRefine = useCallback(async () => {
    const g = ++gen.current
    const todo = holdsRef.current.filter((h) => h.kind === 'poly' && h.src === 'color' && !h.refined && h.seed) as PolyHold[]
    if (!todo.length) return
    setRefine({ done: 0, total: todo.length })
    for (let i = 0; i < todo.length; i++) {
      if (g !== gen.current) return
      const h = todo[i]
      const r = await sam.segment(h.seed![0] / imgW, h.seed![1] / imgH)
      if (g !== gen.current) return
      const pts = refinedPolygon(h, r.pts, imgW, imgH)
      setHolds((hs) => hs.map((x) => (x.id === h.id && x.kind === 'poly' ? { ...x, pts, refined: true } : x)))
      setRefine({ done: i + 1, total: todo.length })
    }
    setRefine(null)
  }, [imgW, imgH, setHolds])

  const pickColor = (name: ColorKey, vol = withVol, zoom = true) => {
    if (!det) return
    const include = vol || zoom && !det.blobs.some(b => b.name === name && !b.volume)
    if (include && !vol) setWithVol(true)
    const bs = det.blobs.filter((b) => b.name === name && (include || !b.volume))
    const keep = holds.filter((h) => h.kind === 'poly' && h.src === 'color' && bs.some((b) => b.id === h.blobId))
    const roles = new Map(keep.map((h) => [(h as PolyHold).blobId, h.role]))
    const next = bs.map((b) => ({ ...blobToHold(b), role: roles.get(b.id) ?? 'route' }))
    setHolds(() => next)
    setColor(name)
    setActive(null)
    if (zoom) { const bb = holdsBBox(next); if (bb) setFocus({ rect: [bb.x0, bb.y0, bb.x1, bb.y1], key: Date.now() }) }
    flash(`已选 ${COLOR_INFO[name].zh}色 ${bs.filter((b) => !b.volume).length} 个点，漏的点一下补上，错的切到「删点」`)
  }

  useEffect(() => {
    if (embedded && holds.some((h) => h.kind === 'poly' && h.src === 'color' && !h.refined)) runRefine()
  }, [embedded, holds.length, color, runRefine])

  const blobAt = (x: number, y: number): ColorBlob | null => {
    if (!det) return null
    const ax = Math.round(x / det.scale), ay = Math.round(y / det.scale)
    for (let r = 0; r <= 4; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const px = ax + dx, py = ay + dy
        if (px < 0 || py < 0 || px >= det.w || py >= det.h) continue
        const id = det.labels[py * det.w + px]
        if (id) return det.blobs.find((b) => b.id === id) ?? null
      }
    return null
  }
  const sampleLab = (x: number, y: number) => {
    const d = det!
    const ax = Math.round(x / d.scale), ay = Math.round(y / d.scale)
    const ls: number[][] = []
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const px = Math.min(d.w - 1, Math.max(0, ax + dx)), py = Math.min(d.h - 1, Math.max(0, ay + dy))
      const i = (py * d.w + px) * 4
      ls.push(rgb2lab(d.rgba[i], d.rgba[i + 1], d.rgba[i + 2]))
    }
    return [0, 1, 2].map((k) => ls.map((l) => l[k]).sort((a, b) => a - b)[12])
  }

  const defaultR = Math.max(imgW, imgH) * 0.022
  const addEllipse = useCallback((x: number, y: number) => {
    const h: Hold = { id: uid(), kind: 'ellipse', role: 'route', cx: x, cy: y, rx: defaultR, ry: defaultR * 0.85 }
    setHolds((hs) => [...hs, h])
    setActive(h.id)
  }, [defaultR, setHolds])

  const runSegment = useCallback(async (p: { x: number; y: number; id: number }) => {
    const r = await sam.segment(p.x / imgW, p.y / imgH)
    setPending((ps) => ps.filter((q) => q.id !== p.id))
    if (!r.pts || r.pts.length < 3) {
      addEllipse(p.x, p.y)
      flash('没认出岩点，已放一个椭圆，可调大小')
      return
    }
    const h: Hold = { id: uid(), kind: 'poly', role: 'route', pts: r.pts.map(([a, b]) => [a * imgW, b * imgH]), src: 'sam' }
    setHolds((hs) => [...hs, h])
  }, [imgW, imgH, addEllipse, setHolds])

  useEffect(() => {
    if (!embedded || !queue.current.length) return
    const q = queue.current
    queue.current = []
    q.forEach(runSegment)
  }, [embedded, runSegment])
  useEffect(() => {
    if (!embedErr || !queue.current.length) return
    const q = queue.current
    queue.current = []
    setPending([])
    q.forEach((p) => addEllipse(p.x, p.y))
  }, [embedErr, addEllipse])

  const hitTest = (x: number, y: number, tol: number): Hold | null => {
    const ctx = hitCtx()
    for (let i = holds.length - 1; i >= 0; i--) if (ctx.isPointInPath(new Path2D(holdD(holds[i])), x, y)) return holds[i]
    let best: Hold | null = null, bd = Infinity
    for (const h of holds) {
      const b = holdBBox(h)
      const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1))
      if (d < tol && d < bd) { bd = d; best = h }
    }
    return best
  }

  const addAt = (x: number, y: number) => {
    // a detected blob under the finger is used directly (instant), otherwise ask SlimSAM
    const b = blobAt(x, y)
    if (b && !b.volume && embedErr) {
      setHolds((hs) => [...hs, blobToHold(b)])
      return
    }
    if (embedErr) return addEllipse(x, y)
    const p = { x, y, id: ++pid.current }
    setPending((ps) => [...ps, p])
    if (embedded) runSegment(p)
    else queue.current.push(p)
  }

  const onTap = (x: number, y: number) => {
    // in add mode only a tap *inside* a hold selects it, so a hold right next to another can still be added
    const hit = hitTest(x, y, (mode === 'add' ? 0 : 6) / scaleRef.current)
    if (mode === 'pick') {
      setMode('add')
      if (!det) return
      const b = blobAt(x, y)
      const ref = b ? b.lab : sampleLab(x, y)
      const name = b ? b.name : nameColor(ref[0], ref[1], ref[2])
      // same colour group + anything else that is very close to the sampled colour (catches mis-named holds)
      const sim = det.blobs.filter((q) => (!q.volume || q.id === b?.id) && (q.name === name || q.id === b?.id || similarBlobs([q], ref, 12).length > 0))
      const next = sim.map(blobToHold)
      setHolds(() => next)
      setColor(name)
      if (!b) addAt(x, y)
      const bb = holdsBBox(next)
      if (bb) setFocus({ rect: [bb.x0, bb.y0, bb.x1, bb.y1], key: Date.now() })
      flash(`按这个颜色选了 ${next.length + (b ? 0 : 1)} 个点（${COLOR_INFO[name].zh}）`)
      return
    }
    if (mode === 'remove') {
      if (hit) setHolds((hs) => hs.filter((h) => h.id !== hit.id))
      else flash('点在已选的岩点上即可删除')
      return
    }
    if (mode === 'tag') {
      if (hit) setHolds((hs) => hs.map((h) => (h.id === hit.id ? { ...h, role: nextTag(h.role, hs, h.id) } : h)))
      else flash('点已选的岩点：线路点 → 起步 → 顶')
      return
    }
    if (hit) return setActive(hit.id === active ? null : hit.id)
    setActive(null)
    addAt(x, y)
  }

  const act = holds.find((h) => h.id === active) ?? null
  const setRole = (r: Role) => act && setHolds((hs) => hs.map((h) => (h.id === act.id ? { ...h, role: r } : h)))
  const del = () => {
    if (!act) return
    setHolds((hs) => hs.filter((h) => h.id !== act.id))
    setActive(null)
  }
  const counts = useMemo(() => {
    const c: Record<Role, number> = { route: 0, start: 0, hand: 0, foot: 0, top: 0 }
    holds.forEach((h) => c[h.role]++)
    return c
  }, [holds])

  const onDragStart = (x: number, y: number) => {
    if (mode !== 'add' || !act || act.kind !== 'ellipse') return false
    if (((x - act.cx) / act.rx) ** 2 + ((y - act.cy) / act.ry) ** 2 > 1.3) return false
    dragOff.current = [act.cx - x, act.cy - y]
    return true
  }
  const onDrag = (x: number, y: number) => {
    if (!act || !dragOff.current) return
    const [ox, oy] = dragOff.current
    setHolds((hs) => hs.map((h) => (h.id === act.id && h.kind === 'ellipse' ? { ...h, cx: x + ox, cy: y + oy } : h)))
  }

  const pct = samState.phase === 'loading' && samState.total ? Math.round((samState.loaded / samState.total) * 100) : 0
  let status = ''
  if (!det && !detErr) status = '识别岩点颜色…'
  else if (refine) status = `精修轮廓 ${refine.done}/${refine.total}`
  else if (embedErr || samState.phase === 'error') status = '智能补点不可用，补点会放椭圆'
  else if (samState.phase === 'loading' && mode === 'add' && pending.length) status = samState.total ? `加载补点模型 ${pct}%` : '准备补点模型…'
  const accent = color ? COLOR_INFO[color].stroke : undefined
  const pal = det?.palette ?? []
  const curPal = pal.find((p) => p.name === color)

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ZoomPan w={imgW} h={imgH} className="flex-1 bg-black" onTap={onTap} onDragStart={onDragStart} onDrag={onDrag} focus={focus}
        onDragEnd={() => (dragOff.current = null)} onScale={(s) => (scaleRef.current = s)}>
        <img src={imgUrl || undefined} width={imgW} height={imgH} className="absolute inset-0 max-w-none" draggable={false} alt="" />
        <RouteOverlay w={imgW} h={imgH} holds={holds} activeId={active} pending={pending} accent={accent} />
      </ZoomPan>

      <div className="relative">
        {(status || toast) && (
          <div className="absolute -top-11 left-1/2 -translate-x-1/2 max-w-[92%] px-3 py-1.5 rounded-full bg-black/80 backdrop-blur text-xs text-slate-200 truncate flex items-center gap-2" data-testid="sam-status">
            {toast || status}
          </div>
        )}
      </div>

      <div className="px-3 pt-2.5 pb-2 bg-[#0f1318] border-t border-white/5 space-y-2.5">
        {/* route colour palette */}
        <div className="flex items-center gap-2" data-testid="palette">
          <span className="text-[11px] font-semibold text-slate-500 shrink-0 w-7 leading-tight">线路<br />颜色</span>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar flex-1">
            {!det && !detErr && <span className="text-xs text-slate-500 py-2">识别中…</span>}
            {pal.map((p) => (
              <button key={p.name} onClick={() => pickColor(p.name)} data-color={p.name}
                className={`shrink-0 flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full border text-sm font-semibold ${color === p.name ? 'border-white bg-white/12 text-white' : 'border-white/10 bg-white/5 text-slate-300'}`}>
                <span className="w-5 h-5 rounded-full border border-white/30" style={{ background: p.hex }} />
                {COLOR_INFO[p.name].zh}<span className="text-[11px] text-slate-500 font-medium">{p.count || `${p.volumes}造型`}</span>
              </button>
            ))}
          </div>
          <button className={`shrink-0 chip !px-2.5 ${mode === 'pick' ? 'chip-on' : ''}`} onClick={() => setMode(mode === 'pick' ? 'add' : 'pick')} data-testid="eyedropper">吸色</button>
        </div>

        {act && mode === 'add' ? (
          <div className="space-y-2" data-testid="hold-toolbar">
            <div className="flex gap-1.5">
              {(['route', 'start', 'top', 'hand', 'foot'] as Role[]).map((r) => {
                const full = MAX[r] != null && counts[r] >= MAX[r]! && act.role !== r
                const on = act.role === r
                const bg = r === 'route' ? accent ?? '#ffffff' : ROLE_COLOR[r]
                return (
                  <button key={r} disabled={full} onClick={() => setRole(r)} data-role-btn={r}
                    className={`flex-1 btn !px-0 !py-2 !text-[13px] border ${on ? 'text-slate-950' : 'bg-white/5 text-slate-200 border-white/10'} ${full ? 'opacity-30' : ''} ${r === 'hand' || r === 'foot' ? 'opacity-80' : ''}`}
                    style={on ? { background: bg, borderColor: bg } : {}}>{r === 'route' ? '普通' : ROLE_LABEL[r]}</button>
                )
              })}
            </div>
            {act.kind === 'ellipse' && (
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>大小</span>
                <input type="range" min={0.3} max={4} step={0.05} className="flex-1 accent-emerald-400" value={act.rx / defaultR}
                  onChange={(e) => { const k = +e.target.value; setHolds((hs) => hs.map((h) => (h.id === act.id && h.kind === 'ellipse' ? { ...h, rx: defaultR * k, ry: defaultR * k * (h.ry / h.rx) } : h))) }} />
                <span>扁圆</span>
                <input type="range" min={0.4} max={2.5} step={0.05} className="w-20 accent-emerald-400" value={act.ry / act.rx}
                  onChange={(e) => { const k = +e.target.value; setHolds((hs) => hs.map((h) => (h.id === act.id && h.kind === 'ellipse' ? { ...h, ry: h.rx * k } : h))) }} />
              </div>
            )}
            <div className="flex gap-2">
              <button className="btn-ghost flex-1 !py-2" onClick={() => setActive(null)}>完成</button>
              <button className="btn-ghost !py-2 text-red-300" onClick={del} data-testid="delete-hold">删除这个点</button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex p-1 rounded-xl bg-white/5 border border-white/10 text-[13px] font-semibold">
              {([['add', '＋补点'], ['remove', '－删点'], ['tag', '标起/终']] as [Mode, string][]).map(([m, t]) => (
                <button key={m} className={`px-2.5 py-1.5 rounded-lg ${mode === m ? 'bg-slate-100 text-slate-900' : 'text-slate-300'}`} onClick={() => { setMode(m); setActive(null) }} data-testid={'mode-' + m}>{t}</button>
              ))}
            </div>
            {curPal && curPal.volumes > 0 && (
              <button className={`chip !px-2 !py-1 text-xs ${withVol ? 'chip-on' : ''}`} onClick={() => { setWithVol(!withVol); pickColor(curPal.name, !withVol, false) }} data-testid="toggle-volumes">含造型</button>
            )}
            <div className="ml-auto text-[11px] text-slate-400 text-right leading-tight" data-testid="counts">
              <div><span style={{ color: ROLE_COLOR.start }}>起 {counts.start}/2</span> · <span style={{ color: ROLE_COLOR.top }}>顶 {counts.top}</span></div>
              <div>共 {holds.length} 个点</div>
            </div>
          </div>
        )}
        {!act && (
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {mode === 'pick' ? '点一下线路上的任意岩点，自动选中同色的所有点'
              : mode === 'remove' ? '点错选的岩点把它去掉'
              : mode === 'tag' ? '点岩点切换：线路点 → 起步(最多2) → 顶（可选）'
              : color ? '漏选的点直接点一下补上 · 点已选的点可单独改标签' : '先选上面的线路颜色，或用「吸色」点一下线路上的岩点'}
          </p>
        )}
      </div>
    </div>
  )
}

let _hit: CanvasRenderingContext2D | null = null
function hitCtx() {
  if (!_hit) _hit = document.createElement('canvas').getContext('2d')!
  return _hit
}
