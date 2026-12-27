/// <reference lib="webworker" />
import { SamModel, AutoProcessor, RawImage, Tensor, env } from '@huggingface/transformers'
import { logitsToPolygon } from '../lib/maskToPolygon'
import { bounds, connectedObject } from '../lib/cutout/masks'
import type { MaskProposal } from '../lib/cutout/types'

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

/** Independent point batches share the single cached image embedding. Raw raster
 * masks never pass through polygon simplification. Thresholds are global. */
async function maskBatch(reqId: number, points: [number, number][], source: MaskProposal['source'], key: string) {
  if (!emb || key !== embKey) throw new Error('Image changed during automatic mask generation; retry this photo')
  const t0 = performance.now(), [rh,rw] = reshaped
  const proposals: MaskProposal[] = []
  for (let begin=0;begin<points.length;begin+=8) {
    const batch=points.slice(begin,begin+8),n=batch.length
    const input_points = new Tensor('float32',Float32Array.from(batch.flatMap(([x,y])=>[x*rw,y*rh])),[1,n,1,2])
    const input_labels = new Tensor('int64',new BigInt64Array(n).fill(1n),[1,n,1])
    const out = await model({...emb,input_points,input_labels})
    const [lh,lw]=out.pred_masks.dims.slice(-2),data=out.pred_masks.data as Float32Array
    const scores=out.iou_scores.data as Float32Array
    const w=Math.ceil(rw/1024*lw),h=Math.ceil(rh/1024*lh)
    for(let b=0;b<n;b++)for(let k=0;k<3;k++) {
      const score=scores[b*3+k]
      if(score<(source==='support-prompt'?.72:.76))continue
      const offset=(b*3+k)*lw*lh
      let mask=new Uint8Array(w*h)
      let hi=0,lo=0
      for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
        const v=data[offset+y*lw+x]
        mask[y*w+x]=v>0?1:0
        if(v>1)hi++;if(v>-1)lo++
      }
      mask=connectedObject(mask,w,h,batch[b][0]*w,batch[b][1]*h)
      const stability=hi/Math.max(1,lo),bb=bounds(mask,w,h)
      if(stability<(source==='support-prompt'?.82:.86)||bb.area<3||bb.area>w*h*.28)continue
      proposals.push({id:0,w,h,mask,...bb,point:batch[b],score,stability,source})
    }
  }
  post({type:'segment',reqId,proposals,ms:performance.now()-t0,rawCandidates:points.length*3})
}

async function handle(m: any) {
  try {
    if (m.type === 'maskBatch') await maskBatch(m.reqId, m.points, m.source, m.key)
    else if (m.type === 'load') await load()
    else if (m.type === 'embed') await embed(m.key, m.blob)
    else if (m.type === 'segment') await segment(m.reqId, m.x, m.y)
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
