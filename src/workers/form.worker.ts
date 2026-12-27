/// <reference lib="webworker" />
import { InferenceSession, Tensor, env } from 'onnxruntime-web/webgpu'
import { COLORFIRST_V, type ImageEvidence } from '../lib/colorfirst/types'

// Vite's public path is stable in both development and the built worker.
env.wasm.wasmPaths = new URL('models/runtime/', self.location.origin + import.meta.env.BASE_URL).href
env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1
let sessions: Promise<{ depth: InferenceSession; lines?: InferenceSession; backend: 'webgpu' | 'wasm'; warnings: string[] }> | undefined
const modelUrl = (name: string) => new URL('models/' + name, self.location.origin + import.meta.env.BASE_URL).href

async function bytes(name: string) {
  const url = modelUrl(name), cache = await caches.open('colorfirst-models-v1')
  let response = await cache.match(url)
  if (!response) {
    response = await fetch(url, { signal: AbortSignal.timeout(90000) })
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error(`Missing model ${name}; run the local model setup`)
    await cache.put(url, response.clone())
  }
  return new Uint8Array(await response.arrayBuffer())
}
async function load(depthOnly = false) {
  if (!sessions) sessions = (async () => {
    const adapter = await (navigator as WorkerNavigator & { gpu?: GPU }).gpu?.requestAdapter()
    const backend = !depthOnly && adapter?.features.has('shader-f16') ? 'webgpu' : 'wasm'
    const depth = await InferenceSession.create(await bytes(backend === 'webgpu' ? 'model_fp16.onnx' : 'model_quantized.onnx'),
      { executionProviders: [backend], graphOptimizationLevel: 'all' })
    let lines: InferenceSession | undefined
    const warnings: string[] = []
    try {
      if (!depthOnly) lines = await InferenceSession.create(await bytes('deeplsd-fields.onnx'),
        { executionProviders: [backend], graphOptimizationLevel: 'all' })
    } catch (e) { warnings.push('DeepLSD unavailable: ' + String(e)) }
    return { depth, lines, backend, warnings }
  })()
  try { return await sessions } catch (e) { sessions = undefined; throw e }
}
function rgb(blob: ImageBitmap, w: number, h: number) {
  const c = new OffscreenCanvas(w, h), ctx = c.getContext('2d')!
  ctx.drawImage(blob, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}
let queue: Promise<void> = Promise.resolve()
self.onmessage = (event: MessageEvent<{ reqId: number; blob: Blob; id: string; depthOnly?: boolean }>) => {
  const { reqId, blob, id, depthOnly } = event.data
  queue = queue.then(async () => {
    const start = performance.now()
    let image: ImageBitmap | undefined
    try {
      const { depth, lines, backend, warnings } = await load(depthOnly)
      const loadMs = performance.now() - start
      image = await createImageBitmap(blob)
      const scale = 518 / Math.max(image.width, image.height)
      const w = Math.max(28, Math.round(image.width * scale / 14) * 14)
      const h = Math.max(28, Math.round(image.height * scale / 14) * 14)
      const pixels = rgb(image, w, h), data = new Float32Array(3 * w * h)
      for (let c = 0; c < 3; c++) for (let i = 0; i < w * h; i++)
        data[c * w * h + i] = (pixels[i * 4 + c] / 255 - [0.485, 0.456, 0.406][c]) / [0.229, 0.224, 0.225][c]
      const td = performance.now()
      const d = await depth.run({ [depth.inputNames[0]]: new Tensor('float32', data, [1, 3, h, w]) })
      const out = d[depth.outputNames[0]]
      const depthData = Float32Array.from(out.data as Float32Array)
      if (!depthData.every(Number.isFinite)) throw new Error('Non-finite depth output')
      const dw = out.dims.at(-1)!, dh = out.dims.at(-2)!
      const depthMs = performance.now() - td
      Object.values(d).forEach(t => t.dispose())
      const result: ImageEvidence = { id, v: COLORFIRST_V, depth: { w: dw, h: dh, data: depthData },
        backend, warnings: [...warnings], timings: { loadMs, depthMs, linesMs: 0, totalMs: 0 } }
      if (lines) {
        const tl = performance.now(), side = 512
        const factor = side / Math.max(image.width, image.height)
        const lw = Math.round(image.width * factor), lh = Math.round(image.height * factor)
        const lp = rgb(image, lw, lh), gray = new Float32Array(side * side)
        for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
          const i = (Math.min(y, lh - 1) * lw + Math.min(x, lw - 1)) * 4
          gray[y * side + x] = (.299 * lp[i] + .587 * lp[i + 1] + .114 * lp[i + 2]) / 255
        }
        try {
          const r = await lines.run({ gray: new Tensor('float32', gray, [1, 1, side, side]) })
          const distance = new Float32Array(lw * lh), angle = new Float32Array(lw * lh)
          const rd = r.distance.data as Float32Array, ra = r.angle.data as Float32Array
          for (let y = 0; y < lh; y++) { distance.set(rd.subarray(y * side, y * side + lw), y * lw); angle.set(ra.subarray(y * side, y * side + lw), y * lw) }
          if (!distance.every(Number.isFinite) || !angle.every(Number.isFinite)) throw new Error('Non-finite line field')
          result.lines = { w: lw, h: lh, distance, angle }
          Object.values(r).forEach(t => t.dispose())
        } catch (e) { result.warnings.push('DeepLSD inference failed: ' + String(e)) }
        result.timings.linesMs = performance.now() - tl
      }
      result.timings.totalMs = performance.now() - start
      self.postMessage({ reqId, result })
    } catch (e) { self.postMessage({ reqId, error: String(e) }) }
    finally { image?.close() }
  })
}
