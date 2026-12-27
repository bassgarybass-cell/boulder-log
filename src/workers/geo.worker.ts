/// <reference lib="webworker" />
import { computeGeo } from '../lib/geo/compute'

self.onmessage = (e: MessageEvent) => {
  const { reqId, input } = e.data
  try {
    const r = computeGeo({ ...input, rgba: new Uint8ClampedArray(input.rgba) })
    ;(self as any).postMessage({ reqId, result: r })
  } catch (err: any) {
    ;(self as any).postMessage({ reqId, error: String(err?.message ?? err) })
  }
}
