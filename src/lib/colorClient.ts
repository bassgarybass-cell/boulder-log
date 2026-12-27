import type { DetectResult } from './colorDetect'
import { scaledCopy } from './image'
import { mark } from './util'

let worker: Worker | null = null
let req = 0
const waits = new Map<number, (r: { result?: DetectResult; error?: string }) => void>()

export interface Detection extends DetectResult {
  rgba: Uint8ClampedArray
}

/** Detect + colour-group holds on the corrected image (analysis at 768 px long side, in a worker). */
export async function detectColors(src: CanvasImageSource & { width: number; height: number }, fullW: number): Promise<Detection> {
  const t0 = performance.now()
  const small = scaledCopy(src, 768)
  const id = small.getContext('2d')!.getImageData(0, 0, small.width, small.height)
  const rgba = new Uint8ClampedArray(id.data)
  if (!worker) {
    worker = new Worker(new URL('../workers/color.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => { waits.get(e.data.reqId)?.(e.data); waits.delete(e.data.reqId) }
  }
  const reqId = ++req
  const res = await new Promise<{ result?: DetectResult; error?: string }>((r) => {
    waits.set(reqId, r)
    worker!.postMessage({ reqId, data: id.data.buffer, w: small.width, h: small.height, fullW }, [id.data.buffer])
  })
  if (!res.result) throw new Error(res.error ?? 'detect failed')
  mark('color.detect.worker', res.result.ms)
  mark('color.detect.total', performance.now() - t0)
  return { ...res.result, rgba }
}
