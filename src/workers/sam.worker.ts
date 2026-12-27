/// <reference lib="webworker" />
import { SamModel, AutoProcessor, RawImage, Tensor, env } from '@huggingface/transformers'
import { cropPrompt, cropAgreement, contourRoughness } from '../lib/cutout/crop'
import { rasterPoly } from '../lib/geo/raster'
import type { GeoShape } from '../lib/geo/types'
import type { Pt } from '../lib/types'
import type { CropRefinement } from '../lib/cutout/types'
import { logitsToPolygon } from '../lib/maskToPolygon'

const MODEL = 'Xenova/slimsam-77-uniform'
env.allowLocalModels = false

let model: any = null
let processor: any = null
let loading: Promise<void> | null = null
let emb: any = null
let embKey = ''
let reshaped: [number, number] = [1024, 1024] // [h, w]

const post = (m: any) => (self as any).postMessage(m)

async function load() {
  if (model) return
  if (loading) return loading
  loading = (async () => {
    const t0 = performance.now()
    const files: Record<string, { loaded: number; total: number }> = {}
    const progress_callback = (p: any) => {
      if (p.status === 'progress' && p.file) {
        files[p.file] = { loaded: p.loaded ?? 0, total: p.total ?? 0 }
        const tot = Object.values(files).reduce((a, f) => a + f.total, 0)
        const got = Object.values(files).reduce((a, f) => a + f.loaded, 0)
        post({ type: 'progress', loaded: got, total: tot })
      }
    }
    ;[model, processor] = await Promise.all([
      SamModel.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback } as any),
      AutoProcessor.from_pretrained(MODEL, { progress_callback } as any),
    ])
    post({ type: 'ready', ms: performance.now() - t0, crossOriginIsolated: (self as any).crossOriginIsolated })
  })()
  try {
    await loading
  } catch (e) {
    loading = null
    throw e
  }
}

async function embed(key: string, blob: Blob) {
  await load()
  if (embKey === key && emb) return post({ type: 'embedded', key, ms: 0, cached: true })
  const t0 = performance.now()
  const image = await RawImage.fromBlob(blob)
  const inputs = await processor(image)
  emb = await model.get_image_embeddings(inputs)
  reshaped = inputs.reshaped_input_sizes[0]
  embKey = key
  post({ type: 'embedded', key, ms: performance.now() - t0 })
}

async function segment(reqId: number, x: number, y: number) {
  const t0 = performance.now()
  const [rh, rw] = reshaped
  const px = x * rw, py = y * rh
  const input_points = new Tensor('float32', new Float32Array([px, py]), [1, 1, 1, 2])
  const input_labels = new Tensor('int64', BigInt64Array.from([1n]), [1, 1, 1])
  const out = await model({ ...emb, input_points, input_labels })
  const masks = out.pred_masks // [1,1,3,256,256]
  const scores: number[] = Array.from(out.iou_scores.data as Float32Array)
  const [lh, lw] = masks.dims.slice(-2)
  const data = masks.data as Float32Array
  const vw = Math.ceil((rw / 1024) * lw), vh = Math.ceil((rh / 1024) * lh)
  const cands = [0, 1, 2]
    .map((k) => {
      const p = logitsToPolygon(data.subarray(k * lw * lh, (k + 1) * lw * lh), lw, lh, vw, vh, px, py)
      return p ? { ...p, k, score: scores[k] } : null
    })
    .filter(Boolean) as { pts: [number, number][]; areaFrac: number; k: number; score: number }[]
  // Holds are small: prefer confident masks below ~4% of the wall, then allow volumes up to 25%.
  let pick = cands.filter((c) => c.areaFrac < 0.04 && c.areaFrac > 0.00002).sort((a, b) => b.score - a.score)[0]
  if (!pick) pick = cands.filter((c) => c.areaFrac < 0.25).sort((a, b) => a.areaFrac - b.areaFrac)[0]
  const ms = performance.now() - t0
  if (!pick) return post({ type: 'segment', reqId, pts: null, ms })
  post({
    type: 'segment', reqId, ms, score: pick.score, areaFrac: pick.areaFrac,
    pts: pick.pts.map(([a, b]) => [a / rw, b / rh]),
  })
}

/** all three multimask candidates for one click (used to find the volume a hold sits on) */
async function segmentAll(reqId: number, x: number, y: number) {
  const t0 = performance.now()
  const [rh, rw] = reshaped
  const px = x * rw, py = y * rh
  const input_points = new Tensor('float32', new Float32Array([px, py]), [1, 1, 1, 2])
  const input_labels = new Tensor('int64', BigInt64Array.from([1n]), [1, 1, 1])
  const out = await model({ ...emb, input_points, input_labels })
  const masks = out.pred_masks
  const scores: number[] = Array.from(out.iou_scores.data as Float32Array)
  const [lh, lw] = masks.dims.slice(-2)
  const data = masks.data as Float32Array
  const vw = Math.ceil((rw / 1024) * lw), vh = Math.ceil((rh / 1024) * lh)
  const cands = [0, 1, 2].map((k) => {
    const p = logitsToPolygon(data.subarray(k * lw * lh, (k + 1) * lw * lh), lw, lh, vw, vh, px, py)
    return p ? { k, score: scores[k], areaFrac: p.areaFrac, pts: p.pts.map(([a, b]) => [a / rw, b / rh]) } : null
  }).filter(Boolean)
  post({ type: 'segment', reqId, ms: performance.now() - t0, cands })
}

/** Crop-local embeddings do not replace the full-photo embedding used by editing. */
async function refineCrops(reqId: number, blob: Blob, shapes: GeoShape[]) {
  const start = performance.now()
  await load()
  const source = await createImageBitmap(blob), objects: CropRefinement['objects'] = []
  try {
    for (const shape of shapes) {
      const contour = shape.contour ?? shape.structure?.outline
      if (!contour?.length) continue
      const crop = cropPrompt(contour, source.width, source.height)
      const canvas = new OffscreenCanvas(crop.w, crop.h), ctx = canvas.getContext('2d')!
      ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
      const image = await RawImage.fromBlob(await canvas.convertToBlob({ type: 'image/png' }))
      const inputs = await processor(image), local = await model.get_image_embeddings(inputs)
      const [rh, rw] = inputs.reshaped_input_sizes[0]
      const points: Pt[] = [crop.seed, ...crop.box, [.015, .015], [.985, .015], [.015, .985], [.985, .985]]
      const input_points = new Tensor('float32', Float32Array.from(points.flatMap(([x, y]) => [x * rw, y * rh])), [1, 1, points.length, 2])
      const input_labels = new Tensor('int64', BigInt64Array.from([1n, 2n, 3n, 0n, 0n, 0n, 0n]), [1, 1, points.length])
      const out = await model({ ...local, input_points, input_labels })
      const [lh, lw] = out.pred_masks.dims.slice(-2), data = out.pred_masks.data as Float32Array
      const sample = new OffscreenCanvas(96, 96), sc = sample.getContext('2d', { willReadFrequently: true })!
      sc.drawImage(canvas, 0, 0, 96, 96)
      const rgba = sc.getImageData(0, 0, 96, 96).data
      let best = { id: shape.id, accepted: false, iou: 0, colourAgreement: 0, boundaryRatio: 1, score: 0, contour }
      for (let k = 0; k < 3; k++) {
        const pick = logitsToPolygon(data.subarray(k * lw * lh, (k + 1) * lw * lh), lw, lh,
          Math.ceil(rw * lw / 1024), Math.ceil(rh * lh / 1024), crop.seed[0] * rw, crop.seed[1] * rh)
        if (!pick) continue
        const candidate = pick.pts.map(([x, y]): Pt => [x / rw, y / rh])
        const agreement = cropAgreement(crop.prior, rasterPoly(candidate.map(([x, y]): Pt => [x * 96, y * 96]), 96, 96), rgba)
        const score = Number(out.iou_scores.data[k])
        const mapped = candidate.map(([x, y]): Pt => [crop.x + x * crop.w, crop.y + y * crop.h])
        const boundaryRatio = contourRoughness(mapped) / contourRoughness(contour)
        const accepted = agreement.iou >= (shape.kind === 'hold' ? .60 : .78) && agreement.colourAgreement >= .90 && score >= .65 && boundaryRatio <= 1.15
        if ((accepted && !best.accepted) || (accepted === best.accepted && agreement.iou > best.iou)) {
          best = { id: shape.id, ...agreement, boundaryRatio, score, accepted, contour: accepted ? mapped : contour }
        }
      }
      objects.push(best)
    }
  } finally { source.close() }
  post({ type: 'segment', reqId, refinement: { objects, ms: Math.round(performance.now() - start) } })
}

async function handle(m: any) {
  try {
    if (m.type === 'load') await load()
    else if (m.type === 'embed') await embed(m.key, m.blob)
    else if (m.type === 'segment') await segment(m.reqId, m.x, m.y)
    else if (m.type === 'refineCrops') await refineCrops(m.reqId, m.blob, m.shapes)
    else if (m.type === 'segmentAll') await segmentAll(m.reqId, m.x, m.y)
  } catch (err: any) {
    console.error(err)
    post({ type: 'error', reqId: m.reqId, key: m.key, message: String(err?.message ?? err) })
  }
}
// Embedding and decoding share tensors. Serialise messages so a support probe
// cannot race an editor refinement or an embedding for the next photograph.
let queue = Promise.resolve()
self.onmessage = (e: MessageEvent) => { queue = queue.then(() => handle(e.data)) }
