/// <reference lib="webworker" />
import { detectHolds } from '../lib/colorDetect'

self.onmessage = (e: MessageEvent) => {
  const { reqId, data, w, h, fullW } = e.data
  try {
    const r = detectHolds(new Uint8ClampedArray(data), w, h, fullW)
    ;(self as any).postMessage({ reqId, result: r }, [r.labels.buffer])
  } catch (err: any) {
    ;(self as any).postMessage({ reqId, error: String(err?.message ?? err) })
  }
}
