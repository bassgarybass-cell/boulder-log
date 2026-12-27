import { useEffect, useMemo, useRef, useState } from 'react'
import type { Hold, Problem, Pt } from '../lib/types'
import { loadPhoto, canvasToBlob, scaledCopy, blobToImg } from '../lib/image'
import { rectify } from '../lib/homography'
import CornerEditor, { initialQuad } from '../components/CornerEditor'
import HoldEditor from '../components/HoldEditor'
import MetaForm, { type Meta } from '../components/MetaForm'
import { db } from '../lib/db'
import { mark, todayStr, uid } from '../lib/util'
import { back, go, pendingPhoto } from '../lib/nav'
import { renderThumb } from '../lib/thumb'
import { sam } from '../lib/sam'
import { COLOR_INFO, type ColorKey } from '../lib/colors'
import type { Detection } from '../lib/colorClient'
import { findSupports } from '../lib/geo/supports'
import { geoFor, renderGeoThumb } from '../lib/geo/client'
import { contextFromDetection } from '../lib/geo/context'

const autoName = (c?: ColorKey) => (c ? `${COLOR_INFO[c].zh}线` : '')

type Step = 'pick' | 'correct' | 'holds' | 'meta'

interface Corrected {
  source: HTMLCanvasElement | HTMLImageElement
  blob: Blob | null
  url: string
  w: number
  h: number
  key: string
  samBlob: Blob | null
}

/** GPU-backed canvases can take seconds to read back in toBlob; a CPU-backed copy encodes fast. */
function cpuCopy(src: HTMLCanvasElement) {
  const c = document.createElement('canvas')
  c.width = src.width
  c.height = src.height
  c.getContext('2d', { willReadFrequently: true })!.drawImage(src, 0, 0)
  return c
}

const lastGym = () => localStorage.getItem('bl.gym') ?? ''

export default function Editor({ editId }: { editId?: string }) {
  const [step, setStep] = useState<Step>(editId ? 'holds' : 'pick')
  const [orig, setOrig] = useState<{ canvas: HTMLCanvasElement } | null>(null)
  const [quad, setQuad] = useState<Pt[]>([])
  const [mid, setMid] = useState<Pt[] | null>(null)
  const [cor, setCor] = useState<Corrected | null>(null)
  const [holds, setHoldsState] = useState<Hold[]>([])
  const [color, setColor] = useState<ColorKey | undefined>(undefined)
  const [busy, setBusy] = useState('')
  const [warpInfo, setWarpInfo] = useState('')
  const [existing, setExisting] = useState<Problem | null>(null)
  const idRef = useRef(editId ?? uid())
  const detRef = useRef<Detection | null>(null)
  const rectRef = useRef(false)
  const version = useRef(0)
  const [meta, setMetaState] = useState<Meta>({
    name: '', grade: 'V3', angle: 15, gym: lastGym(), date: todayStr(), status: 'project', attempts: 0, notes: '', video: '',
  })
  const setMeta = (p: Partial<Meta>) => setMetaState((m) => ({ ...m, ...p }))
  const setHolds = (f: (h: Hold[]) => Hold[]) => setHoldsState(f)
  const fileRef = useRef<HTMLInputElement>(null)

  // load existing problem for editing
  useEffect(() => {
    if (!editId) return
    db.problems.get(editId).then(async (p) => {
      if (!p) return go('', true)
      setExisting(p)
      rectRef.current = !!p.rectified
      setHoldsState(p.holds)
      setColor(p.color)
      setMetaState({ name: p.name, grade: p.grade, angle: p.angle, gym: p.gym, date: p.date, status: p.status, attempts: p.attempts, notes: p.notes, video: p.video })
      const img = await blobToImg(p.photo)
      const samBlob = await canvasToBlob(scaledCopy(img as any, 1024), 'image/jpeg', 0.92)
      setCor({ source: img, blob: p.photo, url: URL.createObjectURL(p.photo), w: p.imgW, h: p.imgH, key: `${p.id}:${p.updatedAt}`, samBlob })
    })
  }, [editId])

  // a photo picked from the + button
  useEffect(() => {
    if (editId || !pendingPhoto.file) return
    const f = pendingPhoto.file
    pendingPhoto.file = null
    onFile(f)
  }, [])

  useEffect(() => () => { if (cor?.url) URL.revokeObjectURL(cor.url) }, [cor?.url])

  async function onFile(f: Blob) {
    setBusy('读取照片…')
    const t0 = performance.now()
    const im = await loadPhoto(f, 2048)
    mark('photo.load', performance.now() - t0)
    setOrig(im)
    setQuad(initialQuad(im.w, im.h))
    setMid(null)
    setHoldsState([])
    setBusy('')
    setStep('correct')
    // warm up the model while the user drags corners
    sam.load().catch(() => {})
  }

  async function adoptCorrected(canvas: HTMLCanvasElement) {
    const t0 = performance.now()
    canvas = cpuCopy(canvas)
    version.current++
    const key = `${idRef.current}:${version.current}`
    // show the editor (and start colour detection) right away; JPEG encoding finishes in the background
    setCor({ source: canvas, blob: null, url: '', w: canvas.width, h: canvas.height, key, samBlob: null })
    Promise.all([canvasToBlob(canvas, 'image/jpeg', 0.9), canvasToBlob(scaledCopy(canvas, 1024), 'image/jpeg', 0.92)]).then(([blob, samBlob]) => {
      mark('adopt.encode', performance.now() - t0)
      setCor((c) => (c && c.key === key ? { ...c, blob, samBlob, url: URL.createObjectURL(blob) } : c))
    })
    setHoldsState([])
    setColor(undefined)
    detRef.current = null
    setStep('holds')
  }

  async function applyCorrection() {
    if (!orig) return
    setBusy('校正中…')
    await new Promise((r) => setTimeout(r, 16))
    const r = rectify(orig.canvas, quad, mid, 2048)
    rectRef.current = true
    mark('warp', r.ms)
    setWarpInfo(`${r.engine.toUpperCase()} ${Math.round(r.ms)}ms`)
    ;(window as any).__lastWarp = { ms: r.ms, engine: r.engine, w: r.canvas.width, h: r.canvas.height }
    await adoptCorrected(r.canvas)
    setBusy('')
  }

  async function save() {
    if (!cor || !cor.blob) return
    setBusy('保存中…')
    const now = Date.now()
    const n = await db.problems.where('date').equals(meta.date).count()
    const p: Problem = {
      ...(existing ?? {}),
      id: idRef.current,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ...meta,
      name: meta.name.trim() || (color ? `${COLOR_INFO[color].zh}线` : `线路 #${n + (existing ? 0 : 1)}`),
      color,
      renderStyle: existing?.renderStyle ?? 'cutout',
      bg: existing?.bg ?? 'charcoal',
      photo: cor.blob,
      imgW: cor.w,
      imgH: cor.h,
      holds,
    }
    // vector route geometry (step 1: holds, volumes, supporting volumes, t-nut dots)
    setBusy('生成线路图…')
    const tg = performance.now()
    try {
      let supports = existing?.supports ?? []
      try {
        supports = await findSupports(holds, detRef.current, cor.w, cor.h, color, sam.embeddedKey === cor.key, existing?.supports ?? [])
      } catch (e) { console.warn('supports', e) }
      // Fit the same persisted pixels used by cache rebuilds and edits. JPEG encoding
      // can move a faint edge; a canvas-only first render would change on reopening.
      p.context = contextFromDetection(detRef.current, cor.w, cor.h)
      const geo = await geoFor({ ...p, supports })
      p.supports = supports
      p.geo = geo
      p.rectified = rectRef.current
      p.thumb = await renderGeoThumb(p, geo)
      ;(window as any).__lastGeo = { ms: geo.ms, shapes: geo.shapes.length, dots: geo.dots.length / 2, lattice: geo.lattice, supports: supports.length }
      ;(window as any).__lastGeoShapes = geo.shapes.map((s) => ({ kind: s.kind, id: s.id, bb: s.bb.map(Math.round), regions: s.regions.length }))
    } catch (e) {
      console.warn('geo failed, photo thumbnail instead', e)
      p.thumb = await renderThumb(p, cor.source)
    }
    mark('save.geo', performance.now() - tg)
    // updatedAt was set before computing the cache key. Preserve that timestamp
    // so opening the saved card does not repeat every crop embedding.
    await db.problems.put(p)
    if (meta.gym) localStorage.setItem('bl.gym', meta.gym)
    setBusy('')
    go(`p/${p.id}`, true)
  }

  const title = useMemo(() => ({ pick: '新线路', correct: '① 拉正墙面', holds: '② 选线路颜色', meta: '③ 线路信息' })[step], [step])

  const backBtn = () => {
    if (step === 'meta') return setStep('holds')
    if (step === 'holds' && orig) {
      if (holds.length && !confirm('返回校正会清空已圈的岩点，确定吗？')) return
      return setStep('correct')
    }
    if (step === 'correct') return setStep('pick')
    back('')
  }

  return (
    <div className="h-full flex flex-col bg-[#0b0d10]">
      <header className="safe-t flex items-center gap-2 px-3 pb-2 border-b border-white/5">
        <button className="btn-ghost !px-3 !py-2" onClick={backBtn} data-testid="back">‹ {step === 'pick' || (editId && step === 'holds') ? '取消' : '上一步'}</button>
        <h1 className="flex-1 text-center font-bold text-[15px]">{title}</h1>
        {step === 'correct' && <button className="btn-primary !py-2" onClick={applyCorrection} data-testid="apply-correction">拉正 ›</button>}
        {step === 'holds' && <button className="btn-primary !py-2" onClick={() => { if (!meta.name.trim() && color) setMeta({ name: autoName(color) }); setStep('meta') }} data-testid="to-meta">下一步 ›</button>}
        {step === 'meta' && <button className="btn-primary !py-2" onClick={save} data-testid="save">保存</button>}
        {step === 'pick' && <span className="w-16" />}
      </header>

      {step === 'pick' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-5 px-8 text-center">
          <div className="text-6xl">🧗</div>
          <p className="text-slate-400 text-sm leading-relaxed">正对墙面拍一张，尽量把整条线拍进去。<br />仰拍也没关系，下一步可以拉正。</p>
          <button className="btn-primary w-full !py-3.5 text-base" onClick={() => fileRef.current?.click()}>拍照 / 选择照片</button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" data-testid="file-input"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
        </div>
      )}

      {step === 'correct' && orig && (
        <>
          <CornerEditor src={orig.canvas} quad={quad} mid={mid} onChange={(q, m) => { setQuad(q); setMid(m) }} />
          <div className="px-3 py-3 safe-b bg-[#0f1318] border-t border-white/5 space-y-2">
            <p className="text-xs text-slate-500">拖动四个角对齐墙面的一块矩形区域（如墙板接缝）。按住时左上角有放大镜。</p>
            <div className="flex gap-2">
              <button className={`btn-ghost flex-1 ${mid ? '!border-amber-400/60 !text-amber-300' : ''}`} data-testid="toggle-split"
                onClick={() => {
                  if (mid) return setMid(null)
                  setMid([[(quad[0][0] + quad[3][0]) / 2, (quad[0][1] + quad[3][1]) / 2], [(quad[1][0] + quad[2][0]) / 2, (quad[1][1] + quad[2][1]) / 2]])
                }}>{mid ? '✓ 折角墙（两段）' : '折角墙？分两段'}</button>
              <button className="btn-ghost" onClick={() => { setQuad(initialQuad(orig.canvas.width, orig.canvas.height)); setMid(null) }}>重置</button>
              <button className="btn-ghost" onClick={() => { rectRef.current = false; adoptCorrected(orig.canvas) }} data-testid="skip-correction">不校正</button>
            </div>
          </div>
        </>
      )}

      {step === 'holds' && cor && (
        <div className="flex-1 flex flex-col min-h-0 safe-b bg-[#0f1318]">
          <HoldEditor imgUrl={cor.url} imgW={cor.w} imgH={cor.h} samKey={cor.key} samBlob={cor.samBlob} holds={holds} setHolds={setHolds}
            source={cor.source} color={color} setColor={setColor} onDetect={(d) => (detRef.current = d)} />
          {warpInfo && <span className="hidden" data-testid="warp-info">{warpInfo}</span>}
        </div>
      )}

      {step === 'meta' && (
        <div className="flex-1 flex flex-col min-h-0 safe-b">
          <MetaForm m={meta} set={setMeta} color={color} setColor={(c) => { if (meta.name === autoName(color)) setMeta({ name: autoName(c) }); setColor(c) }} />
        </div>
      )}

      {busy && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center">
          <div className="px-5 py-3 rounded-2xl bg-[#151a21] border border-white/10 text-sm">{busy}</div>
        </div>
      )}
    </div>
  )
}
