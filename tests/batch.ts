import { detectColors } from '../src/lib/colorClient'
import { computeGeoAsync, holdPolys, pixelsOf } from '../src/lib/geo/client'
import { findSupports } from '../src/lib/geo/supports'
import { artOnlySvg, cardSvg, svgToCanvas } from '../src/lib/geo/svg'
import { contextFromDetection } from '../src/lib/geo/context'
import { enrichDetection } from '../src/lib/geo/enrich'
import { sam } from '../src/lib/sam'
import { blobToHold, refinedPolygon } from '../src/lib/routeSelection'
import { screenshotCrop } from '../src/lib/photoCrop'
import { scaledCopy, canvasToBlob, blobToImg } from '../src/lib/image'
import type { Problem } from '../src/lib/types'

const encode = (c: HTMLCanvasElement) => c.toDataURL('image/png').split(',')[1]
let source: HTMLCanvasElement
let photo: Blob
let det: Awaited<ReturnType<typeof detectColors>>
let name = ''
let useSam = true
let crop: ReturnType<typeof screenshotCrop>
;(window as any).batch = {
  async load(url: string, wall: string, refine = true) {
    const t0 = performance.now()
    name = wall; useSam = refine
    const img = await blobToImg(await fetch(url).then(r => r.blob()))
    const raw = scaledCopy(img as any, 2048)
    const ctx = raw.getContext('2d', { willReadFrequently: true })!
    crop = screenshotCrop(ctx.getImageData(0, 0, raw.width, raw.height).data, raw.width, raw.height)
    source = document.createElement('canvas'); source.width = crop.w; source.height = crop.h
    source.getContext('2d', { willReadFrequently: true })!.drawImage(raw, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
    photo = await canvasToBlob(source, 'image/jpeg', .9)
    det = await detectColors(source, source.width)
    console.info('[batch]', wall, 'detected', det.blobs.length)
    let embedMs = 0, enrichMs = 0
    if (useSam) {
      const te = performance.now()
      await sam.load(); await sam.embed(name, await canvasToBlob(scaledCopy(source, 1024), 'image/jpeg', .92))
      console.info('[batch]', wall, 'embedded')
      embedMs = performance.now() - te
      const ts = performance.now()
      det = await enrichDetection(det, source.width, source.height)
      console.info('[batch]', wall, 'enriched')
      enrichMs = performance.now() - ts
    }
    return { crop, w: source.width, h: source.height, palette: det.palette, blobs: det.blobs, ms: det.ms,
      preparationMs: Math.round(performance.now() - t0), embedMs: Math.round(embedMs), enrichMs: Math.round(enrichMs), photo: encode(source) }
  },
  async route(color: Problem['color']) {
    let holds = det.blobs.filter(b => b.name === color).map(b => blobToHold(b))
    const start = performance.now()
    if (useSam) for (const h of holds) {
      const r = await sam.segment(h.seed![0] / source.width, h.seed![1] / source.height)
      h.pts = refinedPolygon(h, r.pts, source.width, source.height); h.refined = true
    }
    const refineMs = performance.now() - start
    const ts = performance.now()
    const supports = await findSupports(holds, det, source.width, source.height, color, useSam)
    const supportsMs = performance.now() - ts
    const p = { id: name, name: `${color}`, color, date: '2026-10-20', gym: name, grade: '', angle: 0,
      status: 'project', attempts: 0, holds, supports, imgW: source.width, imgH: source.height, photo } as Problem
    const img = await blobToImg(photo)
    const context = contextFromDetection(det, p.imgW, p.imgH)
    const tg = performance.now()
    const g = await computeGeoAsync({ rgba: pixelsOf(img, p.imgW, p.imgH), w: p.imgW, h: p.imgH, holds: holdPolys(holds), supports, context, key: name + color })
    const workerRoundTripMs = performance.now() - tg
    const svg = cardSvg(p, g, '9:16', 'charcoal')
    const structureSvg = artOnlySvg(p, g, 1080, 1440, 'charcoal', { structural: true })
    const qa = document.createElement('canvas'); qa.width = p.imgW; qa.height = p.imgH
    const ctx = qa.getContext('2d')!; ctx.drawImage(source, 0, 0)
    for (const s of g.shapes) {
      const path = new Path2D(s.d)
      ctx.fillStyle = s.kind === 'support' ? '#7c9eff22' : '#ffff0025'; ctx.fill(path)
      ctx.strokeStyle = s.kind === 'support' ? '#7c9eff' : '#fff339'; ctx.lineWidth = Math.max(p.imgW, p.imgH) / 700; ctx.stroke(path)
      for (const r of s.regions) if (s.structure) { ctx.strokeStyle = '#ffb136'; ctx.lineWidth = 1; ctx.stroke(new Path2D(r.d)) }
      ctx.font = `${Math.max(10, p.imgW / 110)}px sans-serif`; ctx.fillStyle = '#ffef59'; ctx.fillText(s.id, s.bb[0], s.bb[1] - 2)
    }
    const qaStructure = document.createElement('canvas'); qaStructure.width = p.imgW; qaStructure.height = p.imgH
    const sq = qaStructure.getContext('2d')!; sq.drawImage(qa, 0, 0)
    for (const l of g.wall?.lines ?? []) { sq.strokeStyle = '#51ffff'; sq.lineWidth = 2; sq.beginPath(); sq.moveTo(...l.a); sq.lineTo(...l.b); sq.stroke() }
    for (const v of g.wall?.volumes ?? []) { sq.strokeStyle = '#51ffff'; sq.lineWidth = 1.5; sq.stroke(new Path2D(v.d)) }
    return { svg, structureSvg, card: encode(await svgToCanvas(svg, 1080, 1920)), qa: encode(qa),
      structure: encode(await svgToCanvas(structureSvg, 1080, 1440)), qaStructure: encode(qaStructure), g,
      input: { w: p.imgW, h: p.imgH, holds, supports, context }, refineMs, supportsMs, workerRoundTripMs, supportsDebug: (globalThis as any).__supportsDbg }
  },
}
