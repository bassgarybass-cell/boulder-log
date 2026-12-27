import type { Hold, Problem, Pt } from '../types'
import { db } from '../db'
import { blobToImg, canvasToBlob } from '../image'
import { mark } from '../util'
import { GEO_V, type GeoHoldIn, type GeoInput, type GeoRoute, type GeoSupportIn } from './types'
import { artOnlySvg, autoBg, svgToCanvas, type Bg } from './svg'
import { evidenceFor } from '../colorfirst/client'
import { prepareCutout, renderCutout } from '../cutout/pipeline'
import { prepareRedraw } from '../redraw/pipeline'
import { REDRAW_V, redrawGeometry } from '../redraw/geometry'
import { CUTOUT_V } from '../cutout/types'
import { COLORFIRST_V } from '../colorfirst/types'

let worker: Worker | null = null
let req = 0
const waits = new Map<number, (r: { result?: GeoRoute; error?: string }) => void>()

/** hold → polygon (ellipses become 28-gons) */
export function holdPolys(holds: Hold[]): GeoHoldIn[] {
  return holds.map((h) => {
    if (h.kind === 'poly') return { id: h.id, pts: h.pts, vol: !!h.vol }
    const pts: Pt[] = []
    for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; pts.push([h.cx + Math.cos(a) * h.rx, h.cy + Math.sin(a) * h.ry]) }
    return { id: h.id, pts, vol: false }
  })
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0).toString(36)
}
/** identifies the inputs a GeoRoute was computed from */
export function geoKey(p: Pick<Problem, 'holds' | 'imgW' | 'imgH' | 'renderStyle' | 'color' | 'redrawTones'> & { supports?: GeoSupportIn[]; context?: GeoSupportIn[]; updatedAt?: number }) {
  const hs = holdPolys(p.holds).map((h) => h.id + (h.vol ? 'v' : '') + h.pts.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(';')).join('|')
  const ss = (p.supports ?? []).map((s) => (s.routeColor ? 'r' : '') + s.pts.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(';')).join('|')
  return `${GEO_V}:${p.imgW}x${p.imgH}:${hash(hs)}:${hash(ss)}:${hash(JSON.stringify(p.context ?? []))}${p.renderStyle === 'redraw' ? `:redraw${REDRAW_V}:${p.color}:${p.redrawTones ?? 3}:${p.updatedAt ?? 0}` : p.renderStyle === 'colorfirst' ? `:cf${COLORFIRST_V}:${p.updatedAt ?? 0}` : p.renderStyle === 'cutout' ? `:cutout${CUTOUT_V}:${p.color}:${p.updatedAt ?? 0}` : ''}`
}

/** pixels of the rectified photo at its stored size */
export function pixelsOf(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(src, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}

export async function computeGeoAsync(input: GeoInput): Promise<GeoRoute> {
  const t0 = performance.now()
  if (!worker) {
    worker = new Worker(new URL('../../workers/geo.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => { waits.get(e.data.reqId)?.(e.data); waits.delete(e.data.reqId) }
  }
  const reqId = ++req
  const buf = input.rgba.buffer as ArrayBuffer
  const res = await new Promise<{ result?: GeoRoute; error?: string }>((r) => {
    waits.set(reqId, r)
    worker!.postMessage({ reqId, input: { ...input, rgba: buf } }, [buf])
  })
  if (!res.result) throw new Error(res.error ?? 'geo failed')
  mark('geo.worker', res.result.ms)
  mark('geo.total', performance.now() - t0)
  return res.result
}

/** geometry for a problem, from its stored photo */
export async function geoFor(p: Problem, src?: CanvasImageSource): Promise<GeoRoute> {
  const t0 = performance.now()
  if (p.renderStyle === 'redraw') {
    if (!p.color) throw new Error('请先选择线路颜色')
    return redrawGeometry(await prepareRedraw(p.photo), p.color, geoKey(p), p.holds, p.redrawTones ?? 3).geo
  }
  if (p.renderStyle === 'cutout') {
    if (!p.color) throw new Error('请先选择线路颜色')
    return (await renderCutout(await prepareCutout(p.photo),p.color,geoKey(p),p.holds)).geo
  }
  const img = src ?? (await blobToImg(p.photo))
  const rgba = pixelsOf(img, p.imgW, p.imgH)
  mark('geo.pixels', performance.now() - t0)
  const evidence = p.renderStyle === 'colorfirst' ? await evidenceFor(p.photo) : undefined
  return computeGeoAsync({ rgba, w: p.imgW, h: p.imgH, holds: holdPolys(p.holds), supports: p.supports ?? [], context: p.context, key: geoKey(p), style: p.renderStyle, evidence })
}

export const bgFor = (p: Problem): Bg => p.renderStyle === 'redraw' ? 'paper' : p.bg ?? (p.renderStyle === 'cutout' ? 'charcoal' : autoBg(p.color))

/** square list thumbnail from the vector render */
export async function renderGeoThumb(p: Problem, g: GeoRoute, size = 360) {
  const svg = artOnlySvg(p, g, size, size, p.bg ?? g.redraw?.background ?? bgFor(p), { markers: false, margin: 0.1, frame: false })
  const c = await svgToCanvas(svg, size, size)
  return canvasToBlob(c, 'image/jpeg', 0.86)
}

export const geoValid = (p: Problem) => !!p.geo && p.geo.v === GEO_V && p.geo.key === geoKey(p)

const inflight = new Map<string, Promise<GeoRoute>>()
/** cached geometry; (re)computes and stores it (plus a fresh thumbnail) when missing or stale */
export function ensureGeo(p: Problem): Promise<GeoRoute> {
  if (geoValid(p)) return Promise.resolve(p.geo!)
  const k = p.id + geoKey(p)
  let pr = inflight.get(k)
  if (!pr) {
    pr = (async () => {
      const g = await geoFor(p)
      const thumb = await renderGeoThumb(p, g)
      // no updatedAt bump: this is a cache, not an edit
      await db.transaction('rw', db.problems, async () => {
        const latest = await db.problems.get(p.id)
        if (latest && geoKey(latest) === geoKey(p)) await db.problems.update(p.id, { geo: g, thumb })
      })
      return g
    })()
    inflight.set(k, pr)
    void pr.then(() => inflight.delete(k), () => inflight.delete(k))
  }
  return pr
}
