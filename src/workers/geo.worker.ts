/// <reference lib="webworker" />
import { attachCutouts } from '../lib/cutout/encode'
import { computeGeo } from '../lib/geo/compute'

self.onmessage = async (e: MessageEvent) => {
  const { reqId, input, prepared, prepareOnly } = e.data
  try {
    const pixels = { ...input, rgba: new Uint8ClampedArray(input.rgba) }
    const r = prepared ?? computeGeo(pixels)
    if (input.style === 'cutout' && !prepareOnly) await attachCutouts(pixels, r)
    ;(self as any).postMessage({ reqId, result: r })
  } catch (err: any) {
    ;(self as any).postMessage({ reqId, error: String(err?.message ?? err) })
  }
}
